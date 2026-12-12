import { Types } from 'mongoose';
import { Club, Match, Player, PlayerMatchStat, SyncLog } from '../models/index.js';
import { AF_LEAGUES, ApiFootball, tallyEvents, type AfFixture } from '../providers/apiFootball.js';
import { usageToday } from '../providers/http.js';
import { scoreLine } from '../scoring/engine.js';
import { getGameConfig } from './gameConfig.js';
import { samePerson } from './linking.js';
import { notifyMatchEvents } from './push.js';
import { nameSimilarity, normalizeName } from '../utils/names.js';

const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'SUSP']);
const DONE = new Set(['FT', 'AET', 'PEN']);
const LEAGUE_BY_AF = Object.fromEntries(Object.entries(AF_LEAGUES).map(([k, v]) => [v, k]));

const clubScore = (afName: string, club: { name?: string | null; shortName?: string | null; tla?: string | null }) =>
  Math.max(...[club.name, club.shortName, club.tla].filter(Boolean).map((n) => nameSimilarity(normalizeName(afName), normalizeName(n!))), 0);

/**
 * Lances ao vivo (API-Football): a cada ~4 min, com jogos da rodada rolando, lê gols, assistências e
 * cartões de todos os jogos ao vivo numa só chamada. Grava uma linha provisória por jogador (só esses
 * lances) para a parcial andar e manda os alertas na hora. A leitura da Highlightly no fim do jogo
 * substitui tudo pela estatística completa.
 */
