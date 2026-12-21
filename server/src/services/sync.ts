import { env } from '../config/env.js';
import { ACTIVE_LEAGUES, ACTIVE_LEAGUE_KEYS, countingMatches, type LeagueDef } from '../config/leagues.js';
import { Club, Competition, Match, Player, PlayerMatchStat, ProviderMap, Rodada, SyncLog } from '../models/index.js';
import { getCalendarProvider, getStatsProvider } from '../providers/index.js';
import { WikimediaPhotos } from '../providers/wikimedia.js';
import { MissingKeyError, QuotaExceededError, usageToday } from '../providers/http.js';
import { scoreLine } from '../scoring/engine.js';
import { getGameConfig } from './gameConfig.js';
import { upsertClub, upsertMatch, upsertPlayerFromLine, upsertSquadPlayer } from './linking.js';
import { refreshCoaches, upsertCoach } from './coaches.js';
import { applyPosition } from './positions.js';
import { notifyMatchEvents } from './push.js';
import { refreshApiFootballLive } from './liveEvents.js';
import { refreshGoalApiLive } from './goalLive.js';
import { completeFromHighlightly } from '../providers/goalApi.js';
import { nameSimilarity, normalizeName } from '../utils/names.js';
import { recomputePlayerSeason, ensureInitialPrices, expireInjuries } from './players.js';
import { rebuildRodadas } from './rodadas.js';

export type SyncOperation = 'calendario' | 'partidas-estatisticas' | 'estatisticas' | 'perfis' | 'posicoes' | 'posicoes-wikidata' | 'fotos' | 'completa';
type Trigger = 'manual' | 'automatico';

let running: string | null = null;
const LOCK_MS = 6 * 60 * 1000;

/** Sincronização em andamento (nesta instância ou em outra, via banco). Logs 'rodando' antigos expiram. */
export async function currentSync(): Promise<string | null> {
  if (running) return running;
  await SyncLog.updateMany({ status: 'rodando', createdAt: { $lt: new Date(Date.now() - LOCK_MS) } }, { $set: { status: 'erro', message: 'Interrompida (tempo limite).', finishedAt: new Date() } });
  const live = await SyncLog.findOne({ status: 'rodando' }).sort({ createdAt: -1 }).lean();
  return live ? String(live.operation) : null;
}

class Run {
  log!: InstanceType<typeof SyncLog>;
  errors: { at: Date; message: string; context?: string }[] = [];
  summary: Record<string, number | string> = {};
  constructor(public provider: string, public operation: string, public trigger: Trigger) {}
  async start() {
    this.log = await SyncLog.create({ provider: this.provider, operation: this.operation, trigger: this.trigger });
  }
  err(e: unknown, context?: string) {
    const message = e instanceof Error ? e.message : String(e);
    this.errors.push({ at: new Date(), message, context });
    console.error(`[sync:${this.operation}] ${context ?? ''} ${message}`);
  }
  inc(k: string, n = 1) {
    this.summary[k] = ((this.summary[k] as number) ?? 0) + n;
  }
  async finish(requests: number, status?: 'ok' | 'parcial' | 'erro', message?: string) {
    const st = status ?? (this.errors.length ? 'parcial' : 'ok');
    Object.assign(this.log, { status: st, requests, summary: this.summary, errors: this.errors.slice(0, 200), message, finishedAt: new Date() });
    await this.log.save();
    return this.log;
  }
}

async function guarded<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const busy = await currentSync();
  if (busy) throw new Error(`Já existe uma sincronização em andamento (${busy}). Aguarde terminar.`);
  running = name;
  try {
    return await fn();
  } finally {
    running = null;
  }
}

