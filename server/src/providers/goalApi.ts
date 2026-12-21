import { consumeDaily } from './http.js';

/**
 * GOAL API (goal-api.com, Devuslab LLC): dados licenciados de fornecedores. Por partida traz a
 * estatística de cada jogador (minutos, gols, assistências, finalizações, desarmes, faltas cometidas e
 * sofridas, impedimentos, defesas, pênaltis, bola na trave, cartões) — ao vivo e no fim do jogo.
 * Plano grátis: 1.000 requisições por dia. Chave só no servidor (GOALAPI_KEY).
 */
export const GOAL_LEAGUES: Record<string, string> = {
  PL: 'cmr77dvkr005nrx06lp7rvp49',
  PD: 'cmr77dvnt006nrx063v3w622e',
  SA: 'cmr77dvpd006yrx06zig7907g',
  BL1: 'cmr77dvgm0002rx06rt2uqxii',
  FL1: 'cmr77dvqg007crx06q1kaceyo',
};

export interface GoalFixture {
  id: string;
  leagueId: string;
  kickoffUtc: string;
  matchStatus?: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamScore?: string | null;
  awayTeamScore?: string | null;
}
export interface GoalPlayerStat {
  playerId?: string; playerName: string; playerPosition?: string; teamName?: string;
  isSubstitute?: boolean; minutesPlayed?: string | null; rating?: string | null;
  shotsTotal?: string | null; shotsOnGoal?: string | null; goals?: string | null; goalsConceded?: string | null; assists?: string | null;
  offsides?: string | null; foulsDrawn?: string | null; foulsCommitted?: string | null; tackles?: string | null; interceptions?: string | null;
  saves?: string | null; yellowCards?: string | null; redCards?: string | null; penMiss?: string | null; penSave?: string | null;
  penCommitted?: string | null; penWon?: string | null; hitWoodwork?: string | null;
}
export interface GoalEvent { time?: string; timeNum?: number; type?: string; homeScorer?: string | null; awayScorer?: string | null; homeAssist?: string | null; awayAssist?: string | null; score?: string | null }

export class GoalApi {
  public requests = 0;
  constructor(
    private key = process.env.GOALAPI_KEY,
    private dailyLimit = Number(process.env.GOALAPI_DAILY_LIMIT || 1000),
    private fetcher: typeof fetch = fetch,
  ) {}
  get configured() { return !!this.key; }

  private async get<T>(path: string): Promise<T> {
    if (!this.key) throw new Error('[goal-api] sem chave');
    await consumeDaily('goal-api', this.dailyLimit);
    this.requests++;
    const r = await this.fetcher(`https://api.goal-api.com/v1${path}`, { headers: { Authorization: `Bearer ${this.key}` } });
    const body: any = await r.json().catch(() => ({}));
    if (!r.ok || body?.success === false) throw new Error(`[goal-api] HTTP ${r.status} ${body?.message ?? body?.error ?? ''}`.trim());
    return body as T;
  }

