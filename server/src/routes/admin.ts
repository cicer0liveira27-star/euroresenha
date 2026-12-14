import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { LEAGUE_KEYS, LEAGUES } from '../config/leagues.js';
import { Club, Coach, FantasyTeam, LineupSnapshot, Match, Player, PlayerMatchStat, ProviderMap, Rodada, SyncLog, User } from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import { ah, parse } from '../middleware/errors.js';
import { usageToday } from '../providers/http.js';
import { getGameConfig, updateGameConfig } from '../services/gameConfig.js';
import { repriceAfterConfigChange, rescoreAll } from '../services/players.js';
import { processRodadas, rebuildRodadas, scoreRodada, setMarketOpening, setRodadaLock } from '../services/rodadas.js';
import { currentSync, runDailyBudget, syncCalendar, syncMatchStats, syncPhotos, syncProfiles, syncWikidataPositions, syncStatsMatches } from '../services/sync.js';
import { GameError, recomputeBudgets } from '../services/fantasy.js';
import { background } from '../utils/background.js';

const r = Router();
r.use(requireAdmin);

r.get('/status', ah(async (_req, res) => {
  const [hlUsed, fdLogs, lastLogs, counts, review, pendingStats, unavailableStats, leagueMaps] = await Promise.all([
    usageToday('highlightly'),
    SyncLog.countDocuments({ provider: 'football-data' }),
    SyncLog.find().sort({ createdAt: -1 }).limit(10).lean(),
    Promise.all([
      Player.countDocuments({ active: true }),
      Player.countDocuments({ active: false }),
      Player.countDocuments({ profileSyncedAt: null }),
      Club.countDocuments({ active: true }),
      Match.countDocuments(),
      Match.countDocuments({ status: 'encerrado' }),
      PlayerMatchStat.countDocuments(),
      FantasyTeam.countDocuments(),
      User.countDocuments(),
    ]),
    Club.find({ needsReview: true, active: true }).lean(),
    Match.countDocuments({ status: 'encerrado', statsStatus: 'pendente', 'externalIds.highlightly': { $exists: true } }),
    Match.countDocuments({ statsStatus: 'indisponivel' }),
    ProviderMap.find({ provider: 'highlightly', kind: 'league' }).lean(),
  ]);
  const byLeague = await Promise.all(
    LEAGUES.map(async (l) => ({
      key: l.key,
      name: l.name,
      clubs: await Club.countDocuments({ leagueKey: l.key, active: true }),
      players: await Player.countDocuments({ leagueKey: l.key, active: true }),
      matches: await Match.countDocuments({ leagueKey: l.key }),
      linked: await Match.countDocuments({ leagueKey: l.key, 'externalIds.highlightly': { $exists: true } }),
      highlightlyLeagueId: leagueMaps.find((m) => m.key === l.key)?.externalId ?? null,
    })),
  );
  res.json({
    running: await currentSync(),
    providers: {
      footballData: { configured: !!env.FOOTBALL_DATA_API_KEY, perMinute: env.FOOTBALL_DATA_PER_MINUTE, runs: fdLogs },
      highlightly: { configured: !!env.HIGHLIGHTLY_API_KEY, usedToday: hlUsed, dailyLimit: env.HIGHLIGHTLY_DAILY_LIMIT, baseUrl: env.HIGHLIGHTLY_BASE_URL },
    },
    autoSync: env.AUTO_SYNC,
    counts: {
      activePlayers: counts[0], inactivePlayers: counts[1], playersWithoutProfile: counts[2], clubs: counts[3], matches: counts[4],
      finishedMatches: counts[5], statLines: counts[6], teams: counts[7], users: counts[8], pendingStats, unavailableStats,
    },
    byLeague,
    clubsToReview: review,
    lastLogs,
  });
}));

const ops = {
  calendario: () => syncCalendar('manual'),
  'partidas-estatisticas': () => syncStatsMatches('manual'),
  estatisticas: (n?: number) => syncMatchStats('manual', n ?? 20),
  perfis: (n?: number) => syncProfiles('manual', n ?? 20),
  fotos: (n?: number) => syncPhotos('manual', n ?? 60),
  posicoes: (n?: number) => syncProfiles('manual', n ?? 50, true),
  'posicoes-wikidata': (n?: number) => syncWikidataPositions('manual', n ?? 100),
  rotina: () => runDailyBudget('manual'),
} as const;