/** 1) Calendário: clubes e partidas das ligas em jogo pela fonte de calendário (padrão: football-data.org). */
export async function syncCalendar(trigger: Trigger = 'manual', leagues: LeagueDef[] = ACTIVE_LEAGUES) {
  return guarded('calendario', async () => {
    const provider = getCalendarProvider();
    const run = new Run(provider.name, 'calendario', trigger);
    await run.start();
    const season = env.SEASON_YEAR;
    try {
      for (const lg of leagues) {
        await Competition.updateOne(
          { key: lg.key },
          { $set: { name: lg.name, country: lg.country, season } },
          { upsert: true },
        );
        try {
          const clubs = await provider.fetchClubs(lg, season);
          const seen: string[] = [];
          for (const c of clubs) {
            const club = await upsertClub(lg.key, provider.name, c);
            seen.push(String(club._id));
            run.inc('clubes');
            if (c.coach) {
              try { await upsertCoach(c.coach, club._id, lg.key); run.inc('tecnicos'); } catch (e) { run.err(e, `${lg.name}: técnico ${c.name}`); }
            }
            for (const sp of c.squad ?? []) {
              try {
                const r = await upsertSquadPlayer(sp, club._id, lg.key);
                if (r.created) run.inc('jogadoresNovosDoElenco');
                else if (r.player) run.inc('jogadoresDoElenco');
              } catch (e) {
                run.err(e, `${lg.name}: elenco ${c.name} / ${sp.name}`);
              }
            }
          }
          // clube que saiu da liga (rebaixado/subiu): desativa, não apaga
          if (seen.length >= 16) {
            const r = await Club.updateMany({ leagueKey: lg.key, _id: { $nin: seen }, 'externalIds.footballData': { $exists: true } }, { $set: { active: false } });
            run.inc('clubesInativados', r.modifiedCount);
          }
        } catch (e) {
          if (e instanceof MissingKeyError) throw e;
          run.err(e, `${lg.name}: clubes`);
        }
        try {
          const matches = await provider.fetchMatches(lg, season);
          for (const m of matches) {
            try {
              const home = await upsertClub(lg.key, provider.name, m.home);
              const away = await upsertClub(lg.key, provider.name, m.away);
              await upsertMatch(lg.key, season, provider.name, m, home._id, away._id);
              run.inc('partidas');
            } catch (e) {
              run.err(e, `${lg.name}: partida ${m.externalId}`);
            }
          }
        } catch (e) {
          if (e instanceof MissingKeyError) throw e;
          run.err(e, `${lg.name}: partidas`);
        }
      }
      await ensureInitialPrices(); // preço inicial dos jogadores novos vindos dos elencos
      await refreshCoaches();
      await rebuildRodadas();
      return await run.finish(provider.requests);
    } catch (e) {
      run.err(e, 'geral');
      return run.finish(provider.requests, 'erro', e instanceof Error ? e.message : String(e));
    }
  });
}

async function highlightlyLeagueId(provider: ReturnType<typeof getStatsProvider>, lg: LeagueDef) {
  const saved = await ProviderMap.findOne({ provider: 'highlightly', kind: 'league', key: lg.key });
  if (saved?.externalId) return saved.externalId;
  const id = await provider.resolveLeagueId(lg, env.SEASON_YEAR);
  if (id) await ProviderMap.updateOne({ provider: 'highlightly', kind: 'league', key: lg.key }, { $set: { externalId: id, label: lg.name } }, { upsert: true });
  return id;
}

/** 2) Partidas na fonte de estatísticas, para obter os ids que dão acesso ao box-score. ~5 req por liga. */
export async function syncStatsMatches(trigger: Trigger = 'manual') {
  return guarded('partidas-estatisticas', async () => {
    const provider = getStatsProvider();
    const run = new Run(provider.name, 'partidas-estatisticas', trigger);
    await run.start();
    try {
      for (const lg of ACTIVE_LEAGUES) {
        try {
          const leagueId = await highlightlyLeagueId(provider, lg);
          if (!leagueId) {
            run.err(new Error('liga não encontrada na Highlightly — defina o id em Admin → Fontes'), lg.name);
            continue;
          }
          const matches = await provider.fetchMatchesByLeagueId(leagueId, env.SEASON_YEAR);
          for (const m of matches) {
            try {
              const home = await upsertClub(lg.key, provider.name, m.home);
              const away = await upsertClub(lg.key, provider.name, m.away);
              await upsertMatch(lg.key, env.SEASON_YEAR, provider.name, m, home._id, away._id);
              run.inc('partidas');
            } catch (e) {
              run.err(e, `${lg.name}: partida ${m.externalId}`);
            }
          }
        } catch (e) {
          if (e instanceof QuotaExceededError || e instanceof MissingKeyError) throw e;
          run.err(e, lg.name);
        }
      }
      if (provider.lastPlanMessage) run.summary.avisoDoPlano = provider.lastPlanMessage;
      await rebuildRodadas();
      return await run.finish(provider.requests);
    } catch (e) {
      run.err(e, 'geral');
      const partial = e instanceof QuotaExceededError;
      return run.finish(provider.requests, partial ? 'parcial' : 'erro', e instanceof Error ? e.message : String(e));
    }
  });
}

