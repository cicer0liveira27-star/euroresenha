import { Types } from 'mongoose';
import { FantasyTeam, LineupSnapshot, Match, Player, PlayerMatchStat, Rodada } from '../models/index.js';
import { priceAfterRound } from '../scoring/engine.js';
import { applySubstitutions, POSITIONS, type Pos } from '../scoring/substitutions.js';
import { coachPointsFor } from './coaches.js';
import { Coach } from '../models/index.js';
import { getGameConfig } from './gameConfig.js';
import { GameError, validateLineup } from './fantasy.js';
import { NotifyLog } from '../models/index.js';
import { countingMatches } from '../config/leagues.js';
import { sendToUser } from './push.js';

/** Brasília (America/Sao_Paulo) está em UTC−3 fixo desde o fim do horário de verão (2019). */
const BRT_OFFSET_MS = -3 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * As 5 ligas têm calendários próprios. A rodada do EuroResenha é uma janela semanal de
 * terça 00:00 a segunda 23:59 (horário de Brasília), que cobre o meio de semana e o fim de semana.
 */
export function weekWindow(date: Date) {
  const local = new Date(date.getTime() + BRT_OFFSET_MS); // "relógio" de Brasília em UTC
  const dow = local.getUTCDay(); // 0=dom ... 2=ter
  const sinceTuesday = (dow - 2 + 7) % 7;
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - sinceTuesday * DAY;
  const start = new Date(startLocal - BRT_OFFSET_MS);
  const end = new Date(start.getTime() + 7 * DAY - 1);
  return { start, end };
}

export async function rebuildRodadas() {
  const matches = await Match.find(countingMatches({ status: { $ne: 'cancelado' }, kickoff: { $ne: null } })).sort({ kickoff: 1 }).select('kickoff').lean();
  const windows = new Map<number, { start: Date; end: Date; lockAt: Date }>();
  for (const m of matches) {
    const w = weekWindow(m.kickoff!);
    const k = w.start.getTime();
    const cur = windows.get(k);
    if (!cur) windows.set(k, { ...w, lockAt: m.kickoff! });
    else if (m.kickoff! < cur.lockAt) cur.lockAt = m.kickoff!;
  }
  const list = [...windows.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    const existing = await Rodada.findOne({ number: i + 1 });
    if (existing && (existing.status !== 'aberta' || existing.manual)) continue;
    await Rodada.updateOne({ number: i + 1 }, { $set: { start: w.start, end: w.end, lockAt: w.lockAt }, $setOnInsert: { status: 'aberta' } }, { upsert: true });
  }
  // remove rodadas abertas que deixaram de existir
  await Rodada.deleteMany({ number: { $gt: list.length }, status: 'aberta', manual: { $ne: true } });
  return list.length;
}

export async function currentRodada() {
  const now = new Date();
  return (
    (await Rodada.findOne({ start: { $lte: now }, end: { $gte: now } })) ??
    (await Rodada.findOne({ status: 'aberta', end: { $gte: now } }).sort({ number: 1 })) ??
    (await Rodada.findOne().sort({ number: -1 }))
  );
}

/** Próxima rodada cujo mercado ainda está aberto (onde a escalação atual vai valer). */
export async function nextOpenRodada() {
  const now = new Date();
  return Rodada.findOne({ status: 'aberta', $or: [{ lockAt: { $gt: now } }, { lockAt: null }] }).sort({ number: 1 });
}

/**
 * O mercado está fechado enquanto alguma rodada já fechou (lockAt) e ainda não terminou. Com a
 * "Abertura do mercado" definida pelo admin, ele só reabre no horário escolhido (marketOpensAt).
 */
export async function isMarketOpen() {
  const now = new Date();
  const locked = await Rodada.findOne({
    lockAt: { $lte: now },
    $or: [{ marketOpensAt: { $gt: now } }, { end: { $gte: now }, marketOpensAt: null }],
  });
  return !locked;
}

