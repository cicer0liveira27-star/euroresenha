/**
 * Uma posição por jogador, com ordem de confiança fixa, para ela não "mudar sozinha":
 *   admin (travada) > wikidata (a mesma base do Wikipédia, que o Google mostra) > perfil da Highlightly
 *   > elenco da football-data > súmula do jogo.
 * Uma fonte só troca a posição se for igual ou mais confiável que a atual. A súmula (onde o jogador
 * atuou naquele jogo) só preenche quem ainda não tem posição.
 */
export type PositionSource = 'sumula' | 'elenco' | 'perfil' | 'wikidata' | 'admin';
const RANK: Record<PositionSource, number> = { sumula: 1, elenco: 2, perfil: 3, wikidata: 4, admin: 5 };

type P = { position?: string | null; positionSource?: string | null; positionDetail?: string | null; positionLocked?: boolean | null };

export function currentRank(p: P) {
  if (p.positionLocked) return RANK.admin;
  if (p.positionSource && p.positionSource in RANK) return RANK[p.positionSource as PositionSource];
  // registros antigos, de antes de guardar a fonte
  if (p.positionDetail?.includes('(Wikidata)')) return RANK.wikidata;
  if (p.positionDetail) return RANK.perfil;
  return 0;
}

/** Aplica a posição se a fonte puder; devolve true se mudou algo. */
export function applyPosition(p: P & { set?: (k: string, v: unknown) => void }, position: string | undefined | null, source: PositionSource, detail?: string) {
  if (!position) return false;
  // Desde 11/12 o admin cuida das posições: nenhuma fonte automática troca a posição de quem já
  // tem uma; elas só preenchem jogador novo, ainda sem posição.
  if (source !== 'admin' && p.position) return false;
  const changed = p.position !== position;
  p.position = position;
  p.positionSource = source;
  if (detail) p.positionDetail = detail;
  return changed;
}
