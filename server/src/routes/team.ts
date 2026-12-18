import { Router } from 'express';
import { z } from 'zod';
import { Coach, FantasyTeam, LineupSnapshot, Player, Transaction } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah, parse } from '../middleware/errors.js';
import { background } from '../utils/background.js';
import { buy, GameError, sanitizeBench, sell, sellAll, validateLineup } from '../services/fantasy.js';
import { getGameConfig } from '../services/gameConfig.js';
import { priceAfterRound } from '../scoring/engine.js';
import { DEFAULT_KIT, KIT_COLLARS, KIT_PATTERNS, KIT_SPONSORS } from '../config/kit.js';
import { isActiveLeague } from '../config/leagues.js';
import { currentRodada, isMarketOpen, refreshTeamSnapshot, nextOpenRodada, pointsByPlayer, scheduledMarketOpening, withOpponents } from '../services/rodadas.js';
import { rodadaView, visibleRodada } from '../services/teamView.js';

const r = Router();
r.use(requireAuth);

const crestSchema = z.object({
  shape: z.enum(['escudo', 'circulo', 'diamante']).default('escudo'),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  initials: z.string().trim().min(1).max(3),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const kitSchema = z.object({
  pattern: z.enum(KIT_PATTERNS),
  primary: hex,
  secondary: hex,
  tertiary: hex,
  collar: z.enum(KIT_COLLARS),
  sponsor: z.enum(KIT_SPONSORS),
});

async function myTeam(userId: string) {
  return FantasyTeam.findOne({ owner: userId });
}
async function requireTeam(userId: string) {
  const t = await myTeam(userId);
  if (!t) throw new GameError('Crie seu time primeiro.', 404);
  return t;
}
/** Mercado reaberto só para este time pelo admin (até `marketOpenUntil`). */
function teamWindowOpen(team: any) {
  return !!team?.marketOpenUntil && new Date(team.marketOpenUntil) > new Date();
}
async function requireOpenMarket(req: any, res: any) {
  if (await isMarketOpen()) return;
  const team = await myTeam(req.user!.id);
  if (!teamWindowOpen(team)) throw new GameError('Mercado fechado: a rodada está em andamento.', 423);
  // janela só deste time: depois de salvar, a escalação da rodada em andamento passa a ser a nova
  res.on('finish', () => { if (res.statusCode < 400) background(refreshTeamSnapshot(team!._id).catch((e) => console.error('[janela]', e))); });
}

/** Técnico: contratar (troca o atual e devolve o valor dele ao saldo) e dispensar. */
r.post('/coach/:coachId', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const team = await myTeam(req.user!.id);
  if (!team) throw new GameError('Crie seu time primeiro.', 404);
  if (!/^[a-f0-9]{24}$/.test(req.params.coachId)) throw new GameError('Técnico inválido.');
  const coach = await Coach.findById(req.params.coachId).lean();
  if (!coach || !coach.active) throw new GameError('Técnico não encontrado.', 404);
  if (!isActiveLeague(coach.leagueKey)) throw new GameError('A liga deste técnico saiu do EuroResenha.');
  const old = (team as any).coach ? await Coach.findById((team as any).coach).select('price').lean() : null;
  const refund = old?.price ?? 0;
  const budget = Math.round(((team.budget ?? 0) + refund - (coach.price ?? 0)) * 10) / 10;
  if (budget < 0) throw new GameError('Saldo insuficiente para este técnico.');
  team.budget = budget;
  team.set('coach', coach._id);
  await team.save();
  res.json({ team });
}));
r.delete('/coach', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const team = await myTeam(req.user!.id);
  if (!team) throw new GameError('Crie seu time primeiro.', 404);
  const old = (team as any).coach ? await Coach.findById((team as any).coach).select('price').lean() : null;
  if (old) team.budget = Math.round(((team.budget ?? 0) + (old.price ?? 0)) * 10) / 10;
  team.set('coach', undefined);
  await team.save();
  res.json({ team });
}));