/** 3) Estatísticas individuais das partidas encerradas (box-score + gols contra). Mais recentes primeiro. */
/**
 * Só interessam ao jogo as partidas a partir da primeira rodada escalada: jogos anteriores não
 * gastam a cota da Highlightly (havia centenas na fila consumindo as leituras do dia).
 */
async function statsSince(): Promise<Date> {
  const first = await Rodada.findOne({ status: { $in: ['fechada', 'pontuada'] } }).sort({ number: 1 }).select('start').lean();
  return first?.start ?? new Date(Date.now() - 7 * 86400000);
}

export async function syncMatchStats(trigger: Trigger = 'manual', maxMatches = 40, withOwnGoals = true, liveMatchIds?: unknown[]) {
  return guarded(liveMatchIds ? 'parcial-ao-vivo' : 'estatisticas', async () => {
    const provider = getStatsProvider();
    const run = new Run(provider.name, liveMatchIds ? 'parcial-ao-vivo' : 'estatisticas', trigger);
    await run.start();
    const cfg = await getGameConfig();
    const touchedPlayers = new Set<string>();
    if (false as boolean) {
      // (desligado: com a Highlightly só manual, não há leitura automática a proteger)
      const dayEnd = new Date(); dayEnd.setUTCHours(23, 59, 59, 999);
      const toFinish = await Match.countDocuments(countingMatches({ kickoff: { $gte: new Date(Date.now() - 3 * 3600000), $lte: dayEnd }, statsStatus: 'pendente' }));
      const left = (env.HIGHLIGHTLY_DAILY_LIMIT ?? 100) - (await usageToday('highlightly'));
      maxMatches = Math.max(0, Math.min(maxMatches, Math.floor((left - toFinish * 2) / 2)));
    }
    try {
      // parcial: jogos em andamento escolhidos por quem chamou; final: encerrados ainda sem estatística
      const pending = liveMatchIds
        ? await Match.find({ _id: { $in: liveMatchIds }, 'externalIds.highlightly': { $exists: true } })
        : await Match.find(countingMatches({ status: 'encerrado', $or: [{ statsStatus: 'pendente' }, { fsPending: true }], 'externalIds.highlightly': { $exists: true }, kickoff: { $gte: await statsSince() } }))
            .sort({ kickoff: -1 })
            .limit(maxMatches);
      for (const match of pending) {
        try {
          const box = await provider.fetchBoxScore(match.externalIds!.highlightly!);
          const hoursSince = (Date.now() - match.kickoff!.getTime()) / 3.6e6;
          if (!box.teams.length || box.teams.every((t) => !t.players.length)) {
            if (hoursSince > 72) {
              match.statsStatus = 'indisponivel';
              await match.save();
              run.inc('partidasSemEstatisticas');
            }
            continue;
          }
          const ownGoals = withOwnGoals && provider.fetchOwnGoals ? await provider.fetchOwnGoals(match.externalIds!.highlightly!) : new Map<number, number>();
          for (const t of box.teams) {
            const club = await upsertClub(match.leagueKey, provider.name, t.club);
            const isHome = String(club._id) === String(match.home);
            const conceded = match.score ? (isHome ? match.score.away : match.score.home) : undefined;
            for (const line of t.players) {
              const player = await upsertPlayerFromLine(line, club._id, match.leagueKey, match.kickoff!);
              touchedPlayers.add(String(player._id));
              const position = (player.position ?? line.position ?? 'MEI') as any;
              // gols sofridos: a fonte às vezes só informa para o goleiro; quem jogou o jogo todo
              // (titular, 85+ min) recebe os gols sofridos pelo time
              const gc = line.goalsConceded != null && line.goalsConceded > 0 ? line.goalsConceded : line.started && line.minutes >= 85 && conceded != null ? conceded : line.goalsConceded;
              // Jogo já lido por completo na GOAL API: a Highlightly só completa as faltas sofridas
              // e os cartões do fim do jogo que a GOAL API tenha perdido
              // (que a GOAL API não informa); o resto fica como veio de lá.
              if ((match as any).goalFinalReadAt) {
                const cur: any = await PlayerMatchStat.findOne({ player: player._id, match: match._id, provisional: false }).lean();
                if (cur) {
                  const extra = completeFromHighlightly(cur, line);
                  const merged = { ...cur, ...extra };
                  const sc = scoreLine(merged, cfg.scoring);
                  await PlayerMatchStat.updateOne({ _id: cur._id }, { $set: { ...extra, points: sc.points, breakdown: sc.breakdown } });
                  run.inc('linhasCompletadas');
                  continue;
                }
              }
              const stat = {
                ...line,
                goalsConceded: gc,
                position,
                ownGoals: ownGoals.get(line.externalId) ?? 0,
                cleanSheet: conceded === 0,
              };
              const { points, breakdown } = scoreLine(stat, cfg.scoring);
              await PlayerMatchStat.updateOne(
                { player: player._id, match: match._id },
                {
                  $set: {
                    club: club._id,
                    leagueKey: match.leagueKey,
                    kickoff: match.kickoff,
                    position,
                    minutes: line.minutes,
                    started: line.started,
                    goals: line.goals,
                    assists: line.assists,
                    shotsTotal: line.shotsTotal,
                    shotsOnTarget: line.shotsOnTarget,
                    shotsOffTarget: line.shotsOffTarget,
                    foulsCommitted: line.foulsCommitted,
                    foulsSuffered: line.foulsSuffered,
                    offsides: line.offsides,
                    tackles: line.tackles,
                    interceptions: line.interceptions,
                    saves: line.saves,
                    goalsConceded: gc,
                    yellow: line.yellow,
                    red: line.red,
                    secondYellow: line.secondYellow,
                    penaltiesMissed: line.penaltiesMissed,
                    penaltiesSaved: line.penaltiesSaved,
                    ownGoals: stat.ownGoals,
                    cleanSheet: stat.cleanSheet,
                    rating: line.rating,
                    points,
                    breakdown,
                    provisional: false,
                  },
                },
                { upsert: true },
              );
              run.inc('linhasDeJogador');
            }
          }
          if (liveMatchIds) {
            // leitura parcial: o jogo segue pendente para a leitura final quando terminar
            match.set('liveReads', ((match.get('liveReads') as number) ?? 0) + 1);
            match.set('liveReadAt', new Date());
          } else {
            match.statsStatus = 'ok';
            (match as any).fsPending = undefined;
            match.statsSyncedAt = new Date();
          }
          await match.save();
          run.inc(liveMatchIds ? 'parciaisLidas' : 'partidasProcessadas');
          // alerta de gol/assistência/cartão para quem tem os jogadores na escalação
          try {
            const n = await notifyMatchEvents(match._id);
            if (n.sent) run.inc('notificacoes', n.sent);
          } catch (e) {
            run.err(e, `notificações da partida ${match.externalIds?.highlightly}`);
          }
        } catch (e) {
          if (e instanceof QuotaExceededError || e instanceof MissingKeyError) throw e;
          run.err(e, `partida ${match.externalIds?.highlightly}`);
        }
      }
      run.summary.partidasPendentesRestantes = await Match.countDocuments(countingMatches({ status: 'encerrado', statsStatus: 'pendente', 'externalIds.highlightly': { $exists: true }, kickoff: { $gte: await statsSince() } }));
      return await run.finish(provider.requests);
    } catch (e) {
      run.err(e, 'geral');
      return run.finish(provider.requests, e instanceof QuotaExceededError ? 'parcial' : 'erro', e instanceof Error ? e.message : String(e));
    } finally {
      for (const id of touchedPlayers) await recomputePlayerSeason(id);
      await ensureInitialPrices();
      await refreshCoaches();
    }
  });
}

