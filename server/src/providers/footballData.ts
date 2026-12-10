import { env } from '../config/env.js';
import type { LeagueDef } from '../config/leagues.js';
import { createThrottle, getJson, MissingKeyError, type Fetcher } from './http.js';
import type { CalendarProvider, MatchStatus, ProviderClub, ProviderMatch } from './types.js';

/**
 * football-data.org API v4 — https://docs.football-data.org
 * Endpoints usados (documentação oficial):
 *   GET /v4/competitions/{code}/teams?season=YYYY
 *   GET /v4/competitions/{code}/matches?season=YYYY
 * Autenticação: cabeçalho X-Auth-Token. Plano grátis: 10 chamadas/min,
 * sem elencos, escalações, autores de gols ou cartões.
 * Licença: exibir "Football data provided by the Football-Data.org API".
 */
const BASE = 'https://api.football-data.org/v4';

interface FdTeam { id: number; name: string; shortName?: string; tla?: string; crest?: string }
interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score?: { fullTime?: { home: number | null; away: number | null } };
}

export function mapFdStatus(s: string): MatchStatus {
  switch (s) {
    case 'IN_PLAY':
    case 'PAUSED':
    case 'LIVE':
      return 'ao_vivo';
    case 'FINISHED':
    case 'AWARDED':
      return 'encerrado';
    case 'POSTPONED':
    case 'SUSPENDED':
      return 'adiado';
    case 'CANCELLED':
      return 'cancelado';
    default:
      return 'agendado'; // SCHEDULED, TIMED
  }
}

const toClub = (t: FdTeam): ProviderClub => ({ externalId: t.id, name: t.name, shortName: t.shortName, tla: t.tla, crest: t.crest });

export function mapFdMatch(m: FdMatch): ProviderMatch {
  return {
    externalId: m.id,
    kickoff: new Date(m.utcDate),
    status: mapFdStatus(m.status),
    matchday: m.matchday ?? undefined,
    home: toClub(m.homeTeam),
    away: toClub(m.awayTeam),
    score: m.score?.fullTime ? { home: m.score.fullTime.home, away: m.score.fullTime.away } : undefined,
  };
}

export class FootballDataProvider implements CalendarProvider {
  readonly name = 'football-data';
  private throttle = createThrottle(env.FOOTBALL_DATA_PER_MINUTE);
  public requests = 0;

  constructor(private apiKey = env.FOOTBALL_DATA_API_KEY, private fetcher: Fetcher = fetch) {}

  private async get<T>(path: string): Promise<T> {
    if (!this.apiKey) throw new MissingKeyError(this.name, 'FOOTBALL_DATA_API_KEY');
    await this.throttle();
    this.requests++;
    return getJson<T>(this.name, `${BASE}${path}`, { 'X-Auth-Token': this.apiKey }, this.fetcher);
  }

  async fetchClubs(league: LeagueDef, season: number) {
    const r = await this.get<{ teams: FdTeam[] }>(`/competitions/${league.footballDataCode}/teams?season=${season}`);
    return (r.teams ?? []).map(toClub);
  }

  async fetchMatches(league: LeagueDef, season: number) {
    const r = await this.get<{ matches: FdMatch[] }>(`/competitions/${league.footballDataCode}/matches?season=${season}`);
    return (r.matches ?? []).map(mapFdMatch);
  }

  /** Usado pelo `npm run test:providers`. */
  async ping() {
    return this.get<{ name: string; currentSeason?: { startDate: string; endDate: string } }>(`/competitions/PL`);
  }
}
