import { Types } from 'mongoose';
import { Club, Match, Player, PlayerMatchStat, SyncLog } from '../models/index.js';
import { AF_LEAGUES, ApiFootball, concededGoals, playerLines, tallyEvents, type AfFixture } from '../providers/apiFootball.js';
import { usageToday } from '../providers/http.js';
import { scoreLine } from '../scoring/engine.js';
import { getGameConfig } from './gameConfig.js';
import { samePerson } from './linking.js';
import { notifyMatchEvents } from './push.js';
import { nameSimilarity, normalizeName } from '../utils/names.js';

const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
const DONE = new Set(['FT', 'AET', 'PEN']);
const LEAGUE_BY_AF = Object.fromEntries(Object.entries(AF_LEAGUES).map(([k, v]) => [v, k]));

export const clubScore = (afName: string, club: { name?: string | null; shortName?: string | null; tla?: string | null }) =>
  Math.max(...[club.name, club.shortName, club.tla].filter(Boolean).map((n) => nameSimilarity(normalizeName(afName), normalizeName(n!))), 0);

/**
 * Estatística ao vivo (API-Football): a cada ~4 min, com jogos da rodada rolando, lê de uma vez a
 * estatística de todos os jogadores em campo (todos os scouts: gols, assistências, finalizações,
 * desarmes, faltas, impedimentos, defesas, pênaltis, cartões, gols sofridos com o jogador em campo)
 * e manda os alertas. No plano grátis a estatística de jogadores é 1 requisição por jogo, então a cota
 * do dia é repartida: lances e placar a cada ciclo, jogadores em rodízio, e 2 leituras no apito final
 * para fechar a partida (a Highlightly fica de reserva).
 */