/** 4) Perfis (nascimento, nacionalidade, pé, altura, posição detalhada, valor de mercado, lesão, clube atual). */
export async function syncProfiles(trigger: Trigger = 'manual', max = 20, onlyGenericPosition = false) {
  return guarded(onlyGenericPosition ? 'posicoes' : 'perfis', async () => {
    const provider = getStatsProvider();
    const run = new Run(provider.name, onlyGenericPosition ? 'posicoes' : 'perfis', trigger);
    await run.start();
    const staleBefore = new Date(Date.now() - 14 * 24 * 3600 * 1000);
    try {
      // A súmula (box-score) só diz "Defender"/"Midfielder"; a posição exata (lateral x zagueiro)
      // vem do perfil. 'posicoes' busca primeiro quem ainda só tem a posição genérica.
      const players = onlyGenericPosition
        ? await Player.find({ 'externalIds.highlightly': { $exists: true }, active: true, leagueKey: { $in: ACTIVE_LEAGUE_KEYS }, positionLocked: { $ne: true }, $or: [{ positionDetail: null }, { positionDetail: '' }], profileSyncedAt: null })
            .sort({ price: -1, 'seasonStats.minutes': -1 })
            .limit(max)
        : await Player.find({ 'externalIds.highlightly': { $exists: true }, leagueKey: { $in: ACTIVE_LEAGUE_KEYS }, $or: [{ profileSyncedAt: null }, { profileSyncedAt: { $lt: staleBefore } }, { status: 'lesionado', profileSyncedAt: { $lt: new Date(Date.now() - 24 * 3600 * 1000) } }] })
            .sort({ profileSyncedAt: 1, 'seasonStats.minutes': -1 })
            .limit(max);
      const activeClubs = await Club.find({ active: true }).lean();
      for (const p of players) {
        try {
          const prof = await provider.fetchPlayerProfile(p.externalIds!.highlightly!);
          p.profileSyncedAt = new Date();
          if (!prof) {
            await p.save();
            continue;
          }
          if (prof.fullName) p.fullName = prof.fullName;
          if (prof.photo && p.photoSource !== 'manual') {
            p.photo = prof.photo;
            p.photoSource = 'highlightly';
            p.photoCredit = undefined;
            p.photoSourceUrl = undefined;
          }
          if (prof.birthDate && !isNaN(prof.birthDate.getTime())) p.birthDate = prof.birthDate;
          if (prof.nationality) p.nationality = prof.nationality;
          if (prof.foot) p.foot = prof.foot;
          if (prof.height) p.height = prof.height;
          if (prof.position) applyPosition(p as any, prof.position, 'perfil', prof.positionDetail);
          if (prof.marketValue) p.marketValue = prof.marketValue;
          if (p.statusLocked) {
            // status definido pelo admin vale até ele mudar ou a data dele vencer
          } else if (prof.activeInjury) {
            p.status = 'lesionado';
            p.statusNote = [prof.activeInjury.reason, prof.activeInjury.until ? `retorno previsto ${prof.activeInjury.until}` : ''].filter(Boolean).join(' — ');
          } else if (p.status === 'lesionado' || p.status === 'nao_informado') {
            p.status = 'ativo';
            p.statusNote = undefined;
          }
          // transferência para fora das 5 ligas
          if (prof.currentClubName) {
            const n = normalizeName(prof.currentClubName);
            const best = Math.max(0, ...activeClubs.map((c) => Math.max(nameSimilarity(n, c.normName ?? ''), nameSimilarity(n, normalizeName(c.name)))));
            const notSeenRecently = !p.lastSeenAt || Date.now() - p.lastSeenAt.getTime() > 30 * 24 * 3600 * 1000;
            if (best < 0.6 && notSeenRecently) {
              p.active = false;
              p.status = 'indisponivel';
              p.statusNote = `Clube atual segundo a fonte: ${prof.currentClubName} (fora das 5 ligas)`;
              run.inc('saiuDasLigas');
            }
          }
          await p.save();
          run.inc('perfis');
        } catch (e) {
          if (e instanceof QuotaExceededError || e instanceof MissingKeyError) throw e;
          run.err(e, `jogador ${p.name}`);
        }
      }
      return await run.finish(provider.requests);
    } catch (e) {
      run.err(e, 'geral');
      return run.finish(provider.requests, e instanceof QuotaExceededError ? 'parcial' : 'erro', e instanceof Error ? e.message : String(e));
    }
  });
}