r.get('/', ah(async (req, res) => {
  const team = await myTeam(req.user!.id);
  if (!team) return res.json({ team: null });
  const cfg = await getGameConfig();
  const squad = await Player.find({ _id: { $in: team.squad } }).populate('club', 'name shortName crest leagueKey').lean();
  const validation = await validateLineup(team, cfg);
  const rodada = await currentRodada();
  let live: Record<string, number> = {};
  let livePoints: number | null = null;
  // por jogador da escalação da rodada (titulares e reservas): pontos, se jogou, quanto deve
  // valorizar/desvalorizar (prévia com a pontuação até agora) e quem entrou no lugar de quem
  const liveInfo: Record<string, { points: number; played: boolean; delta: number | null }> = {};
  const subs: Record<string, string> = {};
  if (rodada && rodada.status !== 'aberta') {
    const snap = await LineupSnapshot.findOne({ team: team._id, rodada: rodada._id }).lean();
    if (snap) {
      const benchIdsSnap = Object.values(((snap as any).bench ?? {}) as Record<string, unknown>).filter(Boolean);
      const ids = [...snap.starters, ...benchIdsSnap];
      const pts = await pointsByPlayer(rodada.start, rodada.end, ids);
      live = Object.fromEntries([...pts.entries()].map(([k, v]) => [k, v.points]));
      livePoints = snap.points ?? 0;
      const priced = await Player.find({ _id: { $in: ids } }).select('price seasonStats').lean();
      for (const p of priced) {
        const v = pts.get(String(p._id));
        const played = !!v && v.played > 0;
        const points = Math.round((v?.points ?? 0) * 10) / 10;
        const delta = played && rodada.status !== 'pontuada' ? Math.round((priceAfterRound(p.price ?? 5, points, (p as any).seasonStats?.avgPoints ?? 0, cfg.pricing) - (p.price ?? 5)) * 10) / 10 : null;
        liveInfo[String(p._id)] = { points, played, delta };
      }
      for (const e of ((snap as any).players ?? []) as any[]) if (e.subFor) subs[String(e.subFor)] = String(e.player);
    }
  }
  const squadValue = Math.round(squad.reduce((a, p) => a + (p.price ?? 0), 0) * 10) / 10;
  const coach = (team as any).coach ? await Coach.findById((team as any).coach).populate('club', 'name shortName crest leagueKey').lean() : null;
  const benchIds = Object.values(((team.toObject() as any).bench ?? {}) as Record<string, unknown>).filter(Boolean);
  const benchPlayers = benchIds.length ? await Player.find({ _id: { $in: benchIds } }).populate('club', 'name shortName crest leagueKey').lean() : [];
  const vr = await visibleRodada();
  const rodadaAoVivo = vr && vr.status === 'fechada' ? await rodadaView(team._id, vr) : null;
  const money = await moneyView(team, squad, (coach as any)?.price ?? 0, vr, cfg.pricing);
  const opening = await scheduledMarketOpening();
  // leagueRemoved: jogador de liga que saiu do jogo (Bundesliga/Ligue 1): não pontua mais, só dá para vender
  const withOpp = (await withOpponents([...squad, ...benchPlayers])).map((p: any) => ({ ...p, leagueRemoved: !isActiveLeague(p.leagueKey) }));
  res.json({ team, squad: withOpp.slice(0, squad.length), benchPlayers: withOpp.slice(squad.length), coach, rodadaAoVivo, validation, marketOpen: (await isMarketOpen()) || teamWindowOpen(team), marketOpenUntil: teamWindowOpen(team) ? (team as any).marketOpenUntil : null, marketOpensAt: opening?.at ?? null, currentRodada: rodada, nextRodada: await nextOpenRodada(), live, liveInfo, subs, livePoints, squadValue, money });
}));

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Dinheiro do time: quanto o elenco comprado valorizou e desvalorizou na rodada e quanto fica
 * disponível para gastar no próximo mercado (saldo + valor do elenco + técnico, tudo vendável).
 * Rodada em andamento: prévia com a pontuação até agora. Rodada encerrada: valores registrados no encerramento.
 */
async function moneyView(team: any, squad: any[], coachPrice: number, vr: any, pricing: any) {
  let up = 0;
  let down = 0;
  let known = false;
  let preview = false;
  let squadAfter = squad.reduce((a, p) => a + (p.price ?? 0), 0);
  if (vr?.status === 'fechada') {
    known = true;
    preview = true;
    const pts = await pointsByPlayer(vr.start, vr.end, squad.map((p) => p._id));
    squadAfter = 0;
    for (const p of squad) {
      const v = pts.get(String(p._id));
      let price = p.price ?? 0;
      if (v && v.played > 0) {
        price = priceAfterRound(p.price ?? 5, v.points, p.seasonStats?.avgPoints ?? 0, pricing);
        const d = round1(price - (p.price ?? 5));
        if (d > 0) up += d;
        else down += d;
      }
      squadAfter += price;
    }
  } else if (vr?.status === 'pontuada' && team.lastPriceChange?.rodadaNumber === vr.number) {
    known = true;
    up = team.lastPriceChange.up ?? 0;
    down = team.lastPriceChange.down ?? 0;
  }
  const saldo = team.budget ?? 0;
  return {
    rodada: known ? vr.number : null,
    previa: preview,
    valorizado: known ? round1(up) : null,
    desvalorizado: known ? round1(down) : null,
    saldo,
    elenco: round1(squadAfter),
    tecnico: coachPrice,
    disponivel: round1(saldo + squadAfter + coachPrice),
  };
}