r.post('/sync/:op', ah(async (req, res) => {
  const op = req.params.op as keyof typeof ops;
  if (!Object.hasOwn(ops, op)) throw new GameError('Operação desconhecida.');
  const busy = await currentSync();
  if (busy) throw new GameError(`Já existe uma sincronização em andamento (${busy}).`, 409);
  const n = req.body?.max ? Math.min(200, Math.max(1, Number(req.body.max))) : undefined;
  // roda em segundo plano; o andamento aparece nos logs
  background(ops[op](n).then(() => processRodadas()));
  res.status(202).json({ started: op });
}));

r.get('/logs', ah(async (req, res) => {
  const filter = req.query.errors === '1' ? { 'errors.0': { $exists: true } } : {};
  res.json(await SyncLog.find(filter).sort({ createdAt: -1 }).limit(100).lean());
}));

r.get('/config', ah(async (_req, res) => res.json(await getGameConfig())));

const ruleSchema = z.object({
  key: z.string(),
  label: z.string(),
  points: z.number().min(-50).max(50),
  byPosition: z.partialRecord(z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']), z.number().min(-50).max(50)).optional(),
  per: z.number().int().min(1).max(20).optional(),
  threshold: z.partialRecord(z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']), z.number().int().min(1).max(100)).optional(),
  minMinutes: z.number().int().min(0).max(120).optional(),
  enabled: z.boolean(),
  note: z.string().optional(),
});
const posRecord = z.object({ GOL: z.number().int().min(0).max(11), ZAG: z.number().int().min(0).max(11), LAT: z.number().int().min(0).max(11), MEI: z.number().int().min(0).max(11), ATA: z.number().int().min(0).max(11) });
const configSchema = z.object({
  initialBudget: z.number().min(10).max(10000).optional(),
  captainMultiplier: z.number().min(1).max(5).optional(),
  squad: z.object({ maxPlayers: z.number().int().min(11).max(30), maxPerClub: z.number().int().min(1).max(11), limits: posRecord }).optional(),
  formations: z.record(z.string().regex(/^\d-\d-\d$/), posRecord).optional(),
  pricing: z.object({
    base: z.object({ GOL: z.number(), ZAG: z.number(), LAT: z.number(), MEI: z.number(), ATA: z.number() }),
    perAvgPoint: z.number().min(0).max(5),
    min: z.number().min(0),
    max: z.number().min(1),
    maxChangePerRound: z.number().min(0).max(10),
    changePerPointAboveAvg: z.number().min(0).max(5),
  }).optional(),
  scoring: z.array(ruleSchema).optional(),
});

r.put('/config', ah(async (req, res) => {
  const body = parse(configSchema, req.body);
  if (body.formations) {
    for (const [name, f] of Object.entries(body.formations)) {
      const total = f.GOL + f.ZAG + f.LAT + f.MEI + f.ATA;
      if (total !== 11 || f.GOL !== 1) throw new GameError(`Formação ${name}: precisa de 1 goleiro e 11 titulares.`);
    }
  }
  const before = await getGameConfig();
  const cfg = await updateGameConfig(body as any);
  res.json({ ...cfg, applied: await applyConfigChanges(before, cfg) });
}));

/**
 * Leva as mudanças de regra para o que já existe, em vez de valer só para o que vier depois:
 * - orçamento inicial: saldo de todos os times refeito (orçamento novo − compras + vendas − técnico);
 * - tabela de preços: preço inicial novo para quem nunca variou; limites para os demais;
 * - formação removida: times nela passam para a primeira formação válida;
 * - elenco/limites menores: só avisa (ninguém é vendido à força).
 */
async function applyConfigChanges(before: Awaited<ReturnType<typeof getGameConfig>>, after: Awaited<ReturnType<typeof getGameConfig>>) {
  const out: Record<string, unknown> = {};
  if (after.initialBudget !== before.initialBudget) out.orcamento = await recomputeBudgets();
  if (JSON.stringify(before.pricing) !== JSON.stringify(after.pricing)) out.precos = await repriceAfterConfigChange();
  const names = Object.keys(after.formations ?? {});
  if (names.length && JSON.stringify(Object.keys(before.formations ?? {})) !== JSON.stringify(names)) {
    const r = await FantasyTeam.updateMany({ formation: { $nin: names } }, { $set: { formation: names[0] } });
    out.formacoes = { timesAjustados: r.modifiedCount, para: names[0] };
  }
  if (after.squad.maxPlayers < before.squad.maxPlayers) {
    out.elencoAcimaDoLimite = await FantasyTeam.countDocuments({ [`squad.${after.squad.maxPlayers}`]: { $exists: true } });
  }
  return out;
}

r.post('/rescore', ah(async (_req, res) => {
  const n = await rescoreAll();
  for (const rd of await Rodada.find({ status: { $ne: 'aberta' } })) await scoreRodada(rd, false);
  res.json({ rescored: n });
}));

r.put('/rodadas/:number/fechamento', ah(async (req, res) => {
  const body = parse(z.object({ lockAt: z.coerce.date() }), req.body);
  try {
    res.json(await setRodadaLock(Number(req.params.number), body.lockAt));
  } catch (e) {
    throw new GameError((e as Error).message);
  }
}));

/** Abertura do mercado: encerra a rodada em andamento e define quando o mercado abre de novo. */
r.put('/rodadas/:number/abertura', ah(async (req, res) => {
  const body = parse(z.object({ openAt: z.coerce.date(), force: z.boolean().optional() }), req.body);
  res.json(await setMarketOpening(Number(req.params.number), body.openAt, { force: body.force }));
}));

/** Foto definida pelo admin (URL https de imagem que ele tem direito de usar). url vazio/null volta ao automático. */
r.put('/players/:id/foto', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new GameError('id inválido');
  const body = parse(z.object({
    url: z.string().trim().url().refine((u) => u.startsWith('https://'), 'A URL precisa começar com https://').nullable().optional(),
    credit: z.string().trim().max(200).optional(),
  }), req.body);
  const p = await Player.findById(req.params.id);
  if (!p) throw new GameError('Jogador não encontrado.', 404);
  if (body.url) {
    p.photo = body.url;
    p.photoSource = 'manual';
    p.photoCredit = body.credit || undefined;
    p.photoSourceUrl = undefined;
  } else {
    p.photo = undefined;
    p.photoSource = undefined;
    p.photoCredit = undefined;
    p.photoSourceUrl = undefined;
    p.photoCheckedAt = undefined; // a busca automática tenta de novo
  }
  await p.save();
  res.json({ ok: true, photo: p.photo ?? null, photoSource: p.photoSource ?? null });
}));