/** Jogadores ativos cuja posição ainda não foi conferida no Wikidata (nem travada pelo admin). */
const POSITION_PENDING = {
  active: true,
  positionLocked: { $ne: true },
  positionSource: { $nin: ['wikidata', 'admin'] as ('wikidata' | 'admin')[] },
  $or: [{ positionCheckedAt: null }, { positionCheckedAt: { $exists: false } }],
};

export const pendingDefenderPositions = () => Player.countDocuments(POSITION_PENDING);

/**
 * 4c) Posição pelo Wikidata (P413, "posição em campo"), sem gastar cota da Highlightly.
 * É a mesma base do Wikipédia, que o Google mostra no quadro do jogador. Vale para todas as
 * posições e tem prioridade sobre as outras fontes (só o admin passa por cima).
 */
export async function syncWikidataPositions(trigger: Trigger = 'manual', max = 100, timeBudgetMs = 200_000) {
  return guarded('posicoes-wikidata', async () => {
    const wm = new WikimediaPhotos();
    const run = new Run('wikimedia', 'posicoes-wikidata', trigger);
    await run.start();
    const t0 = Date.now();
    try {
      const players = await Player.find(POSITION_PENDING).sort({ price: -1, 'seasonStats.minutes': -1 }).limit(max).populate('club', 'name');
      for (const p of players) {
        if (Date.now() - t0 > timeBudgetMs) break;
        try {
          const r = await wm.findPosition({ name: p.name, fullName: p.fullName, birthDate: p.birthDate, clubName: (p.club as any)?.name }, p.wikidataId);
          p.positionCheckedAt = new Date();
          if (r?.wikidataId) p.wikidataId = r.wikidataId;
          if (r?.position) {
            const before = p.position;
            applyPosition(p as any, r.position, 'wikidata', `${r.label} (Wikidata)`);
            run.inc(before !== p.position ? 'posicoesCorrigidas' : 'confirmadas');
          } else run.inc(r ? 'semPosicaoNoWikidata' : 'naoEncontrados');
          await p.save();
        } catch (e) {
          run.err(e, `jogador ${p.name}`);
        }
      }
      run.summary.restantes = await pendingDefenderPositions();
      return await run.finish(wm.requests);
    } catch (e) {
      run.err(e, 'geral');
      return run.finish(wm.requests, 'erro', e instanceof Error ? e.message : String(e));
    }
  });
}