/** Abertura do mercado agendada pelo admin que ainda não chegou (para mostrar "abre às ..."). */
export async function scheduledMarketOpening() {
  const now = new Date();
  const r = await Rodada.findOne({ lockAt: { $lte: now }, marketOpensAt: { $gt: now } }).sort({ number: -1 }).select('number marketOpensAt').lean();
  return r ? { rodada: r.number, at: r.marketOpensAt! } : null;
}

/** Pontos de cada jogador numa janela (soma das partidas reais dentro da rodada). */
export async function pointsByPlayer(start: Date, end: Date, playerIds: unknown[]) {
  const rows = await PlayerMatchStat.aggregate([
    { $match: { player: { $in: playerIds }, kickoff: { $gte: start, $lte: end } } },
    { $group: { _id: '$player', points: { $sum: '$points' }, games: { $sum: 1 }, played: { $sum: { $cond: [{ $gt: ['$minutes', 0] }, 1, 0] } } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { points: Math.round(r.points * 10) / 10, games: r.games, played: r.played as number }]));
}

/**
 * Time com mercado reaberto só para ele (admin): a cada alteração, a escalação salva da rodada
 * em andamento passa a ser a atual do time.
 */
export async function refreshTeamSnapshot(teamId: unknown) {
  const now = new Date();
  const rodada = await Rodada.findOne({ status: 'fechada', lockAt: { $lte: now }, end: { $gte: now } }).sort({ number: -1 });
  const t = await FantasyTeam.findById(teamId);
  if (!rodada || !t) return;
  const cfg = await getGameConfig();
  const check = await validateLineup(t, cfg);
  if (!check.ok) return;
  await LineupSnapshot.updateOne(
    { team: t._id, rodada: rodada._id },
    { $set: { rodadaNumber: rodada.number, formation: t.formation, starters: t.starters, captain: t.captain, bench: t.bench ?? {}, luxury: (t as any).luxury ?? null, coach: (t as any).coach ?? null } },
    { upsert: true },
  );
}

async function freeze(rodada: InstanceType<typeof Rodada>) {
  const cfg = await getGameConfig();
  const teams = await FantasyTeam.find();
  for (const t of teams) {
    // salva como válida: só confere o que depende do usuário (posição/clube vindos da fonte podem
    // ter mudado depois). Rascunho nunca validado: validação completa.
    const check = await validateLineup(t, cfg, { structuralOnly: t.lineupValid === true });
    if (!check.ok) continue; // escalação inválida/incompleta não pontua
    await LineupSnapshot.updateOne(
      { team: t._id, rodada: rodada._id },
      { $set: { rodadaNumber: rodada.number, formation: t.formation, starters: t.starters, captain: t.captain, bench: t.bench ?? {}, luxury: (t as any).luxury ?? null, coach: (t as any).coach ?? null } },
      { upsert: true },
    );
  }
  rodada.status = 'fechada';
  await rodada.save();
}

export async function scoreRodada(rodada: InstanceType<typeof Rodada>, final = true) {
  const cfg = await getGameConfig();
  const snaps = await LineupSnapshot.find({ rodada: rodada._id });
  const benchIds = (s: InstanceType<typeof LineupSnapshot>) => POSITIONS.map((k) => (s.bench as any)?.[k]).filter(Boolean).map(String);
  const allIds = [...new Set(snaps.flatMap((s) => [...s.starters.map(String), ...benchIds(s)]))];
  const pts = await pointsByPlayer(rodada.start, rodada.end, allIds.map((i) => new Types.ObjectId(i)));
  // posição e clube de cada um; jogos dos clubes na rodada (para saber se o jogo já foi lido)
  const info = await Player.find({ _id: { $in: allIds } }).select('position club').lean();
  const posOf = new Map(info.map((p) => [String(p._id), p.position as Pos]));
  const clubOf = new Map(info.map((p) => [String(p._id), String(p.club ?? '')]));
  const clubs = [...new Set([...clubOf.values()].filter(Boolean))];
  const matches = await Match.find({ kickoff: { $gte: rodada.start, $lte: rodada.end }, $or: [{ home: { $in: clubs } }, { away: { $in: clubs } }] }).select('home away status statsStatus').lean();
  const clubSettled = new Map<string, boolean>();
  for (const c of clubs) {
    const ms = matches.filter((m) => String(m.home) === c || String(m.away) === c);
    clubSettled.set(c, ms.every((m) => m.status === 'adiado' || m.status === 'cancelado' || (m.status === 'encerrado' && m.statsStatus !== 'pendente')));
  }
  for (const s of snaps) {
   try {
    let total = 0;
    const lineup = applySubstitutions(
      s.starters.map(String),
      Object.fromEntries(POSITIONS.map((k) => [k, (s.bench as any)?.[k] ? String((s.bench as any)[k]) : undefined])),
      (id) => posOf.get(id),
      (id) => (pts.get(id)?.played ?? 0) > 0,
      (id) => clubSettled.get(clubOf.get(id) ?? '') ?? false,
      (s as any).luxury ? { pos: (s as any).luxury as Pos, pointsOf: (id) => pts.get(id)?.points ?? 0, captain: s.captain ? String(s.captain) : null } : null,
    );
    const players = lineup.map(({ player, subFor, luxury }) => {
      const base = pts.get(player)?.points ?? 0;
      const cap = !subFor && player === String(s.captain); // reserva não herda a braçadeira
      const v = cap ? base * cfg.captainMultiplier : base;
      total += v;
      return { player: new Types.ObjectId(player), points: Math.round(v * 10) / 10, captain: cap, ...(subFor ? { subFor: new Types.ObjectId(subFor) } : {}), ...(luxury ? { luxury: true } : {}) };
    });
    s.set('players', players);
    // técnico: (pontos dos atletas do clube ÷ 11) + 1 por vitória, nos jogos da rodada
    let cp = 0;
    if ((s as any).coach) {
      const coach = await Coach.findById((s as any).coach).select('club').lean();
      if (coach?.club) cp = (await coachPointsFor(String(coach.club), rodada.start, rodada.end)).points;
    }
    (s as any).coachPoints = cp;
    total += cp;
    s.points = Math.round(total * 10) / 10;
    // updateOne (sem controle de versão): duas apurações ao mesmo tempo não se derrubam
    await LineupSnapshot.updateOne({ _id: s._id }, { $set: { players: (s as any).toObject().players, points: s.points, coachPoints: cp } });
   } catch (e) {
    // um time com dado inválido não pode travar a apuração dos outros
    console.error('[scoreRodada]', String(s.team), e);
   }
  }
  // total do time = soma das rodadas
  const teamIds = [...new Set(snaps.map((s) => String(s.team)))];
  for (const id of teamIds) {
    const [agg] = await LineupSnapshot.aggregate([{ $match: { team: new Types.ObjectId(id) } }, { $group: { _id: null, p: { $sum: '$points' } } }]);
    await FantasyTeam.updateOne({ _id: id }, { $set: { totalPoints: Math.round((agg?.p ?? 0) * 10) / 10 } });
  }
  if (final && rodada.status !== 'pontuada') {
    // marca como pontuada de forma atômica: só quem fizer a transição aplica a valorização,
    // mesmo que duas execuções cheguem aqui ao mesmo tempo
    const claim = await Rodada.updateOne({ _id: rodada._id, status: { $ne: 'pontuada' } }, { $set: { status: 'pontuada' } });
    rodada.status = 'pontuada';
    if (claim.modifiedCount !== 1) return;
    // valorização/desvalorização apenas de quem jogou na rodada
    const rows = await PlayerMatchStat.aggregate([
      { $match: { kickoff: { $gte: rodada.start, $lte: rodada.end }, minutes: { $gt: 0 } } },
      { $group: { _id: '$player', points: { $sum: '$points' } } },
    ]);
    const deltas = new Map<string, number>();
    for (const r of rows) {
      const p = await Player.findById(r._id);
      if (!p) continue;
      const before = p.price ?? 5;
      p.price = priceAfterRound(before, r.points, p.seasonStats?.avgPoints ?? 0, cfg.pricing);
      p.set('priceChangedAt', new Date());
      await p.save();
      deltas.set(String(p._id), round1(p.price - before));
    }
    // extras do encerramento: um erro aqui não pode desfazer a apuração
    try {
      await recordSquadPriceChanges(rodada.number, deltas);
    } catch (e) {
      console.error('[scoreRodada] valorização dos elencos', e);
    }
    try {
      await crownChampions(rodada);
    } catch (e) {
      console.error('[scoreRodada] campeão da rodada', e);
    }
  }
}


/** Soma, por time, quanto o elenco comprado valorizou (up) e desvalorizou (down, negativo) na rodada. */
async function recordSquadPriceChanges(rodadaNumber: number, deltas: Map<string, number>) {
  const teams = await FantasyTeam.find().select('squad').lean();
  for (const t of teams) {
    let up = 0;
    let down = 0;
    for (const id of t.squad ?? []) {
      const d = deltas.get(String(id)) ?? 0;
      if (d > 0) up += d;
      else down += d;
    }
    await FantasyTeam.updateOne({ _id: t._id }, { $set: { lastPriceChange: { rodadaNumber, up: round1(up), down: round1(down) } } });
  }
}

/**
 * Campeão da rodada: o time (ou os times, se houver empate) com mais pontos. Recebe uma notificação
 * e, no próximo acesso, a animação de parabéns (fica pendente até ser vista).
 */
export async function crownChampions(rodada: InstanceType<typeof Rodada>) {
  const snaps = await LineupSnapshot.find({ rodada: rodada._id }).select('team points').lean();
  const max = Math.max(0, ...snaps.map((s) => s.points ?? 0));
  if (max <= 0) return [];
  const winners = snaps.filter((s) => (s.points ?? 0) === max).map((s) => s.team);
  const teams = await FantasyTeam.find({ _id: { $in: winners } }).select('name owner').lean();
  const champions = teams.map((t) => ({ team: t._id, name: t.name, points: max }));
  await Rodada.updateOne({ _id: rodada._id }, { $set: { champions } });
  for (const t of teams) {
    await FantasyTeam.updateOne(
      { _id: t._id, 'celebrations.rodada': { $ne: rodada._id } },
      { $push: { celebrations: { rodada: rodada._id, rodadaNumber: rodada.number, points: max } } },
    );
    if (!t.owner) continue;
    try {
      await NotifyLog.create({ key: `campeao:${rodada._id}:${t._id}` });
    } catch {
      continue; // já avisado
    }
    await sendToUser(t.owner, {
      title: `🏆 Você foi o campeão da Rodada ${rodada.number}!`,
      body: `${t.name} fez ${String(max).replace('.', ',')} pontos, a maior pontuação da rodada. Entre para comemorar!`,
      url: '/meu-time',
      tag: `campeao-${rodada.number}`,
      kind: 'gol',
    }).catch(() => 0);
  }
  return champions;
}

let processing: Promise<void> | null = null;

/**
 * Ciclo das rodadas: fecha o mercado no 1º jogo e pontua quando as estatísticas chegam.
 * Chamadas simultâneas (cron, botão do admin, fim de sincronização) reaproveitam a execução em curso.
 */
export function processRodadas(): Promise<void> {
  if (!processing) processing = runProcessRodadas().finally(() => { processing = null; });
  return processing;
}

async function runProcessRodadas() {
  const now = new Date();
  for (const r of await Rodada.find({ status: 'aberta', lockAt: { $lte: now } }).sort({ number: 1 })) await freeze(r);
  for (const r of await Rodada.find({ status: 'fechada' }).sort({ number: 1 })) {
    // abertura do mercado definida pelo admin: no horário escolhido a rodada é encerrada de vez
    const opening = !!r.marketOpensAt && r.marketOpensAt <= now;
    if (r.end > now && !opening) {
      await scoreRodada(r, false); // parcial ao vivo
      continue;
    }
    const pending = await Match.countDocuments({
      kickoff: { $gte: r.start, $lte: r.end },
      status: { $in: ['encerrado', 'ao_vivo', 'agendado'] },
      statsStatus: 'pendente',
      'externalIds.highlightly': { $exists: true },
    });
    const graceOver = now.getTime() - r.end.getTime() > 4 * DAY;
    await scoreRodada(r, opening || pending === 0 || graceOver);
  }
}

/**
 * Define manualmente quando o mercado fecha numa rodada. A rodada passa a contar pontos só a partir
 * desse horário (jogos anteriores, como um jogo remarcado no meio da semana, não pontuam).
 * Se o novo horário ainda não chegou e a rodada já tinha fechado, ela reabre: as escalações
 * congeladas são descartadas e os totais dos times recalculados.
 */
export async function setRodadaLock(number: number, lockAt: Date) {
  const r = await Rodada.findOne({ number });
  if (!r) throw new Error(`Rodada ${number} não encontrada.`);
  if (r.status === 'pontuada') throw new Error(`Rodada ${number} já foi pontuada.`);
  if (lockAt >= r.end) throw new Error('O fechamento precisa ser antes do fim da rodada.');
  const reopen = lockAt > new Date();
  // rodada já em andamento com jogos disputados: reabrir apagaria as escalações e os pontos dela
  if (reopen && r.status === 'fechada') {
    const played = await Match.countDocuments({ kickoff: { $gte: r.start, $lte: new Date() }, status: { $in: ['encerrado', 'ao_vivo'] } });
    if (played > 3) throw new Error(`A rodada ${number} já está em andamento (${played} jogos disputados). Reabrir apagaria as escalações e os pontos dela. Para liberar só alguns times, use a reabertura por time.`);
  }
  r.lockAt = lockAt;
  r.start = lockAt;
  r.manual = true;
  let removed = 0;
  if (reopen && r.status === 'fechada') {
    r.status = 'aberta';
    r.marketOpensAt = undefined; // a abertura agendada deixa de valer: a rodada nem começou
    removed = (await LineupSnapshot.deleteMany({ rodada: r._id })).deletedCount ?? 0;
    const teams = await FantasyTeam.find().select('_id');
    for (const t of teams) {
      const [agg] = await LineupSnapshot.aggregate([{ $match: { team: t._id } }, { $group: { _id: null, p: { $sum: '$points' } } }]);
      await FantasyTeam.updateOne({ _id: t._id }, { $set: { totalPoints: Math.round((agg?.p ?? 0) * 10) / 10 } });
    }
  }
  await r.save();
  return { number, lockAt, status: r.status, reopened: reopen, snapshotsRemoved: removed };
}

/**
 * "Abertura do mercado": encerra uma rodada em andamento e define quando o mercado abre de novo.
 * - Se o horário for antes do fim da rodada, a rodada passa a terminar nele (jogos depois não contam).
 * - Se o horário já passou, a rodada é encerrada na hora: pontuação final, valorização dos jogadores
 *   e campeão da rodada. Se ainda não chegou, isso acontece no horário escolhido.
 * - Se houver jogos depois do horário ou sem estatística lida, só segue com force (o admin confirma).
 */
export async function setMarketOpening(number: number, openAt: Date, opts: { force?: boolean } = {}) {
  const r = await Rodada.findOne({ number });
  if (!r) throw new GameError(`Rodada ${number} não encontrada.`, 404);
  if (r.status === 'aberta') throw new GameError(`O mercado da rodada ${number} ainda não fechou.`);
  if (r.status === 'pontuada') throw new GameError(`Rodada ${number} já foi encerrada.`);
  if (r.lockAt && openAt <= r.lockAt) throw new GameError('A abertura precisa ser depois do fechamento do mercado da rodada.');
  const next = await Rodada.findOne({ number: { $gt: number } }).sort({ number: 1 }).select('number lockAt').lean();
  if (next?.lockAt && openAt >= next.lockAt) throw new GameError(`A abertura precisa ser antes do fechamento do mercado da rodada ${next.number}.`);
  const end = openAt < r.end ? openAt : r.end;
  const live = { $nin: ['adiado', 'cancelado'] as ('adiado' | 'cancelado')[] };
  const after = openAt < r.end ? await Match.countDocuments({ kickoff: { $gt: openAt, $lte: r.end }, status: live }) : 0;
  const pending = await Match.countDocuments({ kickoff: { $gte: r.start, $lte: end }, status: live, statsStatus: 'pendente' });
  if ((after || pending) && !opts.force) {
    const parts = [
      after ? `${after} jogo(s) desta rodada depois desse horário (não vão contar pontos)` : '',
      pending ? `${pending} jogo(s) ainda sem estatística lida` : '',
    ].filter(Boolean);
    throw new GameError(`Ainda há ${parts.join(' e ')}. Confirme para encerrar mesmo assim.`, 409);
  }
  r.marketOpensAt = openAt;
  r.end = end;
  r.manual = true;
  await r.save();
  const now = new Date();
  await scoreRodada(r, openAt <= now); // encerra agora ou só atualiza a parcial até o horário
  const saved = await Rodada.findById(r._id).lean();
  return { number, marketOpensAt: openAt, end, status: saved?.status ?? r.status, champions: saved?.champions ?? [], jogosDepois: after, semEstatistica: pending };
}

export interface Adversario {
  opponent: { _id: string; name: string; shortName?: string; crest?: string } | null;
  home: boolean;
  kickoff: Date | null;
  status: string;
}

/**
 * Adversário(s) de cada clube na rodada que interessa agora: com o mercado aberto, a próxima
 * rodada (onde a escalação vai valer); com ele fechado, a rodada em andamento. Sem rodada
 * cadastrada, olha os jogos dos próximos 10 dias. Devolve um objeto clubId -> lista de jogos.
 */
export async function opponentsForClubs(clubIds: unknown[]): Promise<Record<string, Adversario[]>> {
  const ids = [...new Set(clubIds.filter(Boolean).map((c) => String(c)))];
  const out: Record<string, Adversario[]> = {};
  if (!ids.length) return out;
  const now = new Date();
  const r = (await isMarketOpen()) ? await nextOpenRodada() : await currentRodada();
  const start = r?.start ?? now;
  const end = r?.end ?? new Date(now.getTime() + 10 * DAY);
  const objIds = ids.map((id) => new Types.ObjectId(id));
  const matches = await Match.find(countingMatches({
    kickoff: { $gte: start, $lte: end },
    status: { $nin: ['cancelado', 'adiado'] },
    $or: [{ home: { $in: objIds } }, { away: { $in: objIds } }],
  }))
    .sort({ kickoff: 1 })
    .select('home away kickoff status')
    .populate('home', 'name shortName crest')
    .populate('away', 'name shortName crest')
    .lean();
  for (const m of matches as any[]) {
    const h = m.home ? String(m.home._id) : null;
    const a = m.away ? String(m.away._id) : null;
    const pick = (club: any) => (club ? { _id: String(club._id), name: club.name, shortName: club.shortName, crest: club.crest } : null);
    if (h && ids.includes(h)) (out[h] ??= []).push({ opponent: pick(m.away), home: true, kickoff: m.kickoff ?? null, status: m.status });
    if (a && ids.includes(a)) (out[a] ??= []).push({ opponent: pick(m.home), home: false, kickoff: m.kickoff ?? null, status: m.status });
  }
  return out;
}

/** Junta o adversário da rodada a cada jogador (campo nextMatches), pelo clube dele. */
export async function withOpponents<T extends { club?: any }>(players: T[]): Promise<(T & { nextMatches: Adversario[] })[]> {
  const clubId = (p: T) => (p.club && typeof p.club === 'object' && '_id' in p.club ? p.club._id : p.club);
  const map = await opponentsForClubs(players.map(clubId));
  return players.map((p) => ({ ...p, nextMatches: map[String(clubId(p) ?? '')] ?? [] }));
}
