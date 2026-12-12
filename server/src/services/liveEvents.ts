import { Types } from 'mongoose';
import { Club, Match, Player, PlayerMatchStat, SyncLog } from '../models/index.js';
import { AF_LEAGUES, ApiFootball, playerLines, type AfFixture } from '../providers/apiFootball.js';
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
 * Estatística ao vivo (API-Football): a cada ~4 min, com jogos da rodada rolando, lê de uma vez a
 * estatística de todos os jogadores em campo (todos os scouts: gols, assistências, finalizações,
 * desarmes, faltas, impedimentos, defesas, pênaltis, cartões, gols sofridos com o jogador em campo)
 * e manda os alertas. No apito final a mesma leitura fecha a partida; a Highlightly fica de reserva.
 */
export async function refreshApiFootballLive(rodada: { start?: Date | null; end?: Date | null }) {
  const af = new ApiFootball();
  if (!af.configured || !rodada.start || !rodada.end) return null;
  const now = Date.now();
  // só quando há jogo da rodada que pode estar rolando (começou há menos de 2h30)
  const rollingMatches = await Match.find({ kickoff: { $gte: new Date(Math.max(rodada.start.getTime(), now - 150 * 60000)), $lte: new Date(Math.min(rodada.end.getTime(), now + 60000)) }, statsStatus: 'pendente' }).select('externalIds').lean();
  if (!rollingMatches.length) return null;
  // intervalo que faz as 100 leituras do dia durarem até o fim do último jogo de hoje (mín. 4, máx. 15 min)
  const dayEnd = new Date(now); dayEnd.setUTCHours(23, 59, 59, 999);
  const lastToday = await Match.findOne({ kickoff: { $gte: new Date(now - 150 * 60000), $lte: dayEnd } }).sort({ kickoff: -1 }).select('kickoff').lean();
  const minutesLeft = lastToday?.kickoff ? Math.max(0, (new Date(lastToday.kickoff).getTime() + 125 * 60000 - now) / 60000) : 0;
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
    // Jogos já ligados ao id da API-Football: 1 chamada por id traz tudo (lances + jogadores).
    // Se faltar algum, antes uma chamada "ao vivo" para descobrir os ids.
    const known = rollingMatches.map((m: any) => m.externalIds?.apiFootball).filter(Boolean) as number[];
    let ids = known;
    if (known.length < rollingMatches.length) {
      const live = await af.liveFixtures();
      inc('jogosAoVivo', live.length);
      ids = [...new Set([...known, ...live.map((f) => f.fixture.id)])];
    }
    const fixtures: AfFixture[] = ids.length ? await af.fixturesByIds(ids) : [];
    const cfg = await getGameConfig();
    for (const f of fixtures) {
      try {
        const leagueKey = LEAGUE_BY_AF[f.league.id];
        if (!leagueKey) continue;
        let m = await Match.findOne({ 'externalIds.apiFootball': f.fixture.id }).populate('home away', 'name shortName tla');
        if (!m) {
          const kickoff = new Date(f.fixture.date);
          const cands = await Match.find({ leagueKey, kickoff: { $gte: new Date(kickoff.getTime() - 3 * 3600000), $lte: new Date(kickoff.getTime() + 3 * 3600000) } }).populate('home away', 'name shortName tla');
          const best = cands
            .map((c) => ({ c, s: clubScore(f.teams.home.name, c.home as any) + clubScore(f.teams.away.name, c.away as any) }))
            .sort((a, b) => b.s - a.s)[0];
          if (!best || best.s < 1.2) { inc('jogosSemPar'); continue; }
          m = best.c;
          m.set('externalIds.apiFootball', f.fixture.id);
        }
        // placar e situação mais frescos
        const finished = DONE.has(f.fixture.status.short);
        const status = finished ? 'encerrado' : LIVE.has(f.fixture.status.short) ? 'ao_vivo' : null;
        if (status && m.status !== status) m.status = status as any;
        if (f.goals.home != null && f.goals.away != null) m.set('score', { home: f.goals.home, away: f.goals.away });
        await m.save();
        if (m.statsStatus !== 'pendente') continue; // já fechada
        if (!status) continue; // ainda não começou
        const homeId = (m.home as any)._id as Types.ObjectId;
        const awayId = (m.away as any)._id as Types.ObjectId;
        const pools = new Map<string, any[]>();
        const touched = new Set<string>();
        const lines = playerLines(f);
        if (!lines.length) inc('jogosSemEstatisticaDeJogador');
        for (const l of lines) {
          const clubId = l.teamId === f.teams.home.id ? homeId : l.teamId === f.teams.away.id ? awayId : null;
          if (!clubId) continue;
          if (!pools.has(String(clubId))) pools.set(String(clubId), await Player.find({ club: clubId, active: true }).select('name fullName position birthDate externalIds').lean());
          const pool = pools.get(String(clubId))!;
          const p = pool.find((x: any) => x.externalIds?.apiFootball === l.afId) ?? pool.find((x) => samePerson(x, { name: l.name }));
          if (!p) { inc('jogadoresNaoEncontrados'); continue; }
          if ((p as any).externalIds?.apiFootball !== l.afId) await Player.updateOne({ _id: p._id }, { $set: { 'externalIds.apiFootball': l.afId } });
          const line = { ...l.line, position: p.position };
          const { points, breakdown } = scoreLine(line as any, cfg.scoring);
          await PlayerMatchStat.updateOne(
            { player: p._id, match: m._id },
            { $set: { ...line, club: clubId, leagueKey, kickoff: m.kickoff, points, breakdown, provisional: !finished } },
            { upsert: true },
          );
          touched.add(String(p._id));
          inc('jogadoresAtualizados');
        }
        // Linhas antigas do jogo que a API-Football não trouxe (ex.: leitura parcial anterior):
        // acerta SG e GS pelo placar atual para não ficar SG de time que já levou gol.
        for (const row of await PlayerMatchStat.find({ match: m._id })) {
          if (touched.has(String(row.player))) continue;
          const against = String(row.club) === String(homeId) ? f.goals.away ?? 0 : f.goals.home ?? 0;
          const line: any = row.toObject();
          line.goalsConceded = Math.max(line.goalsConceded ?? 0, against);
          line.cleanSheet = line.cleanSheet && against === 0;
          const { points, breakdown } = scoreLine(line, cfg.scoring);
          await PlayerMatchStat.updateOne({ _id: row._id }, { $set: { goalsConceded: line.goalsConceded, cleanSheet: line.cleanSheet, points, breakdown } });
        }
        // Jogo encerrado com a estatística de jogador completa: a API-Football fecha a partida.
        if (finished && lines.length && touched.size >= 18) {
          await Match.updateOne({ _id: m._id }, { $set: { statsStatus: 'ok', statsSyncedAt: new Date(), statsSource: 'api-football' } });
          inc('jogosFechados');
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