export async function refreshApiFootballLive(rodada: { start?: Date | null; end?: Date | null }) {
  const af = new ApiFootball();
  if (!af.configured || !rodada.start || !rodada.end) return null;
  const now = Date.now();
  const win = { $gte: new Date(Math.max(rodada.start.getTime(), now - 150 * 60000)), $lte: new Date(Math.min(rodada.end.getTime(), now + 60000)) };
  // só quando há jogo da rodada que pode estar rolando (começou há menos de 2h30)
  const rolling = await Match.countDocuments({ kickoff: win, statsStatus: 'pendente' });
  // jogos que já acabaram e ainda não tiveram a leitura final de jogadores: 2 requisições cada
  const finishedToRead = await Match.countDocuments({ kickoff: { $gte: rodada.start, $lte: new Date(now) }, status: 'encerrado', statsStatus: 'pendente', 'externalIds.apiFootball': { $exists: true }, afFinalReadAt: { $exists: false } });
  if (!rolling && !finishedToRead) return null;
  const dayEnd = new Date(now); dayEnd.setUTCHours(23, 59, 59, 999);
  const lastToday = await Match.findOne({ kickoff: { $gte: new Date(now - 150 * 60000), $lte: dayEnd } }).sort({ kickoff: -1 }).select('kickoff').lean();
  const minutesLeft = lastToday?.kickoff ? Math.max(0, (new Date(lastToday.kickoff).getTime() + 125 * 60000 - now) / 60000) : 0;
  const quotaLeft = Number(process.env.APIFOOTBALL_DAILY_LIMIT || 100) - (await usageToday('api-football'));
  if (quotaLeft <= 0) return null;
  // Cota do dia: 1 leitura "ao vivo" por ciclo (placar, lances, SG/GS); o que sobrar vai para a
  // estatística de jogadores. O fechamento de cada jogo fica com a Highlightly (cota própria).
  const reserve = finishedToRead * 2 + 4;
  // ~40% da cota que sobra vai para placar/lances; o resto, para desarmes, faltas etc. dos jogos rolando
  const every = Math.min(15, Math.max(4, minutesLeft / Math.max(1, (quotaLeft - reserve) * 0.4)));
  const last = await SyncLog.findOne({ operation: 'lances-ao-vivo' }).sort({ createdAt: -1 }).lean();
  // conta suspensa/bloqueada na API-Football: não insiste (tenta de novo a cada 3 h)
  if (last && /suspend|blocked|banned/i.test(String((last as any).message ?? '')) && now - new Date((last as any).createdAt).getTime() < 3 * 3600000) return null;
  if (last && now - new Date((last as any).createdAt).getTime() < every * 60000) return null;
  const ticksLeft = Math.max(1, Math.ceil(minutesLeft / every));
  const spare = quotaLeft - reserve - ticksLeft;
  let playerReads = spare > 0 ? Math.ceil(spare / ticksLeft) : 0;
  const log = await SyncLog.create({ provider: 'api-football', operation: 'lances-ao-vivo', trigger: 'automatico' });
  const summary: Record<string, number> = {};
  const errors: { at: Date; message: string; context?: string }[] = [];
  const inc = (k: string, n = 1) => (summary[k] = (summary[k] ?? 0) + n);
  try {
    const cfg = await getGameConfig();
    const live = await af.liveFixtures();
    inc('jogosAoVivo', live.length);
    // estatística de jogadores: primeiro os jogos lidos há mais tempo
    const liveMatches = new Map<number, any>();
    for (const f of live) { const m = await findMatch(f); if (m) liveMatches.set(f.fixture.id, m); else inc('jogosSemPar'); }
    const byOldest = [...liveMatches.entries()].sort((a, b) => (a[1].afPlayersReadAt?.getTime?.() ?? 0) - (b[1].afPlayersReadAt?.getTime?.() ?? 0));
    const readNow = new Set<number>();
    for (const [id] of byOldest) if (playerReads-- > 0) readNow.add(id);
    for (const f of live) {
      const m = liveMatches.get(f.fixture.id);
      if (!m) continue;
      try {
        if (readNow.has(f.fixture.id)) {
          f.players = await af.fixturePlayers(f.fixture.id).catch((e) => { errors.push({ at: new Date(), message: String(e?.message ?? e), context: 'jogadores' }); return undefined; });
          if (f.players) m.afPlayersReadAt = new Date();
        }
        await applyFixture(f, m, cfg, inc, false);
      } catch (e) {
        errors.push({ at: new Date(), message: e instanceof Error ? e.message : String(e), context: `${f.teams.home.name} x ${f.teams.away.name}` });
      }
    }
    // Jogos encerrados (já fora do "ao vivo"): uma leitura final com todos os scouts de cada jogador.
    // A Highlightly ainda pode substituir depois, com a estatística dela.
    const finished = await Match.find({ kickoff: { $gte: rodada.start!, $lte: new Date(now) }, status: 'encerrado', statsStatus: 'pendente', 'externalIds.apiFootball': { $exists: true, $nin: [...liveMatches.keys()] }, afFinalReadAt: { $exists: false } }).populate('home away', 'name shortName tla').limit(6);
    for (const m of finished) {
      if (Number(process.env.APIFOOTBALL_DAILY_LIMIT || 100) - (await usageToday('api-football')) < 3) break;
      try {
        const id = (m as any).externalIds.apiFootball as number;
        const f = await af.fixtureById(id);
        if (!f) continue;
        if (!DONE.has(f.fixture.status.short)) { await applyFixture(f, m, cfg, inc, false); continue; }
        f.players = await af.fixturePlayers(id);
        await applyFixture(f, m, cfg, inc, false);
        await Match.updateOne({ _id: m._id }, { $set: { afFinalReadAt: new Date(), afPlayersReadAt: new Date() } });
        inc('jogosEncerradosLidos');
      } catch (e) {
        errors.push({ at: new Date(), message: e instanceof Error ? e.message : String(e), context: `final ${m._id}` });
      }
    }
    await SyncLog.updateOne({ _id: log._id }, { $set: { status: errors.length ? 'parcial' : 'ok', summary, errors, requests: af.requests, finishedAt: new Date() } });
  } catch (e) {
    await SyncLog.updateOne({ _id: log._id }, { $set: { status: 'erro', summary, message: e instanceof Error ? e.message : String(e), errors: [{ at: new Date(), message: e instanceof Error ? e.message : String(e) }], requests: af.requests, finishedAt: new Date() } });
  }
  return summary;
}

/** Partida nossa que corresponde ao jogo da API-Football (pelo id guardado, ou liga + horário + clubes). */
async function findMatch(f: AfFixture) {
  const leagueKey = LEAGUE_BY_AF[f.league.id];
  if (!leagueKey) return null;
  const known = await Match.findOne({ 'externalIds.apiFootball': f.fixture.id }).populate('home away', 'name shortName tla');
  if (known) return known;
  const kickoff = new Date(f.fixture.date);
  const cands = await Match.find({ leagueKey, kickoff: { $gte: new Date(kickoff.getTime() - 3 * 3600000), $lte: new Date(kickoff.getTime() + 3 * 3600000) } }).populate('home away', 'name shortName tla');
  const best = cands
    .map((c) => ({ c, s: clubScore(f.teams.home.name, c.home as any) + clubScore(f.teams.away.name, c.away as any) }))
    .sort((a, b) => b.s - a.s)[0];
  if (!best || best.s < 1.2) return null;
  best.c.set('externalIds.apiFootball', f.fixture.id);
  return best.c;
}

/**
 * Grava um jogo: placar; com a estatística de jogadores (quando lida neste ciclo), todos os scouts de
 * cada jogador; senão, junta gols/assistências/cartões dos lances. Em toda linha do jogo, SG e GS
 * contam os gols sofridos com o jogador em campo.
 */
