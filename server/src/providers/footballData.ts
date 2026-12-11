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

interface FdSquadPlayer { id: number; name: string; position?: string | null; dateOfBirth?: string | null; nationality?: string | null }
interface FdCoach { id?: number | null; name?: string | null; firstName?: string | null; lastName?: string | null; nationality?: string | null; dateOfBirth?: string | null }
interface FdTeam { id: number; name: string; shortName?: string; tla?: string; crest?: string; squad?: FdSquadPlayer[]; coach?: FdCoach | null }

/**
 * Posição do elenco da football-data.org. A API usa termos gerais ("Goalkeeper", "Defence",
 * "Midfield", "Offence") e, para muitos jogadores, termos detalhados ("Left-Back", "Centre-Back",
 * "Right Winger", "Centre-Forward"). Só "…-Back" lateral vira LAT.
 */
export function mapFdPosition(p?: string | null): 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA' | undefined {
  if (!p) return undefined;
  const s = p.toLowerCase();
  if (s.includes('goal')) return 'GOL';
  if (s.includes('midfield')) return 'MEI'; // antes de "defen": "Defensive Midfield" é meio-campo
  if (/(left|right)[\s-]*(wing[\s-]*)?back|full[\s-]*back|wing[\s-]*back/.test(s)) return 'LAT';
  if (s.includes('back') || s.includes('defen')) return 'ZAG';
  if (s.includes('offen') || s.includes('forward') || s.includes('striker') || s.includes('wing') || s.includes('attack')) return 'ATA';
  return undefined;
}
const GENERIC_FD = new Set(['goalkeeper', 'defence', 'defender', 'midfield', 'midfielder', 'offence', 'attacker', 'forward']);
export const isSpecificFdPosition = (p?: string | null) => !!p && !GENERIC_FD.has(p.toLowerCase().trim());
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
    return (r.teams ?? []).map((t) => ({
      ...toClub(t),
      coach:
        t.coach && t.coach.id && (t.coach.name || t.coach.lastName)
          ? {
              externalId: t.coach.id,
              name: t.coach.name || [t.coach.firstName, t.coach.lastName].filter(Boolean).join(' '),
              nationality: t.coach.nationality ?? undefined,
              birthDate: t.coach.dateOfBirth ? new Date(t.coach.dateOfBirth) : undefined,
            }
          : undefined,
      squad: (t.squad ?? [])
        .filter((p) => p && p.id && p.name)
        .map((p) => ({
          externalId: p.id,
          name: p.name,
          position: mapFdPosition(p.position),
          positionRaw: p.position ?? undefined,
          birthDate: p.dateOfBirth ? new Date(p.dateOfBirth) : undefined,
          nationality: p.nationality ?? undefined,
        })),
    }));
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