/**
 * 5) Fotos com licença livre (Wikimedia Commons) para quem não tem foto. Começa pelos jogadores
 * com mais pontos; cada jogador é rebuscado no máximo a cada 30 dias. Respeita um tempo limite.
 */
export async function syncPhotos(trigger: Trigger = 'manual', max = 60, timeBudgetMs = 200_000) {
  return guarded('fotos', async () => {
    const wm = new WikimediaPhotos();
    const run = new Run('wikimedia', 'fotos', trigger);
    await run.start();
    const t0 = Date.now();
    try {
      const recheck = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const players = await Player.find({
        active: true,
        leagueKey: { $in: ACTIVE_LEAGUE_KEYS },
        photoSource: { $ne: 'manual' },
        $and: [
          { $or: [{ photo: null }, { photo: '' }, { photo: { $exists: false } }] },
          { $or: [{ photoCheckedAt: null }, { photoCheckedAt: { $lt: recheck } }] },
        ],
      })
        .sort({ 'seasonStats.points': -1 })
        .limit(max)
        .populate('club', 'name');
      for (const p of players) {
        if (Date.now() - t0 > timeBudgetMs) break;
        try {
          const found = await wm.find({ name: p.name, fullName: p.fullName, birthDate: p.birthDate, clubName: (p.club as any)?.name });
          p.photoCheckedAt = new Date();
          if (found) {
            p.photo = found.url;
            p.photoSource = 'wikimedia';
            p.photoCredit = found.credit;
            p.photoSourceUrl = found.sourceUrl;
            run.inc('fotosEncontradas');
          } else run.inc('semFotoLivre');
          await p.save();
        } catch (e) {
          run.err(e, `jogador ${p.name}`);
        }
      }
      run.summary.semFotoRestantes = await Player.countDocuments({ active: true, $or: [{ photo: null }, { photo: '' }, { photo: { $exists: false } }] });
      return await run.finish(wm.requests);
    } catch (e) {
      run.err(e, 'geral');
      return run.finish(wm.requests, 'erro', e instanceof Error ? e.message : String(e));
    }
  });
}