async function applyFixture(f: AfFixture, m: any, cfg: any, inc: (k: string, n?: number) => void, close: boolean) {
  const leagueKey = LEAGUE_BY_AF[f.league.id];
  const finished = DONE.has(f.fixture.status.short);
  const status = finished ? 'encerrado' : LIVE.has(f.fixture.status.short) ? 'ao_vivo' : null;
  if (status && m.status !== status) m.status = status;
  if (f.goals.home != null && f.goals.away != null) m.set('score', { home: f.goals.home, away: f.goals.away });
  await m.save();
  if (m.statsStatus !== 'pendente' || !status) return;
  const homeId = m.home._id as Types.ObjectId;
  const awayId = m.away._id as Types.ObjectId;
  const clubOf = (teamId?: number) => (teamId === f.teams.home.id ? homeId : teamId === f.teams.away.id ? awayId : null);
  const pools = new Map<string, any[]>();
  const pool = async (clubId: Types.ObjectId) => {
    if (!pools.has(String(clubId))) pools.set(String(clubId), await Player.find({ club: clubId, active: true }).select('name fullName position birthDate externalIds').lean());
    return pools.get(String(clubId))!;
  };
  const save = async (playerId: any, clubId: any, raw: any) => {
    const { _id, __v, createdAt, updatedAt, player, match, breakdown: _b, points: _p, ...line } = raw;
    const { points, breakdown } = scoreLine(line, cfg.scoring);
    await PlayerMatchStat.updateOne(
      { player: playerId, match: m._id },
      { $set: { ...line, club: clubId, leagueKey, kickoff: m.kickoff, points, breakdown, provisional: !close } },
      { upsert: true },
    );
  };
  const full = new Set<string>();
  // 1) estatística completa de cada jogador (todos os scouts)
  if (f.players?.length) {
    for (const l of playerLines(f)) {
      const clubId = clubOf(l.teamId);
      if (!clubId) continue;
      const pl = await pool(clubId);
      const p = pl.find((x: any) => x.externalIds?.apiFootball === l.afId) ?? pl.find((x) => samePerson(x, { name: l.name }));
      if (!p) { inc('jogadoresNaoEncontrados'); continue; }
      if (p.externalIds?.apiFootball !== l.afId) await Player.updateOne({ _id: p._id }, { $set: { 'externalIds.apiFootball': l.afId } });
      await save(p._id, clubId, { ...l.line, position: p.position });
      full.add(String(p._id));
      inc('jogadoresComTodosOsScouts');
    }
  }
  // 2) lances (gols, assistências, cartões) de quem ainda não tem a leitura completa deste ciclo
  for (const t of tallyEvents(f.events ?? [])) {
    const clubId = clubOf(t.teamId);
    if (!clubId) continue;
    const p = (await pool(clubId)).find((x) => samePerson(x, { name: t.name }));
    if (!p) { inc('jogadoresNaoEncontrados'); continue; }
    if (full.has(String(p._id))) continue;
    const prev: any = await PlayerMatchStat.findOne({ player: p._id, match: m._id }).lean();
    await save(p._id, clubId, {
      ...(prev ?? {}),
      position: prev?.position ?? p.position,
      minutes: Math.max(prev?.minutes ?? 0, f.fixture.status.elapsed ?? 1, 1),
      goals: Math.max(prev?.goals ?? 0, t.goals),
      assists: Math.max(prev?.assists ?? 0, t.assists),
      ownGoals: Math.max(prev?.ownGoals ?? 0, t.ownGoals),
      yellow: Math.max(prev?.yellow ?? 0, t.yellow),
      red: Math.max(prev?.red ?? 0, t.red),
      secondYellow: Math.max(prev?.secondYellow ?? 0, t.secondYellow),
      penaltiesMissed: Math.max(prev?.penaltiesMissed ?? 0, t.penaltiesMissed),
    });
    inc('lancesGravados');
  }
  // 3) SG e GS de todas as outras linhas do jogo pelos gols sofridos com o jogador em campo
  const conceded = concededGoals(f);
  for (const row of await PlayerMatchStat.find({ match: m._id }).lean()) {
    if (full.has(String(row.player))) continue;
    const teamId = String(row.club) === String(homeId) ? f.teams.home.id : f.teams.away.id;
    const from = (row as any).onFrom ?? 0, to = (row as any).onTo ?? 999;
    const ga = conceded.filter((g) => g.teamId === teamId && g.minute >= from && g.minute <= to).length;
    const line: any = { ...row, goalsConceded: ga, cleanSheet: ga === 0 };
    await save(row.player, row.club, line);
  }
  if (close) {
    await Match.updateOne({ _id: m._id }, { $set: { statsStatus: 'ok', statsSyncedAt: new Date(), statsSource: 'api-football' } });
    inc('jogosFechados');
  }
  const n = await notifyMatchEvents(m._id);
  if (n.sent) inc('notificacoes', n.sent);
}