/** Posição definida pelo admin (trava contra o sync). position null destrava e volta ao que a fonte informar. */
r.put('/players/:id/posicao', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new GameError('id inválido');
  const body = parse(z.object({ position: z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']).nullable() }), req.body);
  const p = await Player.findById(req.params.id);
  if (!p) throw new GameError('Jogador não encontrado.', 404);
  if (body.position) {
    p.position = body.position;
    p.positionLocked = true;
    p.positionSource = 'admin';
  } else {
    p.positionLocked = false;
    p.positionSource = undefined;
    p.positionCheckedAt = undefined; // a busca no Wikidata confere de novo
    p.profileSyncedAt = undefined; // o próximo sync de perfis busca a posição na fonte de novo
  }
  await p.save();
  res.json({ ok: true, position: p.position, positionLocked: p.positionLocked });
}));

/** Status definido pelo admin (lesionado/suspenso/ativo…). Trava contra o sync; com "até", volta a ativo depois. */
r.put('/players/:id/status', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new GameError('id inválido');
  const body = parse(z.object({
    status: z.enum(['ativo', 'lesionado', 'suspenso', 'indisponivel', 'nao_informado']).nullable(),
    note: z.string().trim().max(200).optional(),
    until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }), req.body);
  const p = await Player.findById(req.params.id);
  if (!p) throw new GameError('Jogador não encontrado.', 404);
  if (body.status) {
    p.status = body.status;
    p.statusLocked = true;
    p.statusUntil = body.until ? new Date(`${body.until}T23:59:59-03:00`) : undefined;
    const until = body.until ? `retorno previsto ${body.until.split('-').reverse().join('.')}` : '';
    p.statusNote = [body.note, until].filter(Boolean).join(' — ') || undefined;
  } else {
    p.statusLocked = false; // destrava: o próximo perfil da fonte decide
    p.statusUntil = undefined;
  }
  await p.save();
  res.json({ ok: true, status: p.status, statusNote: p.statusNote ?? null, statusLocked: p.statusLocked });
}));

r.post('/rodadas/rebuild', ah(async (_req, res) => res.json({ rodadas: await rebuildRodadas() })));
r.post('/rodadas/process', ah(async (_req, res) => {
  await processRodadas();
  res.json({ ok: true });
}));

r.put('/provider-map', ah(async (req, res) => {
  const body = parse(z.object({ key: z.enum(LEAGUE_KEYS as [string, ...string[]]), externalId: z.number().int().positive() }), req.body);
  await ProviderMap.updateOne({ provider: 'highlightly', kind: 'league', key: body.key }, { $set: { externalId: body.externalId } }, { upsert: true });
  res.json({ ok: true });
}));

