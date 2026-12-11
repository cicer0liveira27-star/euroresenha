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
  luxury?: { pos: Pos; pointsOf: (id: string) => number; captain?: string | null } | null,
): { player: string; subFor?: string; luxury?: boolean }[] {
  const used = new Set<string>();
  const out: { player: string; subFor?: string; luxury?: boolean }[] = starters.map((id) => {
    if (played(id) || !settled(id)) return { player: id };
    const pos = posOf(id);
    const r = pos ? bench[pos] : undefined;
    if (r && !used.has(r) && !starters.includes(r) && played(r)) {
      used.add(r);
      return { player: r, subFor: id };
    }
    return { player: id };
  });
  /*
   * Reserva de luxo (1 posição escolhida): se o reserva dessa posição não precisou entrar e jogou,
   * ele substitui o titular da mesma posição com a PIOR pontuação, desde que pontue mais do que ele.
   * O capitão não é trocado (a braçadeira não passa para o reserva).
   */
  if (luxury) {
    const r = bench[luxury.pos];
    if (r && !used.has(r) && !starters.includes(r) && played(r)) {
      let worst = -1;
      out.forEach((e, i) => {
        if (e.subFor || posOf(e.player) !== luxury.pos || e.player === luxury.captain) return;
        if (!settled(e.player)) return; // jogo do titular ainda não lido: não dá para comparar
        if (worst === -1 || luxury.pointsOf(e.player) < luxury.pointsOf(out[worst].player)) worst = i;
      });
      if (worst !== -1 && luxury.pointsOf(r) > luxury.pointsOf(out[worst].player)) {
        out[worst] = { player: r, subFor: out[worst].player, luxury: true };
      }
    }
  }
  return out;
}