/**
 * Rotina automática diária, dentro do orçamento: calendário (football-data, grátis), partidas da
 * Highlightly (~25 req), estatísticas das partidas encerradas e, com o que sobrar, perfis.
 */
export async function runDailyBudget(trigger: Trigger = 'automatico') {
  const results: unknown[] = [await expireInjuries().catch(() => null)];
  const limit = env.HIGHLIGHTLY_DAILY_LIMIT;
  const safe = async (fn: () => Promise<unknown>) => {
    try {
      results.push(await fn());
    } catch (e) {
      results.push({ erro: e instanceof Error ? e.message : String(e) });
    }
  };
  if (env.FOOTBALL_DATA_API_KEY) await safe(() => syncCalendar(trigger));
  // Highlightly só roda quando o admin aperta (pedido do dono): nada automático gasta a cota
  if (env.HIGHLIGHTLY_API_KEY && trigger === 'manual') {
    const lastMatches = await SyncLog.findOne({ operation: 'partidas-estatisticas', status: { $in: ['ok', 'parcial'] } }).sort({ createdAt: -1 });
    const stale = !lastMatches || Date.now() - lastMatches.createdAt!.getTime() > 2 * 24 * 3600 * 1000;
    if (stale) await safe(() => syncStatsMatches(trigger));
    const left = () => usageToday('highlightly').then((u) => limit - u);
    const reserveForProfiles = Math.floor(limit * 0.2);
    const forStats = Math.max(0, (await left()) - reserveForProfiles);
    const cap = process.env.VERCEL ? 35 : Infinity; // cabe nos 300 s de uma função
    if (forStats >= 2) await safe(() => syncMatchStats(trigger, Math.min(cap, Math.floor(forStats / 2))));
    const rest = await left();
    if (rest > 0) await safe(() => syncProfiles(trigger, Math.min(process.env.VERCEL ? 25 : rest, rest)));
  }
  await safe(() => syncPhotos(trigger, process.env.VERCEL ? 40 : 150, process.env.VERCEL ? 60_000 : 600_000));
  return results;
}

/**
 * Rodada ao vivo: enquanto a rodada está fechada (jogos acontecendo), a cada 10 minutos no máximo
 * atualiza placar/situação dos jogos da rodada (football-data, 1 requisição por liga) e lê as
 * estatísticas dos jogos que acabaram (Highlightly, poucos por vez para caber na cota do dia).
 */
