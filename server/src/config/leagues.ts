/**
 * Competições do EuroResenha. Desde a rodada 16 só La Liga, Serie A e Premier League estão em jogo
 * (active). Bundesliga e Ligue 1 ficam cadastradas só para o histórico: os jogos delas até a
 * rodada 15 continuam contando, mas não entram mais no calendário, no mercado nem na pontuação.
 */
export type LeagueKey = 'PL' | 'PD' | 'SA' | 'BL1' | 'FL1';

export interface LeagueDef {
  key: LeagueKey;
  name: string;
  country: string; // nome em pt-BR
  countryEn: string; // como os provedores nomeiam o país
  footballDataCode: string;
  highlightlyName: string; // nome usado para resolver o id na Highlightly
  clubs: number; // clubes na temporada: acima disso, um clube novo é suspeito de duplicata
  active: boolean; // false = liga saiu do jogo (só histórico)
}

export const LEAGUES: LeagueDef[] = [
  { key: 'PL', name: 'Premier League', country: 'Inglaterra', countryEn: 'England', footballDataCode: 'PL', highlightlyName: 'Premier League', clubs: 20, active: true },
  { key: 'PD', name: 'La Liga', country: 'Espanha', countryEn: 'Spain', footballDataCode: 'PD', highlightlyName: 'La Liga', clubs: 20, active: true },
  { key: 'SA', name: 'Serie A', country: 'Itália', countryEn: 'Italy', footballDataCode: 'SA', highlightlyName: 'Serie A', clubs: 20, active: true },
  { key: 'BL1', name: 'Bundesliga', country: 'Alemanha', countryEn: 'Germany', footballDataCode: 'BL1', highlightlyName: 'Bundesliga', clubs: 18, active: false },
  { key: 'FL1', name: 'Ligue 1', country: 'França', countryEn: 'France', footballDataCode: 'FL1', highlightlyName: 'Ligue 1', clubs: 18, active: false },
];

export const LEAGUE_KEYS = LEAGUES.map((l) => l.key);
export const leagueByKey = (k: string) => LEAGUES.find((l) => l.key === k);

/** Ligas em jogo (calendário, mercado, pontuação). */
export const ACTIVE_LEAGUES = LEAGUES.filter((l) => l.active);
export const ACTIVE_LEAGUE_KEYS = ACTIVE_LEAGUES.map((l) => l.key);
export const isActiveLeague = (k?: string | null) => !!k && ACTIVE_LEAGUE_KEYS.includes(k as LeagueKey);

/**
 * Início da rodada 16 (terça 15/12/2026, 00:00 de Brasília). Jogos das ligas que saíram antes
 * disso continuam valendo (a rodada 15 foi disputada com elas); depois disso, não contam.
 */
export const REMOVED_LEAGUES_CUTOFF = new Date('2026-12-15T03:00:00.000Z');

/** Filtro de partidas que contam para o jogo: ligas ativas, ou qualquer liga antes do corte. */
export const countingMatchFilter = () => ({
  $or: [{ leagueKey: { $in: ACTIVE_LEAGUE_KEYS } }, { kickoff: { $lt: REMOVED_LEAGUES_CUTOFF } }],
});

/** Junta o filtro de ligas que contam a uma consulta de partidas, sem brigar com um $or dela. */
export function countingMatches(q: Record<string, any>): Record<string, any> {
  const and = Array.isArray(q.$and) ? q.$and : [];
  return { ...q, $and: [...and, countingMatchFilter()] };
}
