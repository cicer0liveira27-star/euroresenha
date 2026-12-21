import { Types } from 'mongoose';
import { Match, Player, PlayerMatchStat, SyncLog } from '../models/index.js';
import { isActiveLeague } from '../config/leagues.js';
import { GOAL_LEAGUES, GoalApi, eventTally, goalPlayerLines, goalStatsComplete, type GoalFixture } from '../providers/goalApi.js';
import { usageToday } from '../providers/http.js';
import { scoreLine } from '../scoring/engine.js';
import { getGameConfig } from './gameConfig.js';
import { samePerson } from './linking.js';
import { clubScore } from './liveEvents.js';
import { notifyMatchEvents } from './push.js';

const LIMIT = () => Number(process.env.GOALAPI_DAILY_LIMIT || 1000);

/**
 * Estatística ao vivo pela GOAL API: a cada ciclo lê a estatística de cada jogador dos jogos da rodada
 * em andamento (todos os scouts) e, quando o placar muda, os gols (para SG/GS com o jogador em campo e
 * gol contra). ~2h depois do início faz a leitura final e fecha a partida. O intervalo se ajusta para as
 * 1.000 requisições do dia durarem até o último jogo.
 */
export async function refreshGoalApiLive(rodada: { start?: Date | null; end?: Date | null }) {
  const api = new GoalApi();
  if (!api.configured || !rodada.start || !rodada.end) return null;
  const now = Date.now();
  const since = new Date(Math.max(rodada.start.getTime(), now - 36 * 3600000));
  const matches = await Match.find({
    kickoff: { $gte: since, $lte: new Date(now + 60000) },
    statsStatus: 'pendente',
    status: { $in: ['ao_vivo', 'encerrado', 'agendado'] },
    leagueKey: { $in: Object.keys(GOAL_LEAGUES).filter(isActiveLeague) },
  }).populate('home away', 'name shortName tla');
  // em jogo (ou começou há < 2h15) e encerrados sem leitura final
  // A estatística de jogador da GOAL API às vezes atrasa: o jogo só fecha quando ela chega ao fim
  // (algum jogador com 90+ min; 85+ se ela travar); até 4h depois do início continua sendo lido.
  const live = matches.filter((m: any) => !m.goalFinalReadAt && (m.status === 'ao_vivo' || (now - m.kickoff.getTime() < 240 * 60000 && now >= m.kickoff.getTime())));
  const finals = live.filter((m: any) => m.status === 'encerrado' && now - m.kickoff.getTime() >= 110 * 60000);
  if (!live.length && !finals.length) return null;

  const quotaLeft = LIMIT() - (await usageToday('goal-api'));
  if (quotaLeft <= 5) return null;
  const dayEnd = new Date(now); dayEnd.setUTCHours(23, 59, 59, 999);
  const lastToday = await Match.findOne({ kickoff: { $gte: new Date(now - 135 * 60000), $lte: dayEnd } }).sort({ kickoff: -1 }).select('kickoff').lean();
  const minutesLeft = lastToday?.kickoff ? Math.max(15, (new Date(lastToday.kickoff).getTime() + 125 * 60000 - now) / 60000) : 15;
  // custo por ciclo ≈ 1,2 requisição por jogo rolando; jogos de hoje que ainda vão começar entram na conta
  const upcoming = await Match.countDocuments({ kickoff: { $gt: new Date(now), $lte: dayEnd }, leagueKey: { $in: Object.keys(GOAL_LEAGUES).filter(isActiveLeague) } });
  const perTick = Math.max(1, live.length * 2);
  const budget = quotaLeft - finals.length * 2 - upcoming * 6;
  const every = Math.min(15, Math.max(3, (minutesLeft * perTick) / Math.max(1, budget)));
  const last = await SyncLog.findOne({ operation: 'estatisticas-ao-vivo' }).sort({ createdAt: -1 }).lean();
  if (last && now - new Date((last as any).createdAt).getTime() < every * 60000) return null;

  const log = await SyncLog.create({ provider: 'goal-api', operation: 'estatisticas-ao-vivo', trigger: 'automatico' });
  const summary: Record<string, number> = { intervaloMin: Math.round(every * 10) / 10 };
  const errors: { at: Date; message: string; context?: string }[] = [];
  const inc = (k: string, n = 1) => (summary[k] = (summary[k] ?? 0) + n);
  const cfg = await getGameConfig();
  const byDay = new Map<string, GoalFixture[]>();
  const fixtureId = async (m: any): Promise<string | null> => {
    if (m.externalIds?.goalApi) return m.externalIds.goalApi;
    const day = new Date(m.kickoff).toISOString().slice(0, 10);
    const key = `${day}|${m.leagueKey}`;
    if (!byDay.has(key)) byDay.set(key, await api.fixturesByDate(day, GOAL_LEAGUES[m.leagueKey]));
    const best = byDay.get(key)!
      .map((f) => ({ f, s: clubScore(f.homeTeamName, m.home) + clubScore(f.awayTeamName, m.away) }))
      .sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < 1.2) { inc('jogosSemPar'); return null; }
    m.set('externalIds.goalApi', best.f.id);
    await m.save();
    return best.f.id;
  };

  for (const m of [...finals, ...live.filter((x) => !finals.includes(x))] as any[]) {
    try {
      const id = await fixtureId(m);
      if (!id) continue;
      const final = finals.includes(m);
      const pools = new Map<string, any[]>();
      const stats = await api.playerStats(id);
      // lances (gols e assistências) a cada ciclo: chegam antes da estatística de jogador
      const events = await api.events(id);
      const maxMin = Math.max(0, ...[...stats.home, ...stats.away].map((p) => Number(p.minutesPlayed) || 0));
      if (!stats.home.length && !stats.away.length) inc('jogosSemEstatisticaAinda');
      const t = (now - m.kickoff.getTime()) / 60000;
      const complete = goalStatsComplete(maxMin, t);
      const elapsed = Math.min(120, Math.max(1, t <= 47 ? t : t <= 62 ? 45 : t - 15)); // desconta o intervalo
      const lines = goalPlayerLines(stats, events, elapsed);
      for (const l of lines) {
        const clubId = (l.side === 'home' ? m.home : m.away)._id as Types.ObjectId;
        if (!pools.has(String(clubId))) pools.set(String(clubId), await Player.find({ club: clubId, active: true }).select('name fullName position birthDate externalIds').lean());
        const pool = pools.get(String(clubId))!;
        const p = pool.find((x: any) => l.playerId && x.externalIds?.goalApi === l.playerId) ?? pool.find((x) => samePerson(x, { name: l.name }));
        if (!p) { inc('jogadoresNaoEncontrados'); continue; }
        if (l.playerId && (p as any).externalIds?.goalApi !== l.playerId) await Player.updateOne({ _id: p._id }, { $set: { 'externalIds.goalApi': l.playerId } });
        const prev: any = await PlayerMatchStat.findOne({ player: p._id, match: m._id }).select('goalsConceded cleanSheet minutes provisional').lean();
        // linha mais nova (ex.: leitura parcial da Highlightly) não é trocada por dado atrasado da GOAL API
        if (prev?.provisional && (prev.minutes ?? 0) > l.line.minutes + 2 && !(final && complete)) { inc('linhasMaisNovasMantidas'); continue; }
        // sem leitura de gols neste ciclo: mantém SG/GS já calculados
        const line: any = { ...l.line, position: p.position };
        if (!events && prev) { line.goalsConceded = prev.goalsConceded; line.cleanSheet = prev.cleanSheet; }
        if (line.cleanSheet == null) line.cleanSheet = (m.score ? (l.side === 'home' ? m.score.away : m.score.home) : 0) === 0;
        const { points, breakdown } = scoreLine(line, cfg.scoring);
        await PlayerMatchStat.updateOne(
          { player: p._id, match: m._id },
          { $set: { ...line, club: clubId, leagueKey: m.leagueKey, kickoff: m.kickoff, points, breakdown, provisional: !(final && complete) } },
          { upsert: true },
        );
        inc('jogadoresAtualizados');
      }
      m.goalStatsReadAt = new Date();
      // lances: garante gols e assistências mesmo com a estatística de jogador atrasada
      for (const t of eventTally(events)) {
        const clubId = (t.side === 'home' ? m.home : m.away)._id as Types.ObjectId;
        if (!pools.has(String(clubId))) pools.set(String(clubId), await Player.find({ club: clubId, active: true }).select('name fullName position birthDate externalIds').lean());
        const p = pools.get(String(clubId))!.find((x) => samePerson(x, { name: t.name }));
        if (!p) { inc('jogadoresNaoEncontrados'); continue; }
        const prev: any = await PlayerMatchStat.findOne({ player: p._id, match: m._id }).lean();
        if (prev && (prev.goals ?? 0) >= t.goals && (prev.assists ?? 0) >= t.assists) continue;
        const { _id, __v, createdAt, updatedAt, breakdown: _b, points: _p, ...rest } = prev ?? ({} as any);
        const line: any = { ...rest, position: rest.position ?? p.position, minutes: Math.max(rest.minutes ?? 0, 1), goals: Math.max(rest.goals ?? 0, t.goals), assists: Math.max(rest.assists ?? 0, t.assists) };
        const { points, breakdown } = scoreLine(line, cfg.scoring);
        await PlayerMatchStat.updateOne({ player: p._id, match: m._id }, { $set: { ...line, player: p._id, match: m._id, club: clubId, leagueKey: m.leagueKey, kickoff: m.kickoff, points, breakdown, provisional: true } }, { upsert: true });
        inc('lancesGravados');
      }
      if (final && !complete) inc('jogosAguardandoEstatisticaFinal');
      if (final && complete) {
        // leitura final feita; a Highlightly ainda passa para completar as faltas sofridas e fecha o jogo
        m.goalFinalReadAt = new Date();
        m.statsSource = 'goal-api';
        // fecha já (substituições e valorização andam); a Highlightly, quando o admin apertar, só completa as faltas sofridas
        m.statsStatus = 'ok'; m.statsSyncedAt = new Date();
        if (m.externalIds?.highlightly) m.fsPending = true;
        inc('jogosFechados');
      }
      await m.save();
      inc('jogosLidos');
      const n = await notifyMatchEvents(m._id);
      if (n.sent) inc('notificacoes', n.sent);
    } catch (e) {
      errors.push({ at: new Date(), message: e instanceof Error ? e.message : String(e), context: String(m._id) });
      if (/limite diário/.test(String(e))) break;
    }
  }
  await SyncLog.updateOne({ _id: log._id }, { $set: { status: errors.length ? 'parcial' : 'ok', summary, errors, requests: api.requests, finishedAt: new Date() } });
  return summary;
}