/** Une dois clubes que são o mesmo (vindos de fontes diferentes). */
r.post('/clubs/:id/merge', ah(async (req, res) => {
  const body = parse(z.object({ intoId: z.string().regex(/^[a-f0-9]{24}$/) }), req.body);
  const from = await Club.findById(req.params.id);
  const into = await Club.findById(body.intoId);
  if (!from || !into || String(from._id) === String(into._id)) throw new GameError('Clubes inválidos.');
  for (const k of ['footballData', 'highlightly'] as const) if (from.externalIds?.[k] && !into.externalIds?.[k]) into.set(`externalIds.${k}`, from.externalIds[k]);
  into.crest = into.crest || from.crest;
  into.needsReview = false;
  await Club.deleteOne({ _id: from._id });
  await into.save();
  await Promise.all([
    Player.updateMany({ club: from._id }, { $set: { club: into._id } }),
    Match.updateMany({ home: from._id }, { $set: { home: into._id } }),
    Match.updateMany({ away: from._id }, { $set: { away: into._id } }),
    PlayerMatchStat.updateMany({ club: from._id }, { $set: { club: into._id } }),
  ]);
  res.json({ ok: true });
}));

r.post('/clubs/:id/reviewed', ah(async (req, res) => {
  await Club.updateOne({ _id: req.params.id }, { $set: { needsReview: false } });
  res.json({ ok: true });
}));

// Banco, reserva de luxo e técnico de um time (quando o dono esquece de salvar). Vale para o time e
// para a escalação da rodada em andamento (fechada), se houver. Admin não tem trava de preço.
const oid = z.string().regex(/^[a-f0-9]{24}$/).nullable().optional();
const escalacaoBody = z.object({
  bench: z.object({ GOL: oid, ZAG: oid, LAT: oid, MEI: oid, ATA: oid }).partial().optional(),
  luxury: z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']).nullable().optional(), // posição do reserva de luxo
  coach: oid,
});
r.put('/teams/:id/escalacao', ah(async (req, res) => {
  const b = parse(escalacaoBody, req.body);
  const team = await FantasyTeam.findById(req.params.id);
  if (!team) throw new GameError('Time não encontrado.', 404);
  const starters = new Set(((team as any).starters ?? []).map(String));
  const bench: Record<string, any> = { ...((team as any).bench?.toObject?.() ?? (team as any).bench ?? {}) };
  if (b.bench) {
    for (const [pos, id] of Object.entries(b.bench)) {
      if (!id) { bench[pos] = null; continue; }
      const p = await Player.findById(id).select('position name').lean();
      if (!p) throw new GameError(`Jogador não encontrado (${pos}).`);
      if (p.position !== pos) throw new GameError(`${p.name} não é ${pos}.`);
      if (starters.has(String(id))) throw new GameError(`${p.name} já é titular.`);
      bench[pos] = id;
    }
  }
  const luxury = b.luxury === undefined ? ((team as any).luxury ?? null) : b.luxury;
  if (luxury && !bench[luxury]) throw new GameError('A reserva de luxo precisa ter um reserva nessa posição.');
  const coach = b.coach === undefined ? ((team as any).coach ? String((team as any).coach) : null) : b.coach;
  if (coach && !(await Coach.exists({ _id: coach }))) throw new GameError('Técnico não encontrado.');
  team.set('bench', bench);
  team.set('luxury', luxury || null);
  team.set('coach', coach || null);
  await team.save();
  await recomputeBudgets();
  const rodada = await Rodada.findOne({ status: 'fechada' }).sort({ number: 1 });
  let snapshot = false;
  if (rodada) {
    const u = await LineupSnapshot.updateOne(
      { team: team._id, rodada: rodada._id },
      { $set: { bench, luxury: luxury || null, coach: coach || null }, $unset: { coachPoints: 1 } },
    );
    snapshot = u.matchedCount > 0;
  }
  res.json({ ok: true, rodada: rodada?.number ?? null, snapshot });
}));

r.get('/users', ah(async (_req, res) => res.json(await User.find().sort({ createdAt: -1 }).limit(500).lean())));
r.patch('/users/:id', ah(async (req, res) => {
  const body = parse(z.object({ role: z.enum(['user', 'admin']) }), req.body);
  if (req.params.id === req.user!.id && body.role !== 'admin') throw new GameError('Você não pode remover seu próprio acesso de admin.');
  await User.updateOne({ _id: req.params.id }, { $set: { role: body.role } });
  res.json({ ok: true });
}));

export default r;