/** Parabéns pendente (campeão da rodada): a animação aparece até o dono do time ver. */
r.get('/celebration', ah(async (req, res) => {
  const team = await FantasyTeam.findOne({ owner: req.user!.id }).select('name crest celebrations').lean();
  const c = ((team as any)?.celebrations ?? []).find((x: any) => !x.seenAt);
  res.json({ celebration: c ? { rodada: c.rodadaNumber, points: c.points, team: team!.name, crest: team!.crest } : null });
}));

r.post('/celebration/:rodada/seen', ah(async (req, res) => {
  const n = Number(req.params.rodada);
  if (!Number.isInteger(n)) throw new GameError('Rodada inválida.');
  await FantasyTeam.updateOne({ owner: req.user!.id }, { $set: { 'celebrations.$[c].seenAt': new Date() } }, { arrayFilters: [{ 'c.rodadaNumber': n, 'c.seenAt': null }] });
  res.json({ ok: true });
}));

r.post('/', ah(async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(3).max(40), crest: crestSchema, kit: kitSchema.optional() }), req.body);
  if (await myTeam(req.user!.id)) throw new GameError('Você já tem um time.', 409);
  if (await FantasyTeam.exists({ name: new RegExp(`^${body.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) throw new GameError('Já existe um time com esse nome.', 409);
  const cfg = await getGameConfig();
  const team = await FantasyTeam.create({ owner: req.user!.id, name: body.name, crest: body.crest, kit: body.kit ?? DEFAULT_KIT, budget: cfg.initialBudget, squad: [], starters: [] });
  res.status(201).json({ team });
}));

r.patch('/', ah(async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(3).max(40).optional(), crest: crestSchema.optional(), kit: kitSchema.optional() }), req.body);
  const team = await requireTeam(req.user!.id);
  if (body.name) team.name = body.name;
  if (body.crest) team.crest = body.crest as any;
  if (body.kit) team.set('kit', body.kit);
  await team.save();
  res.json({ team });
}));

r.post('/buy/:playerId', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const team = await requireTeam(req.user!.id);
  res.json({ team: await buy(team, req.params.playerId, await getGameConfig()) });
}));

/** Vende o time todo (elenco + técnico) para remontar mais rápido. */
r.post('/sell-all', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const team = await requireTeam(req.user!.id);
  res.json(await sellAll(team));
}));

r.post('/sell/:playerId', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const team = await requireTeam(req.user!.id);
  res.json({ team: await sell(team, req.params.playerId) });
}));

r.put('/lineup', ah(async (req, res) => {
  await requireOpenMarket(req, res);
  const body = parse(
    z.object({
      formation: z.string(),
      starters: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(11),
      captain: z.string().regex(/^[a-f0-9]{24}$/).nullable().optional(),
      luxury: z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']).nullable().optional(),
      bench: z.partialRecord(z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']), z.string().regex(/^[a-f0-9]{24}$/).nullable()).optional(),
    }),
    req.body,
  );
  const team = await requireTeam(req.user!.id);
  const cfg = await getGameConfig();
  if (!cfg.formations[body.formation]) throw new GameError('Formação inválida.');
  team.formation = body.formation;
  team.set('starters', body.starters);
  team.set('captain', body.captain ?? undefined);
  if (body.bench !== undefined) team.set('bench', await sanitizeBench(team.squad, body.starters, body.bench as any));
  else team.set('bench', await sanitizeBench(team.squad, body.starters, Object.fromEntries(Object.entries((team.toObject() as any).bench ?? {}).map(([k, v]) => [k, v ? String(v) : null]))));
  if (body.luxury !== undefined) team.set('luxury', body.luxury);
  if ((team as any).luxury && !(team as any).bench?.[(team as any).luxury]) team.set('luxury', null); // luxo só com reserva na posição
  const validation = await validateLineup(team, cfg);
  team.lineupValid = validation.ok;
  await team.save(); // salva rascunho mesmo incompleto; só pontua se foi salva válida
  res.json({ team, validation });
}));

r.get('/history', ah(async (req, res) => {
  const team = await requireTeam(req.user!.id);
  const snaps = await LineupSnapshot.find({ team: team._id }).sort({ rodadaNumber: 1 }).populate('players.player', 'name position photo').lean();
  const tx = await Transaction.find({ team: team._id }).sort({ createdAt: -1 }).limit(50).populate('player', 'name position').lean();
  res.json({ snapshots: snaps, transactions: tx });
}));

export default r;