  /** Jogos de uma liga num dia (AAAA-MM-DD, UTC). */
  async fixturesByDate(date: string, leagueId: string): Promise<GoalFixture[]> {
    const r = await this.get<{ data?: GoalFixture[] }>(`/fixtures/date/${date}?leagueId=${leagueId}&limit=50`);
    return r.data ?? [];
  }
  /** Estatística de cada jogador do jogo (casa e fora). */
  async playerStats(id: string): Promise<{ home: GoalPlayerStat[]; away: GoalPlayerStat[] }> {
    const r = await this.get<{ data?: { players?: { home?: GoalPlayerStat[]; away?: GoalPlayerStat[] } } }>(`/fixtures/${id}/statistics`);
    return { home: r.data?.players?.home ?? [], away: r.data?.players?.away ?? [] };
  }
  /** Gols do jogo, com minuto e placar depois de cada um (gol contra vem como "Nome (o.g.)"). */
  async events(id: string): Promise<GoalEvent[]> {
    const r = await this.get<{ data?: GoalEvent[] }>(`/fixtures/${id}/events`);
    return r.data ?? [];
  }
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Minuto e time que sofreu cada gol, pela evolução do placar ("1 - 0", "1 - 1"...). */
export function goalConceded(events: GoalEvent[]): { side: 'home' | 'away'; minute: number }[] {
  let h = 0, a = 0;
  const out: { side: 'home' | 'away'; minute: number }[] = [];
  const goals = events.filter((e) => (e.type ?? '').toUpperCase() === 'GOAL').sort((x, y) => (x.timeNum ?? num(x.time)) - (y.timeNum ?? num(y.time)));
  for (const e of goals) {
    const minute = e.timeNum ?? num(e.time);
    const m = /(\d+)\s*-\s*(\d+)/.exec(e.score ?? '');
    if (m) {
      const nh = Number(m[1]), na = Number(m[2]);
      for (let i = h; i < nh; i++) out.push({ side: 'away', minute });
      for (let i = a; i < na; i++) out.push({ side: 'home', minute });
      h = Math.max(h, nh); a = Math.max(a, na);
    } else if (e.homeScorer) { out.push({ side: 'away', minute }); h++; } else if (e.awayScorer) { out.push({ side: 'home', minute }); a++; }
  }
  return out;
}

/** Gols contra por jogador: "L. Colwill (o.g.)" no lado de quem se beneficiou → jogador do outro lado. */
export function ownGoals(events: GoalEvent[]): { side: 'home' | 'away'; name: string }[] {
  const out: { side: 'home' | 'away'; name: string }[] = [];
  for (const e of events) {
    for (const [field, side] of [['homeScorer', 'away'], ['awayScorer', 'home']] as const) {
      const v = e[field];
      if (v && /\(o\.?g\.?\)/i.test(v)) out.push({ side, name: v.replace(/\(o\.?g\.?\)/i, '').trim() });
    }
  }
  return out;
}

/**
 * Linha de estatística (formato do motor de pontuação) de cada jogador. SG/GS: gols sofridos com o
 * jogador em campo — titular até sair (minutos < tempo de jogo), reserva do minuto em que entrou.
 */
export function goalPlayerLines(stats: { home: GoalPlayerStat[]; away: GoalPlayerStat[] }, events: GoalEvent[] | null, elapsed: number) {
  const conceded = events ? goalConceded(events) : null;
  const ogs = events ? ownGoals(events) : [];
  const out: { side: 'home' | 'away'; playerId?: string; name: string; line: Record<string, any> }[] = [];
  for (const side of ['home', 'away'] as const) {
    for (const p of stats[side]) {
      const minutes = num(p.minutesPlayed);
      if (minutes <= 0) continue;
      const started = p.isSubstitute === false;
      const total = Math.max(elapsed, minutes);
      const from = started ? 0 : Math.max(0, total - minutes);
      const to = started && minutes < total - 2 ? minutes : 999;
      const isGk = /goalkeep/i.test(p.playerPosition ?? '');
      const ga = conceded
        ? conceded.filter((g) => g.side === side && g.minute >= from && g.minute <= to).length
        : isGk ? num(p.goalsConceded) : null;
      const shotsTotal = num(p.shotsTotal), shotsOn = num(p.shotsOnGoal);
      const short = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
      const og = ogs.filter((o) => o.side === side && (short(p.playerName).endsWith(short(o.name.split(' ').pop() ?? '')))).length;
      out.push({
        side, playerId: p.playerId, name: p.playerName,
        line: {
          minutes, started,
          goals: num(p.goals), assists: num(p.assists),
          shotsTotal, shotsOnTarget: shotsOn, shotsOffTarget: Math.max(0, shotsTotal - shotsOn),
          shotsPost: num(p.hitWoodwork),
          foulsCommitted: num(p.foulsCommitted), foulsSuffered: num(p.foulsDrawn), offsides: num(p.offsides),
          tackles: num(p.tackles), interceptions: num(p.interceptions), saves: num(p.saves),
          ...(ga == null ? {} : { goalsConceded: ga, cleanSheet: ga === 0 }),
          onFrom: from, onTo: to,
          yellow: num(p.yellowCards), red: num(p.redCards),
          penaltiesMissed: num(p.penMiss), penaltiesSaved: num(p.penSave), penaltiesWon: num(p.penWon), penaltiesCommitted: num(p.penCommitted),
          ownGoals: og,
          rating: p.rating ? Number(p.rating) || null : null,
        },
      });
    }
  }
  return out;
}

/** Gols e assistências de cada jogador pelos lances (chegam antes da estatística de jogador). */
export function eventTally(events: GoalEvent[]) {
  const out = new Map<string, { side: 'home' | 'away'; name: string; goals: number; assists: number }>();
  const add = (side: 'home' | 'away', name: string | null | undefined, k: 'goals' | 'assists') => {
    if (!name || /\(o\.?g\.?\)/i.test(name)) return;
    const key = `${side}|${name}`;
    const t = out.get(key) ?? { side, name, goals: 0, assists: 0 };
    t[k]++; out.set(key, t);
  };
  for (const e of events) {
    if ((e.type ?? '').toUpperCase() !== 'GOAL') continue;
    add('home', e.homeScorer, 'goals'); add('home', e.homeAssist, 'assists');
    add('away', e.awayScorer, 'goals'); add('away', e.awayAssist, 'assists');
  }
  return [...out.values()];
}

/**
 * A estatística de jogador já é a do fim do jogo? A GOAL API às vezes para uns minutos antes do apito
 * (ex.: 87') e perde os cartões do fim, então o normal é esperar alguém com 90+. Se ela não passar de
 * 85–89 até 3h20 depois do início, aceita assim mesmo; a Highlightly completa os cartões que faltarem.
 */
export function goalStatsComplete(maxMinutes: number, minutesSinceKickoff: number) {
  return maxMinutes >= 90 || (maxMinutes >= 85 && minutesSinceKickoff >= 200);
}

type Extra = { foulsSuffered?: number | null; yellow?: number | null; red?: number | null; secondYellow?: number | null };
/**
 * O que a Highlightly completa numa linha já fechada pela GOAL API: faltas sofridas (que a GOAL API não
 * informa) e cartões que faltaram. Cartão só é acrescentado, nunca retirado.
 */
export function completeFromHighlightly(cur: Extra, hl: Extra) {
  const max = (k: 'yellow' | 'red' | 'secondYellow') => Math.max(cur[k] ?? 0, hl[k] ?? 0);
  return { foulsSuffered: hl.foulsSuffered ?? cur.foulsSuffered, yellow: max('yellow'), red: max('red'), secondYellow: max('secondYellow') };
}
