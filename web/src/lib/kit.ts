// Camisa do time fantasy. Os ids precisam bater com server/src/config/kit.ts.

export interface Kit { pattern: string; primary: string; secondary: string; tertiary: string; collar: string; sponsor: string }

export const DEFAULT_KIT: Kit = { pattern: 'listras', primary: '#0b3d2e', secondary: '#d9ff4a', tertiary: '#ffffff', collar: 'redonda', sponsor: 'agua-em-po' };

export const PATTERNS: { id: string; label: string }[] = [
  { id: 'lisa', label: 'Lisa' },
  { id: 'listras', label: 'Listras' },
  { id: 'horizontais', label: 'Listras deitadas' },
  { id: 'faixa', label: 'Faixa diagonal' },
  { id: 'metade', label: 'Meio a meio' },
  { id: 'peito', label: 'Faixa no peito' },
  { id: 'v', label: 'V invertido' },
  { id: 'xadrez', label: 'Xadrez' },
  { id: 'risca', label: 'Risca de giz' },
  { id: 'degrade', label: 'Degradê' },
  { id: 'bolinhas', label: 'Bolinhas' },
];

export const COLLARS: { id: string; label: string }[] = [
  { id: 'redonda', label: 'Redonda' },
  { id: 'v', label: 'Gola V' },
  { id: 'polo', label: 'Polo' },
];

export interface Sponsor {
  id: string; name: string; tagline: string;
  /** Texto do patch no peito, uma linha por item. */
  lines: string[];
  bg: string; fg: string; serif?: boolean; icon?: string;
}

/** Patrocinadores 100% fictícios. Qualquer semelhança com a vida real é zoeira. */
export const SPONSORS: Sponsor[] = [
  { id: 'nenhum', name: 'Sem patrocínio', tagline: 'Várzea raiz, camisa limpa e orçamento zerado.', lines: [], bg: 'transparent', fg: 'transparent' },
  { id: 'birigui-buster', name: 'Birigui Buster', tagline: 'Locadora de VHS. Seja gentil, rebobine.', lines: ['BIRIGUI', 'BUSTER'], bg: '#e11d48', fg: '#ffffff', icon: '📼' },
  { id: 'agua-em-po', name: 'Água em Pó', tagline: 'Prática: é só adicionar água.', lines: ['ÁGUA', 'EM PÓ'], bg: '#e0f2fe', fg: '#0369a1', icon: '💧' },
  { id: 'funeraria-deus-te-chama', name: 'Funerária Deus Te Chama', tagline: 'Planos a partir de R$ 9,90. Parcelamos em vida.', lines: ['FUNERÁRIA', 'DEUS TE', 'CHAMA'], bg: '#0a0a0a', fg: '#e7e5e4', serif: true, icon: '✝' },
  { id: 'jegue-express', name: 'Jegue Express', tagline: 'Entrega em até 40 dias úteis. Ou não.', lines: ['JEGUE', 'EXPRESS'], bg: '#92400e', fg: '#fde68a', icon: '🫏' },
  { id: 'consorcio-nunca-contemplado', name: 'Consórcio Nunca Contemplado', tagline: 'Sua carta de crédito chega em 2087.', lines: ['CONSÓRCIO', 'NUNCA', 'CONTEMPLADO'], bg: '#1e3a8a', fg: '#ffffff' },
  { id: 'wifi-da-padaria', name: 'Wi-Fi da Padaria', tagline: 'Senha: pãodequeijo123. Sinal só perto do balcão.', lines: ['WI-FI DA', 'PADARIA'], bg: '#fef3c7', fg: '#78350f', icon: '📶' },
  { id: 'otica-do-bandeirinha', name: 'Ótica do Bandeirinha', tagline: 'Impedimento? Nem a gente enxerga.', lines: ['ÓTICA DO', 'BANDEIRINHA'], bg: '#facc15', fg: '#111827', icon: '👓' },
  { id: 'pastelaria-do-ze', name: 'Pastelaria do Zé', tagline: 'Óleo trocado em 2019. Sabor de tradição.', lines: ['PASTELARIA', 'DO ZÉ'], bg: '#fb923c', fg: '#431407', icon: '🥟' },
  { id: 'academia-shape-de-pudim', name: 'Academia Shape de Pudim', tagline: 'Matrícula grátis. Segunda-feira a gente começa.', lines: ['ACADEMIA', 'SHAPE DE', 'PUDIM'], bg: '#fdf2f8', fg: '#9d174d', icon: '🍮' },
  { id: 'chinelo-voador', name: 'Chinelo Voador', tagline: 'Precisão de mãe brasileira desde sempre.', lines: ['CHINELO', 'VOADOR'], bg: '#16a34a', fg: '#fef08a', icon: '🩴' },
  { id: 'seguros-vai-que-da', name: 'Seguros Vai Que Dá', tagline: 'Cobertura total, exceto tudo.', lines: ['SEGUROS', 'VAI QUE DÁ'], bg: '#ffffff', fg: '#0f172a', icon: '🙏' },
  { id: 'cursinho-agora-vai', name: 'Cursinho Agora Vai', tagline: 'Há 12 anos no terceirão com você.', lines: ['CURSINHO', 'AGORA VAI'], bg: '#7c3aed', fg: '#ffffff', icon: '📚' },
];

