import { env } from '../config/env.js';
import type { LeagueDef } from '../config/leagues.js';
import type { Position } from '../models/index.js';
import { consumeDaily, getJson, MissingKeyError, ProviderError, type Fetcher } from './http.js';
import type { MatchStatus, ProviderBoxScore, ProviderMatch, ProviderPlayerLine, ProviderPlayerProfile, StatsProvider } from './types.js';

/**
 * Highlightly Football API — https://highlightly.net/football-api/documentation/
 * Endpoints usados (OpenAPI oficial docs.json):
 *   GET /leagues?leagueName=&countryName=&season=
 *   GET /matches?leagueId=&season=&limit=100&offset=
 *   GET /box-score/{matchId}     → [{ team, players[] }]
 *   GET /events/{matchId}        → gols contra (tipo "Own Goal")
 *   GET /players/{id}            → perfil, valor de mercado, lesões
 * Autenticação: cabeçalho x-rapidapi-key (chave da Highlightly).
 * Cada chamada consome 1 do limite diário (HIGHLIGHTLY_DAILY_LIMIT).
 */

interface HlTeam { id: number; name: string; logo?: string }
interface HlMatch {
  id: number;
  round?: string;
  date: string;
  homeTeam: HlTeam;
  awayTeam: HlTeam;
  league?: { id: number; season: number; name: string };
  state?: { description?: string; score?: { current?: string | null } };
}
interface HlPaged<T> { data: T[]; pagination?: { totalCount: number; offset: number; limit: number }; plan?: { tier?: string; message?: string } }
type HlStats = Record<string, number | string | null | undefined>;
interface HlBoxPlayer {
  id: number;
  name: string;
  fullName?: string;
  logo?: string;
  matchRating?: string | null;
  shirtNumber?: number;
  isCaptain?: boolean;
  position?: string;
  minutesPlayed?: number;
  isSubstitute?: boolean;
  offsides?: number | string | null; // no nível do jogador, fora de `statistics`
  statistics?: HlStats[] | HlStats;
}

export function mapHlStatus(desc?: string): MatchStatus {
  const d = (desc || '').toLowerCase();
  if (d.startsWith('finished') || d === 'awarded') return 'encerrado';
  if (['first half', 'half time', 'second half', 'extra time', 'break time', 'penalties', 'in progress'].includes(d)) return 'ao_vivo';
  if (d === 'postponed' || d === 'suspended' || d === 'interrupted') return 'adiado';
  if (d === 'cancelled' || d === 'abandoned') return 'cancelado';
  return 'agendado';
}

export function parseScore(s?: string | null): { home: number | null; away: number | null } | undefined {
  if (!s) return undefined;
  const m = s.match(/(\d+)\s*-\s*(\d+)/);
  return m ? { home: Number(m[1]), away: Number(m[2]) } : undefined;
}

