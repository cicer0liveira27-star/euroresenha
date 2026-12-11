export type Pos = 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA';
export const POSITIONS: Pos[] = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'];
export type Bench = Partial<Record<Pos, string | null | undefined>>;

/**
 * Reservas (1 por posição, como no Cartola): o reserva entra no lugar do titular da MESMA posição
 * que não entrou em campo na rodada. Só substitui quando os jogos do clube do titular já estão
 * encerrados com estatística (`settled`), para não trocar alguém cujo jogo ainda não foi lido.
 * O reserva não herda a braçadeira de capitão.
 */
export function applySubstitutions(
  starters: string[],
  bench: Bench,
  posOf: (id: string) => Pos | undefined,
  played: (id: string) => boolean,
  settled: (id: string) => boolean,
): { player: string; subFor?: string }[] {
  const used = new Set<string>();
  return starters.map((id) => {
    if (played(id) || !settled(id)) return { player: id };
    const pos = posOf(id);
    const r = pos ? bench[pos] : undefined;
    if (r && !used.has(r) && !starters.includes(r) && played(r)) {
      used.add(r);
      return { player: r, subFor: id };
    }
    return { player: id };
  });
}