export const sponsorById = (id?: string | null) => SPONSORS.find((s) => s.id === id) ?? SPONSORS[0]!;

/** Modelos prontos para quem não quer pensar muito. */
export const PRESETS: { name: string; kit: Kit }[] = [
  { name: 'Clássico da várzea', kit: { pattern: 'listras', primary: '#0b3d2e', secondary: '#d9ff4a', tertiary: '#ffffff', collar: 'redonda', sponsor: 'agua-em-po' } },
  { name: 'Toalha de piquenique', kit: { pattern: 'xadrez', primary: '#ffffff', secondary: '#dc2626', tertiary: '#dc2626', collar: 'polo', sponsor: 'pastelaria-do-ze' } },
  { name: 'Pijama do vovô', kit: { pattern: 'risca', primary: '#1e3a8a', secondary: '#bfdbfe', tertiary: '#ffffff', collar: 'polo', sponsor: 'consorcio-nunca-contemplado' } },
  { name: 'Velório chique', kit: { pattern: 'lisa', primary: '#111111', secondary: '#3f3f46', tertiary: '#e7e5e4', collar: 'v', sponsor: 'funeraria-deus-te-chama' } },
  { name: 'Melancia', kit: { pattern: 'metade', primary: '#15803d', secondary: '#f43f5e', tertiary: '#0a0a0a', collar: 'redonda', sponsor: 'chinelo-voador' } },
  { name: 'Marca-texto', kit: { pattern: 'faixa', primary: '#0a0a0a', secondary: '#d9ff4a', tertiary: '#d9ff4a', collar: 'v', sponsor: 'otica-do-bandeirinha' } },
  { name: 'Fita K7', kit: { pattern: 'peito', primary: '#1d4ed8', secondary: '#e11d48', tertiary: '#facc15', collar: 'redonda', sponsor: 'birigui-buster' } },
  { name: 'Pão de queijo', kit: { pattern: 'bolinhas', primary: '#fde68a', secondary: '#f59e0b', tertiary: '#78350f', collar: 'polo', sponsor: 'wifi-da-padaria' } },
  { name: 'Pôr do sol na laje', kit: { pattern: 'degrade', primary: '#f97316', secondary: '#7c3aed', tertiary: '#ffffff', collar: 'v', sponsor: 'academia-shape-de-pudim' } },
];

const SWATCHES = ['#0b3d2e', '#d9ff4a', '#ffffff', '#0a0a0a', '#dc2626', '#1d4ed8', '#facc15', '#16a34a', '#f97316', '#7c3aed', '#ec4899', '#0ea5e9', '#78350f', '#9ca3af'];
export { SWATCHES };

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
export function randomKit(): Kit {
  const [a, b, c] = [...SWATCHES].sort(() => Math.random() - 0.5);
  return { pattern: pick(PATTERNS).id, primary: a!, secondary: b!, tertiary: c!, collar: pick(COLLARS).id, sponsor: pick(SPONSORS.slice(1)).id };
}