export function mapHlPosition(p?: string): Position | undefined {
  if (!p) return undefined;
  const s = p.toLowerCase();
  if (s.includes('goal')) return 'GOL';
  if (s.includes('midfield')) return 'MEI';
  if (/(left|right)[\s-]*(back|wing[\s-]*back)|full[\s-]*back|wing[\s-]*back|lateral/.test(s)) return 'LAT';
  if (s.includes('back') || s.includes('defen')) return 'ZAG';
  if (s.includes('forward') || s.includes('striker') || s.includes('wing') || s.includes('attack')) return 'ATA';
  return undefined;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A doc define `statistics` como array; somamos os valores numéricos por segurança. */
export function mergeStats(stats: HlBoxPlayer['statistics']): HlStats {
  const arr = Array.isArray(stats) ? stats : stats ? [stats] : [];
  const out: HlStats = {};
  for (const s of arr) {
    for (const [k, v] of Object.entries(s)) {
      const n = num(v);
      if (n === null) {
        if (!(k in out)) out[k] = null;
        continue;
      }
      out[k] = ((num(out[k]) ?? 0) as number) + n;
    }
  }
  return out;
}

/** Datas da Highlightly vêm como "25.02.2026", "30/12/2021" ou ISO. Retorna ms UTC ou null. */
export function parseHlDate(v: unknown): number | null {
  if (!v) return null;
  const t = String(v).trim();
  const br = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (br) return Date.UTC(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? ms : null;
}

export function mapBoxPlayer(p: HlBoxPlayer): ProviderPlayerLine {
  const s = mergeStats(p.statistics);
  const n = (k: string) => num(s[k]);
  return {
    externalId: p.id,
    name: p.name,
    fullName: p.fullName,
    photo: p.logo,
    shirtNumber: p.shirtNumber,
    position: mapHlPosition(p.position),
    minutes: num(p.minutesPlayed) ?? 0,
    started: p.isSubstitute === false,
    goals: n('goalsScored') ?? 0,
    assists: n('assists') ?? 0,
    shotsTotal: n('shotsTotal'),
    shotsOnTarget: n('shotsOnTarget'),
    shotsOffTarget: n('shotsOffTarget'),
    foulsCommitted: n('fouledOthers'),
    foulsSuffered: n('fouledByOthers'),
    offsides: num(p.offsides),
    tackles: n('tacklesTotal'),
    interceptions: n('interceptionsTotal'),
    saves: n('goalsSaved'),
    goalsConceded: n('goalsConceded'),
    yellow: n('cardsYellow') ?? 0,
    red: n('cardsRed') ?? 0,
    secondYellow: n('cardsSecondYellow') ?? 0,
    penaltiesMissed: n('penaltiesMissed'),
    penaltiesSaved: null, // a Highlightly não informa pênaltis defendidos no box-score
    ownGoals: 0,
    rating: num(p.matchRating),
  };
}

export function mapHlMatch(m: HlMatch): ProviderMatch {
  const round = m.round ? Number(String(m.round).match(/\d+/)?.[0]) : undefined;
  return {
    externalId: m.id,
    kickoff: new Date(String(m.date).replace(/^"/, '')),
    status: mapHlStatus(m.state?.description),
    matchday: Number.isFinite(round) ? round : undefined,
    home: { externalId: m.homeTeam.id, name: m.homeTeam.name, crest: m.homeTeam.logo },
    away: { externalId: m.awayTeam.id, name: m.awayTeam.name, crest: m.awayTeam.logo },
    score: parseScore(m.state?.score?.current),
  };
}

export class HighlightlyProvider implements StatsProvider {
  readonly name = 'highlightly';
  public requests = 0;
  public lastPlanMessage?: string;

  constructor(
    private apiKey = env.HIGHLIGHTLY_API_KEY,
    private base = env.HIGHLIGHTLY_BASE_URL.replace(/\/$/, ''),
    private dailyLimit = env.HIGHLIGHTLY_DAILY_LIMIT,
    private fetcher: Fetcher = fetch,
  ) {}

  static detectedBase: string | null = null;
  static readonly BASES = [
    'https://sports.highlightly.net/football',
    'https://soccer.highlightly.net',
    'https://sport-highlights-api.p.rapidapi.com/football',
    'https://football-highlights-api.p.rapidapi.com',
  ];

  private async call<T>(base: string, path: string): Promise<T> {
    await consumeDaily(this.name, this.dailyLimit);
    this.requests++;
    const headers: Record<string, string> = { 'x-rapidapi-key': this.apiKey };
    if (base.includes('rapidapi.com')) headers['x-rapidapi-host'] = new URL(base).host;
    return getJson<T>(this.name, `${base}${path}`, headers, this.fetcher);
  }

  private async get<T>(path: string): Promise<T> {
    if (!this.apiKey) throw new MissingKeyError(this.name, 'HIGHLIGHTLY_API_KEY');
    const base = HighlightlyProvider.detectedBase ?? this.base;
    let r: T;
    try {
      r = await this.call<T>(base, path);
    } catch (e) {
      // chave de outro produto (Football API, All Sports ou RapidAPI): tenta os outros endereços oficiais uma vez
      if (!(e instanceof ProviderError) || ![401, 403].includes(e.status) || HighlightlyProvider.detectedBase) throw e;
      let ok: T | null = null;
      for (const alt of HighlightlyProvider.BASES.filter((b) => b !== base)) {
        try {
          ok = await this.call<T>(alt, path);
          HighlightlyProvider.detectedBase = alt;
          console.log(`[highlightly] usando ${alt}`);
          break;
        } catch {
          /* próxima */
        }
      }
      if (ok === null) throw e;
      r = ok;
    }
    const plan = (r as unknown as HlPaged<unknown>)?.plan;
    if (plan?.message) this.lastPlanMessage = plan.message;
    return r;
  }

  async resolveLeagueId(league: LeagueDef, season: number): Promise<number | null> {
    const q = new URLSearchParams({ leagueName: league.highlightlyName, countryName: league.countryEn, season: String(season) });
    const r = await this.get<HlPaged<{ id: number; name: string; country?: { name?: string } }>>(`/leagues?${q}`);
    const exact = r.data.find((l) => l.name === league.highlightlyName && (!l.country?.name || l.country.name === league.countryEn));
    return (exact ?? r.data[0])?.id ?? null;
  }

  async fetchMatchesByLeagueId(leagueId: number, season: number): Promise<ProviderMatch[]> {
    const out: ProviderMatch[] = [];
    let offset = 0;
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({ leagueId: String(leagueId), season: String(season), limit: '100', offset: String(offset) });
      const r = await this.get<HlPaged<HlMatch>>(`/matches?${q}`);
      out.push(...r.data.map(mapHlMatch));
      const total = r.pagination?.totalCount ?? out.length;
      offset += r.data.length;
      if (!r.data.length || offset >= total) break;
    }
    return out;
  }

  async fetchMatches(league: LeagueDef, season: number) {
    const id = await this.resolveLeagueId(league, season);
    if (!id) return [];
    return this.fetchMatchesByLeagueId(id, season);
  }

  /** Clubes derivados das partidas da liga (a Highlightly não filtra /teams por liga). */
  async fetchClubs(league: LeagueDef, season: number) {
    const map = new Map<number, ProviderMatch['home']>();
    for (const m of await this.fetchMatches(league, season)) {
      map.set(m.home.externalId, m.home);
      map.set(m.away.externalId, m.away);
    }
    return [...map.values()];
  }

  async fetchBoxScore(matchExternalId: number): Promise<ProviderBoxScore> {
    const r = await this.get<{ team: HlTeam; players: HlBoxPlayer[] }[]>(`/box-score/${matchExternalId}`);
    return {
      teams: (Array.isArray(r) ? r : []).map((t) => ({
        club: { externalId: t.team.id, name: t.team.name, crest: t.team.logo },
        players: (t.players ?? []).map(mapBoxPlayer),
      })),
    };
  }

  async fetchOwnGoals(matchExternalId: number): Promise<Map<number, number>> {
    const r = await this.get<{ type: string; playerId?: number | null }[]>(`/events/${matchExternalId}`);
    const map = new Map<number, number>();
    for (const e of Array.isArray(r) ? r : []) {
      if (e.type === 'Own Goal' && e.playerId) map.set(e.playerId, (map.get(e.playerId) ?? 0) + 1);
    }
    return map;
  }

  async fetchPlayerProfile(playerExternalId: number): Promise<ProviderPlayerProfile | null> {
    const r = await this.get<any[]>(`/players/${playerExternalId}`);
    const p = Array.isArray(r) ? r[0] : r;
    if (!p) return null;
    const prof = p.profile ?? {};
    const mv = Array.isArray(p.marketValue) && p.marketValue.length
      ? [...p.marketValue].sort((a: any, b: any) => (parseHlDate(b.recordedDate) ?? 0) - (parseHlDate(a.recordedDate) ?? 0))[0]
      : null;
    const now = Date.now();
    // lesão ativa = já começou e ainda não terminou (sem data de fim: só se começou nos últimos 60 dias)
    const injury = (p.injuries ?? []).find((i: any) => {
      const from = parseHlDate(i.fromDate);
      const to = parseHlDate(i.toDate);
      if (from === null || from > now) return false;
      return to !== null ? to + 24 * 3600 * 1000 > now : now - from < 60 * 24 * 3600 * 1000;
    });
    const citizenship = Array.isArray(prof.citizenship) ? prof.citizenship[0] : prof.citizenship;
    return {
      externalId: p.id,
      name: p.name,
      fullName: p.fullName ?? prof.fullName,
      photo: p.logo,
      birthDate: prof.birthDate ? new Date(prof.birthDate) : undefined,
      nationality: citizenship || undefined,
      foot: prof.foot || undefined,
      height: prof.height ? String(prof.height) : undefined,
      positionDetail: prof.position?.main || undefined,
      position: mapHlPosition(prof.position?.main),
      currentClubName: prof.club?.current || undefined,
      marketValue: mv && num(mv.value) !== null ? { value: Number(mv.value), currency: mv.currency, recordedAt: mv.recordedDate } : undefined,
      activeInjury: injury ? { reason: injury.reason, until: injury.toDate } : undefined,
    };
  }

  async ping() {
    return this.get<HlPaged<{ id: number; name: string }>>(`/leagues?${new URLSearchParams({ leagueName: 'Premier League', countryName: 'England' })}`);
  }
}
