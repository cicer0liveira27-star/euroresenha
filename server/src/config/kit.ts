// Opções válidas da camisa do time fantasy. Os rótulos e o desenho ficam no web (web/src/lib/kit.ts);
// aqui só os ids, para validar o que chega na API. Mantenha as duas listas em sincronia.
export const KIT_PATTERNS = ['lisa', 'listras', 'horizontais', 'faixa', 'metade', 'peito', 'v', 'xadrez', 'risca', 'degrade', 'bolinhas'] as const;
export const KIT_COLLARS = ['redonda', 'v', 'polo'] as const;
export const KIT_SPONSORS = [
  'nenhum', 'birigui-buster', 'agua-em-po', 'funeraria-deus-te-chama', 'jegue-express', 'consorcio-nunca-contemplado',
  'wifi-da-padaria', 'otica-do-bandeirinha', 'pastelaria-do-ze', 'academia-shape-de-pudim', 'chinelo-voador',
  'seguros-vai-que-da', 'cursinho-agora-vai',
] as const;

export const DEFAULT_KIT = { pattern: 'listras', primary: '#0b3d2e', secondary: '#d9ff4a', tertiary: '#ffffff', collar: 'redonda', sponsor: 'agua-em-po' };
