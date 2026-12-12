import { consumeDaily } from './http.js';

/**
 * API-Football (API-Sports, via RapidAPI): só os lances ao vivo — gols, assistências e cartões —
 * para avisar e pontuar enquanto o jogo rola. Uma chamada traz todos os jogos ao vivo das 5 ligas.
 * Docs: https://www.api-football.com/documentation-v3 (GET /fixtures?live=…)
 */
export const AF_LEAGUES: Record<string, number> = { PL: 39, PD: 140, SA: 135, BL1: 78, FL1: 61 };

export interface AfEvent {
  time?: { elapsed?: number | null; extra?: number | null };
  team?: { id?: number; name?: string };
  player?: { id?: number | null; name?: string | null };
  assist?: { id?: number | null; name?: string | null };
  type?: string; // Goal | Card | subst | Var
  detail?: string; // Normal Goal | Own Goal | Penalty | Missed Penalty | Yellow Card | Red Card | Second Yellow card
}
export interface AfFixture {
  fixture: { id: number; date: string; status: { short: string; elapsed?: number | null } };
  league: { id: number };
  teams: { home: { id: number; name: string }; away: { id: number; name: string } };
  goals: { home: number | null; away: number | null };
  events?: AfEvent[];
}

export class ApiFootball {
  public requests = 0;
  constructor(
    private key = process.env.APIFOOTBALL_KEY,
    private host = process.env.APIFOOTBALL_HOST || 'v3.football.api-sports.io',
    private dailyLimit = Number(process.env.APIFOOTBALL_DAILY_LIMIT || 100),
    private fetcher: typeof fetch = fetch,
  ) {}
  get configured() { return !!this.key; }

  private async get<T>(path: string): Promise<T> {
    if (!this.key) throw new Error('[api-football] sem chave');
    await consumeDaily('api-football', this.dailyLimit);
    this.requests++;
    const direct = this.host === 'v3.football.api-sports.io';
    // direto: https://v3.football.api-sports.io/fixtures · RapidAPI: https://api-football-v1.p.rapidapi.com/v3/fixtures
    const r = await this.fetcher(`https://${this.host}${direct ? '' : '/v3'}${path}`, {
      headers: direct ? { 'x-apisports-key': this.key } : { 'x-rapidapi-key': this.key, 'x-rapidapi-host': this.host },
    });
    const body: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`[api-football] HTTP ${r.status} ${body?.message ?? ''}`.trim());
    const errs = body?.errors && (Array.isArray(body.errors) ? body.errors : Object.values(body.errors));
    if (errs?.length) throw new Error(`[api-football] ${errs.join('; ')}`);
    return body as T;
  }

  /** Todos os jogos ao vivo das 5 ligas, com os lances (1 requisição). */
  async liveFixtures(): Promise<AfFixture[]> {
    const ids = Object.values(AF_LEAGUES).join('-');
    const r = await this.get<{ response?: AfFixture[] }>(`/fixtures?live=${ids}`);
    return r.response ?? [];
  }

  /** Jogos por id (até 20), com os lances — usado quando o "ao vivo" não traz os eventos. */
  async fixturesByIds(ids: number[]): Promise<AfFixture[]> {
    if (!ids.length) return [];
    const r = await this.get<{ response?: AfFixture[] }>(`/fixtures?ids=${ids.slice(0, 20).join('-')}`);
    return r.response ?? [];
  }
}

/** Soma os lances por jogador: gols (sem gol contra), assistências, gols contra, amarelos e vermelho. */
export function tallyEvents(events: AfEvent[]) {
  const out = new Map<string, { teamId?: number; name: string; goals: number; assists: number; ownGoals: number; yellow: number; red: number; secondYellow: number; penaltiesMissed: number }>();
  const row = (name: string, teamId?: number) => {
    if (!out.has(name)) out.set(name, { teamId, name, goals: 0, assists: 0, ownGoals: 0, yellow: 0, red: 0, secondYellow: 0, penaltiesMissed: 0 });
    return out.get(name)!;
  };
  for (const e of events) {
    const type = (e.type ?? '').toLowerCase();
    const detail = (e.detail ?? '').toLowerCase();
    const who = e.player?.name?.trim();
    if (!who) continue;
    if (type === 'goal') {
      if (detail.includes('missed')) { row(who, e.team?.id).penaltiesMissed++; continue; }
      if (detail.includes('own')) { row(who, e.team?.id).ownGoals++; continue; }
      row(who, e.team?.id).goals++;
      const a = e.assist?.name?.trim();
      if (a) row(a, e.team?.id).assists++;
    } else if (type === 'card') {
      if (detail.includes('second')) { const r = row(who, e.team?.id); r.secondYellow = 1; r.red = 1; }
      else if (detail.includes('red')) row(who, e.team?.id).red = 1;
      else if (detail.includes('yellow')) row(who, e.team?.id).yellow++;
    }
  }
  return [...out.values()];
}
