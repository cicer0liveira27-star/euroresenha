import { consumeDaily } from './http.js';
import { isActiveLeague } from '../config/leagues.js';

/**
 * API-Football (API-Sports): a estatística ao vivo de todos os jogadores — todos os scouts que
 * pontuam — e os lances para os alertas. Uma chamada por id traz até 20 jogos com lances e jogadores.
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
  /** Só na consulta por id: estatística de cada jogador que entrou em campo. */
  players?: { team: { id: number; name?: string }; players: { player: { id: number; name: string }; statistics: AfPlayerStats[] }[] }[];
}
/** Estatística do jogador na partida (GET /fixtures?ids=…, bloco "players"). */
export interface AfPlayerStats {
  games?: { minutes?: number | null; position?: string | null; substitute?: boolean | null; rating?: string | null };
  offsides?: number | null;
  shots?: { total?: number | null; on?: number | null };
  goals?: { total?: number | null; conceded?: number | null; assists?: number | null; saves?: number | null };
  tackles?: { total?: number | null; blocks?: number | null; interceptions?: number | null };
  fouls?: { drawn?: number | null; committed?: number | null };
  cards?: { yellow?: number | null; red?: number | null };
  penalty?: { won?: number | null; commited?: number | null; committed?: number | null; scored?: number | null; missed?: number | null; saved?: number | null };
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

  /** Todos os jogos ao vivo das ligas em jogo, com os lances (1 requisição). */
  async liveFixtures(): Promise<AfFixture[]> {
    const ids = Object.entries(AF_LEAGUES).filter(([k]) => isActiveLeague(k)).map(([, v]) => v).join('-');
    const r = await this.get<{ response?: AfFixture[] }>(`/fixtures?live=${ids}`);
    return r.response ?? [];
  }

  /** Estatística de cada jogador de UM jogo (1 requisição; o plano grátis aceita). */
  async fixturePlayers(id: number): Promise<NonNullable<AfFixture['players']>> {
    const r = await this.get<{ response?: NonNullable<AfFixture['players']> }>(`/fixtures/players?fixture=${id}`);
    return r.response ?? [];
  }

  /** Um jogo por id, com lances e placar (1 requisição). */
  async fixtureById(id: number): Promise<AfFixture | null> {
    const r = await this.get<{ response?: AfFixture[] }>(`/fixtures?id=${id}`);
    return r.response?.[0] ?? null;
  }

  /** Jogos por id (até 20) — o plano grátis NÃO aceita este parâmetro. */
  async fixturesByIds(ids: number[]): Promise<AfFixture[]> {
    if (!ids.length) return [];
    const r = await this.get<{ response?: AfFixture[] }>(`/fixtures?ids=${ids.slice(0, 20).join('-')}`);
    return r.response ?? [];
  }
}

const n = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : v == null ? 0 : Number(v) || 0);
const elapsedOf = (e: AfEvent) => (e.time?.elapsed ?? 0) + (e.time?.extra ?? 0);

/**
 * Gols que cada time sofreu, com o minuto. Gol contra: a API-Football às vezes põe no time de quem
 * fez contra, às vezes no beneficiado — fica a leitura que bate com o placar.
 */
export function concededGoals(f: AfFixture): { teamId: number; minute: number }[] {
  const home = f.teams.home.id, away = f.teams.away.id;
  const goals = (f.events ?? []).filter((e) => (e.type ?? '').toLowerCase() === 'goal' && !(e.detail ?? '').toLowerCase().includes('missed'));
  const read = (ownTeamIsConceder: boolean) => goals.map((e) => {
    const own = (e.detail ?? '').toLowerCase().includes('own');
    const scorerTeam = e.team?.id;
    const conceder = own && ownTeamIsConceder ? scorerTeam : scorerTeam === home ? away : home;
    return { teamId: conceder!, minute: elapsedOf(e) };
  });
  const fits = (list: { teamId: number }[]) =>
    list.filter((g) => g.teamId === away).length === (f.goals.home ?? -1) && list.filter((g) => g.teamId === home).length === (f.goals.away ?? -1);
  const a = read(true), b = read(false);
  return fits(a) ? a : fits(b) ? b : a;
}

/**
 * Linha de estatística de cada jogador a partir da API-Football. Gols sofridos (para SG e GS)
 * contam só os gols do adversário com o jogador em campo.
 */
export function playerLines(f: AfFixture) {
  const elapsed = f.fixture.status.elapsed ?? 0;
  const conceded = concededGoals(f);
  const tallies = new Map(tallyEvents(f.events ?? []).map((t) => [`${t.teamId}|${t.name}`, t]));
  const out: { teamId: number; afId: number; name: string; line: Record<string, any> }[] = [];
  for (const team of f.players ?? []) {
    for (const { player, statistics } of team.players ?? []) {
      const st = statistics?.[0];
      const minutes = n(st?.games?.minutes);
      if (!st || minutes <= 0) continue;
      const started = st.games?.substitute === false;
      // em campo de [from, to]: titular sai aos `minutes` se jogou menos que o tempo corrido; reserva entra no fim
      const total = Math.max(elapsed, minutes);
      const from = started ? 0 : Math.max(0, total - minutes);
      const to = started && minutes < total - 2 ? minutes : 999;
      const ga = conceded.filter((g) => g.teamId === team.team.id && g.minute >= from && g.minute <= to).length;
      const t = tallies.get(`${team.team.id}|${player.name}`);
      const shotsTotal = st.shots?.total == null ? 0 : n(st.shots.total);
      const shotsOn = st.shots?.on == null ? 0 : n(st.shots.on);
      out.push({
        teamId: team.team.id,
        afId: player.id,
        name: player.name,
        line: {
          minutes,
          started,
          goals: n(st.goals?.total),
          assists: n(st.goals?.assists),
          shotsTotal,
          shotsOnTarget: shotsOn,
          shotsOffTarget: Math.max(0, shotsTotal - shotsOn),
          foulsCommitted: n(st.fouls?.committed),
          foulsSuffered: n(st.fouls?.drawn),
          offsides: n(st.offsides),
          tackles: n(st.tackles?.total),
          interceptions: n(st.tackles?.interceptions),
          saves: n(st.goals?.saves),
          goalsConceded: ga,
          onFrom: from,
          onTo: to,
          cleanSheet: ga === 0,
          yellow: Math.max(n(st.cards?.yellow), t?.yellow ?? 0),
          red: Math.max(n(st.cards?.red), t?.red ?? 0),
          secondYellow: t?.secondYellow ?? 0,
          penaltiesMissed: Math.max(n(st.penalty?.missed), t?.penaltiesMissed ?? 0),
          penaltiesSaved: n(st.penalty?.saved),
          penaltiesWon: n(st.penalty?.won),
          penaltiesCommitted: n(st.penalty?.commited ?? st.penalty?.committed),
          ownGoals: t?.ownGoals ?? 0,
          rating: st.games?.rating ? Number(st.games.rating) || null : null,
        },
      });
    }
  }
  return out;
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
