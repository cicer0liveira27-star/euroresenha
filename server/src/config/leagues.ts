/** As ÚNICAS competições permitidas no EuroResenha. Qualquer outra é descartada na importação. */
export type LeagueKey = 'PL' | 'PD' | 'SA' | 'BL1' | 'FL1';

export interface LeagueDef {
  key: LeagueKey;
  name: string;
  country: string; // nome em pt-BR
  countryEn: string; // como os provedores nomeiam o país
  footballDataCode: string;
  highlightlyName: string; // nome usado para resolver o id na Highlightly
}

export const LEAGUES: LeagueDef[] = [
  { key: 'PL', name: 'Premier League', country: 'Inglaterra', countryEn: 'England', footballDataCode: 'PL', highlightlyName: 'Premier League' },
  { key: 'PD', name: 'La Liga', country: 'Espanha', countryEn: 'Spain', footballDataCode: 'PD', highlightlyName: 'La Liga' },
  { key: 'SA', name: 'Serie A', country: 'Itália', countryEn: 'Italy', footballDataCode: 'SA', highlightlyName: 'Serie A' },
  { key: 'BL1', name: 'Bundesliga', country: 'Alemanha', countryEn: 'Germany', footballDataCode: 'BL1', highlightlyName: 'Bundesliga' },
  { key: 'FL1', name: 'Ligue 1', country: 'França', countryEn: 'France', footballDataCode: 'FL1', highlightlyName: 'Ligue 1' },
];

export const LEAGUE_KEYS = LEAGUES.map((l) => l.key);
export const leagueByKey = (k: string) => LEAGUES.find((l) => l.key === k);