export async function refreshLiveRodada() {
  const rodada = await Rodada.findOne({ status: 'fechada' }).sort({ number: 1 });
  if (!rodada?.start || !rodada.end) return null;
  const now = Date.now();
  if (now < rodada.start.getTime() || now > rodada.end.getTime() + 12 * 3600 * 1000) return null;
  // lances ao vivo (API-Football): tem o seu próprio intervalo e a sua própria cota
  // estatística ao vivo: GOAL API (todos os scouts); API-Football fica de reserva se configurada
  const lances = process.env.GOALAPI_KEY
    ? await refreshGoalApiLive(rodada).catch((e) => { console.error('[goal-api]', e); return null; })
    : await refreshApiFootballLive(rodada).catch(() => null);
  const last = await SyncLog.findOne({ operation: 'ao-vivo' }).sort({ startedAt: -1, createdAt: -1 }).lean();
  const lastAt = (last as any)?.startedAt ?? (last as any)?.createdAt;
  if (lastAt && now - new Date(lastAt).getTime() < 4 * 60 * 1000) return null; // placar a cada ~4 min
  const out: Record<string, unknown> = { lances };
  try {
    out.placar = await guarded('ao-vivo', async () => {
      const cal = getCalendarProvider();
      const run = new Run(cal.name, 'ao-vivo', 'automatico');
      await run.start();
      const pk = cal.name === 'football-data' ? 'footballData' : 'highlightly';
      try {
        for (const lg of ACTIVE_LEAGUES) {
          try {
            const ms = await cal.fetchMatches(lg, env.SEASON_YEAR);
            for (const m of ms) {
              if (m.kickoff < rodada.start! || m.kickoff > rodada.end!) continue;
              const match = await Match.findOne({ [`externalIds.${pk}`]: m.externalId });
              if (!match) continue;
              const changed = match.status !== m.status || match.score?.home !== m.score?.home || match.score?.away !== m.score?.away;
              if (!changed) continue;
              match.status = m.status as any;
              if (m.score) match.set('score', m.score);
              await match.save();
              run.inc('jogosAtualizados');
            }
          } catch (e) {
            run.err(e, lg.name);
          }
        }
        return await run.finish(cal.requests ?? 0);
      } catch (e) {
        run.err(e, 'geral');
        return run.finish(cal.requests ?? 0, 'erro', e instanceof Error ? e.message : String(e));
      }
    });
  } catch {
    return null; // outra sincronização em andamento: tenta no próximo ciclo
  }
  const win = { kickoff: { $gte: rodada.start, $lte: rodada.end } };
  const pending = await Match.countDocuments(countingMatches({ ...win, status: 'encerrado', statsStatus: 'pendente' }));
  // Highlightly: só manual (botões do Admin)
  // Parcial com o jogo rolando, dentro da cota grátis: até 3 leituras por jogo, sempre guardando 2 leituras por jogo que ainda vai terminar hoje (box-score + gols contra).
  const limit = env.HIGHLIGHTLY_DAILY_LIMIT ?? 100;
  const used = await usageToday('highlightly');
  const dayEnd = new Date(); dayEnd.setUTCHours(23, 59, 59, 999);
  const toFinish = await Match.countDocuments(countingMatches({ kickoff: { $gte: new Date(Math.max(rodada.start.getTime(), now - 36 * 3600000)), $lte: dayEnd }, statsStatus: 'pendente', status: { $in: ['agendado', 'ao_vivo', 'encerrado'] } }));
  let budget = limit - used - toFinish * 2;
  if (budget > 0) {
    const live = await Match.find(countingMatches({ ...win, status: 'ao_vivo', statsStatus: 'pendente', 'externalIds.highlightly': { $exists: true } })).select('kickoff liveReads liveReadAt').lean();
    const due = live.filter((m) => {
      const mins = (now - new Date(m.kickoff!).getTime()) / 60000;
      const reads = (m as any).liveReads ?? 0;
      const since = (m as any).liveReadAt ? (now - new Date((m as any).liveReadAt).getTime()) / 60000 : Infinity;
      // até 3 leituras por jogo: ~30, ~55 e ~80 min de jogo, com 20+ min entre elas
      return (reads === 0 && mins >= 30) || (reads === 1 && mins >= 70 && since >= 20) || (reads === 2 && mins >= 100 && since >= 20);
    }).sort((a: any, b: any) => (a.liveReads ?? 0) - (b.liveReads ?? 0));
    const pick = due.slice(0, Math.max(0, budget)).map((m) => m._id);
    void pick; // leituras parciais da Highlightly desligadas: só manual
  }
  return out;
}
