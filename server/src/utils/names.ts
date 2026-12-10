/** Normalização de nomes para deduplicar clubes/jogadores entre fontes diferentes. */
const STOP = new Set([
  'fc', 'cf', 'afc', 'ac', 'as', 'ssc', 'sc', 'us', 'ss', 'calcio', 'club', 'de', 'del', 'la', 'futbol', 'football',
  'rcd', 'rc', 'ud', 'cd', 'sd', 'ogc', 'vfb', 'vfl', 'tsg', 'sv', 'fsv', 'bc', 'sad', 'hsc', 'losc', 'stade', 'olympique',
  '1', '1899', '1900', '1901', '1907', '1909', '04', '05', '1846', '1910', 'acf', 'cfc', 'balompie', 'real club', 'and',
]);

const ALIASES: Record<string, string> = {
  internazionale: 'inter',
  'inter milano': 'inter',
  'man united': 'manchester united',
  'man utd': 'manchester united',
  'man city': 'manchester city',
  wolves: 'wolverhampton',
  'wolverhampton wanderers': 'wolverhampton',
  'paris saint germain': 'psg',
  'paris sg': 'psg',
  'bayern munchen': 'bayern',
  'bayern munich': 'bayern',
  'borussia monchengladbach': 'gladbach',
  'monchengladbach': 'gladbach',
  'atletico madrid': 'atletico',
  'atletico de madrid': 'atletico',
  'athletic bilbao': 'athletic',
  'athletic club': 'athletic',
  'nottingham forest': 'nottingham',
  "nott'm forest": 'nottingham',
  'tottenham hotspur': 'tottenham',
  spurs: 'tottenham',
  'brighton hove albion': 'brighton',
  'brighton and hove albion': 'brighton',
  'west ham united': 'west ham',
  'newcastle united': 'newcastle',
  'leeds united': 'leeds',
  'hellas verona': 'verona',
  'koln': 'koln',
  'cologne': 'koln',
  'bayer leverkusen': 'leverkusen',
  'eintracht frankfurt': 'frankfurt',
  'rb leipzig': 'leipzig',
  'rasenballsport leipzig': 'leipzig',
  'olympique lyonnais': 'lyon',
  'olympique marseille': 'marseille',
  'olympique de marseille': 'marseille',
  'as monaco': 'monaco',
  'stade rennais': 'rennes',
  'celta vigo': 'celta',
  'rc celta': 'celta',
  'deportivo alaves': 'alaves',
  'real betis': 'betis',
  'real sociedad': 'sociedad',
};

export function stripAccents(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss');
}

export function normalizeName(raw: string): string {
  let s = stripAccents(raw || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (ALIASES[s]) return ALIASES[s];
  const tokens = s.split(' ').filter((t) => t && !STOP.has(t));
  s = tokens.join(' ');
  return ALIASES[s] ?? s;
}

/** Similaridade 0..1 entre dois nomes já normalizados (sobreposição de tokens + contenção). */
export function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  const ta = new Set(a.split(' '));
  const tb = new Set(b.split(' '));
  let inter = 0;
  ta.forEach((t) => tb.has(t) && inter++);
  return inter / Math.max(ta.size, tb.size);
}