export async function refreshApiFootballLive(rodada: { start?: Date | null; end?: Date | null }) {
  const af = new ApiFootball();
  if (!af.configured || !rodada.start || !rodada.end) return null;
  const now = Date.now();
  // só quando há jogo da rodada que pode estar rolando (começou há menos de 2h15)
  const rolling = await Match.countDocuments({ kickoff: { $gte: new Date(Math.max(rodada.start.getTime(), now - 135 * 60000)), $lte: new Date(Math.min(rodada.end.getTime(), now + 60000)) }, statsStatus: 'pendente' });
  if (!rolling) return null;
  // intervalo que faz as 100 leituras do dia durarem até o fim do último jogo de hoje (mín. 4, máx. 15 min)
  const dayEnd = new Date(now); dayEnd.setUTCHours(23, 59, 59, 999);
  const lastToday = await Match.findOne({ kickoff: { $gte: new Date(now - 135 * 60000), $lte: dayEnd } }).sort({ kickoff: -1 }).select('kickoff').lean();
  const minutesLeft = lastToday?.kickoff ? Math.max(0, (new Date(lastToday.kickoff).getTime() + 115 * 60000 - now) / 60000) : 0;
  const quotaLeft = Number(process.env.APIFOOTBALL_DAILY_LIMIT || 100) - (await usageToday('api-football'));
  if (quotaLeft <= 0) return null;
  const every = Math.min(15, Math.max(4, minutesLeft / Math.max(1, quotaLeft - 2)));
  const last = await SyncLog.findOne({ operation: 'lances-ao-vivo' }).sort({ createdAt: -1 }).lean();
  if (last && now - new Date((last as any).createdAt).getTime() < every * 60000) return null;
  const log = await SyncLog.create({ provider: 'api-football', operation: 'lances-ao-vivo', trigger: 'automatico' });
  const summary: Record<string, number> = {};
  const errors: { at: Date; message: string; context?: string }[] = [];
  const inc = (k: string, n = 1) => (summary[k] = (summary[k] ?? 0) + n);
  try {
    let fixtures: AfFixture[] = await af.liveFixtures();
    inc('jogosAoVivo', fixtures.length);
    if (fixtures.length && fixtures.every((f) => f.events === undefined)) fixtures = await af.fixturesByIds(fixtures.map((f) => f.fixture.id));
    const cfg = await getGameConfig();
    for (const f of fixtures) {
      try {
        const leagueKey = LEAGUE_BY_AF[f.league.id];
        if (!leagueKey) continue;
        const kickoff = new Date(f.fixture.date);
        const cands = await Match.find({ leagueKey, kickoff: { $gte: new Date(kickoff.getTime() - 3 * 3600000), $lte: new Date(kickoff.getTime() + 3 * 3600000) } }).populate('home away', 'name shortName tla');
        const match = cands
          .map((m) => ({ m, s: clubScore(f.teams.home.name, m.home as any) + clubScore(f.teams.away.name, m.away as any) }))
          .sort((a, b) => b.s - a.s)[0];
        if (!match || match.s < 1.2) { inc('jogosSemPar'); continue; }
        const m = match.m;
        // placar e situação mais frescos
        const status = DONE.has(f.fixture.status.short) ? 'encerrado' : LIVE.has(f.fixture.status.short) ? 'ao_vivo' : null;
        if (status && m.status !== status) m.status = status as any;
        if (f.goals.home != null && f.goals.away != null) m.set('score', { home: f.goals.home, away: f.goals.away });
        await m.save();
        if (m.statsStatus !== 'pendente') continue; // já tem a estatística completa
        const homeId = (m.home as any)._id as Types.ObjectId;
        const awayId = (m.away as any)._id as Types.ObjectId;
        const pools = new Map<string, any[]>();
        for (const t of tallyEvents(f.events ?? [])) {
          const clubId = t.teamId === f.teams.home.id ? homeId : t.teamId === f.teams.away.id ? awayId : null;
          if (!clubId) continue;
          if (!pools.has(String(clubId))) pools.set(String(clubId), await Player.find({ club: clubId, active: true }).select('name fullName position birthDate').lean());
          const p = pools.get(String(clubId))!.find((x) => samePerson(x, { name: t.name }));
          if (!p) { inc('jogadoresNaoEncontrados'); continue; }
          const prev = await PlayerMatchStat.findOne({ player: p._id, match: m._id }).lean();
          const merged = {
            position: (prev?.position ?? p.position) as any,
            minutes: Math.max(prev?.minutes ?? 0, f.fixture.status.elapsed ?? 1, 1),
            started: prev?.started ?? false,
            goals: Math.max(prev?.goals ?? 0, t.goals),
            assists: Math.max(prev?.assists ?? 0, t.assists),
            ownGoals: Math.max(prev?.ownGoals ?? 0, t.ownGoals),
            yellow: Math.max(prev?.yellow ?? 0, t.yellow),
            red: Math.max(prev?.red ?? 0, t.red),
            secondYellow: Math.max(prev?.secondYellow ?? 0, t.secondYellow),
            penaltiesMissed: Math.max(prev?.penaltiesMissed ?? 0, t.penaltiesMissed),
            shotsTotal: prev?.shotsTotal ?? null, shotsOnTarget: prev?.shotsOnTarget ?? null, shotsOffTarget: (prev as any)?.shotsOffTarget ?? null,
            foulsCommitted: (prev as any)?.foulsCommitted ?? null, foulsSuffered: (prev as any)?.foulsSuffered ?? null, offsides: (prev as any)?.offsides ?? null,
            tackles: prev?.tackles ?? null, interceptions: prev?.interceptions ?? null, saves: prev?.saves ?? null,
            goalsConceded: prev?.goalsConceded ?? null, penaltiesSaved: prev?.penaltiesSaved ?? null,
            cleanSheet: false,
          };
          const { points, breakdown } = scoreLine(merged as any, cfg.scoring);
          await PlayerMatchStat.updateOne(
            { player: p._id, match: m._id },
            { $set: { ...merged, club: clubId, leagueKey, kickoff: m.kickoff, points, breakdown, provisional: true } },
            { upsert: true },
          );
          inc('lancesGravados');
        }
        const n = await notifyMatchEvents(m._id);
        if (n.sent) inc('notificacoes', n.sent);
      } catch (e) {
        errors.push({ at: new Date(), message: e instanceof Error ? e.message : String(e), context: `${f.teams.home.name} x ${f.teams.away.name}` });
      }
    }
    await SyncLog.updateOne({ _id: log._id }, { $set: { status: errors.length ? 'parcial' : 'ok', summary, errors, requests: af.requests, finishedAt: new Date() } });
  } catch (e) {
    await SyncLog.updateOne({ _id: log._id }, { $set: { status: 'erro', summary, message: e instanceof Error ? e.message : String(e), errors: [{ at: new Date(), message: e instanceof Error ? e.message : String(e) }], requests: af.requests, finishedAt: new Date() } });
  }
  return summary;
}
