/** Scouts no padrão Cartola (mesma ordem da tabela de pontuação). `key` = regra do servidor. */
export const SCOUTS: { key: string; abbr: string; label: string }[] = [
  { key: 'goal', abbr: 'G', label: 'Gol' },
  { key: 'assist', abbr: 'A', label: 'Assistência' },
  { key: 'cleanSheet', abbr: 'SG', label: 'Jogo sem sofrer gols' },
  { key: 'penaltySaved', abbr: 'DP', label: 'Defesa de pênalti' },
  { key: 'shotPost', abbr: 'FT', label: 'Finalização na trave' },
  { key: 'tackle', abbr: 'DS', label: 'Desarme' },
  { key: 'saves', abbr: 'DE', label: 'Defesa' },
  { key: 'shotSaved', abbr: 'FD', label: 'Finalização defendida' },
  { key: 'penaltyWon', abbr: 'PS', label: 'Pênalti sofrido' },
  { key: 'shotOff', abbr: 'FF', label: 'Finalização para fora' },
  { key: 'foulSuffered', abbr: 'FS', label: 'Falta sofrida' },
  { key: 'penaltyMissed', abbr: 'PP', label: 'Pênalti perdido' },
  { key: 'ownGoal', abbr: 'GC', label: 'Gol contra' },
  { key: 'red', abbr: 'CV', label: 'Cartão vermelho' },
  { key: 'yellow', abbr: 'CA', label: 'Cartão amarelo' },
  { key: 'goalsConceded', abbr: 'GS', label: 'Gol sofrido' },
  { key: 'penaltyCommitted', abbr: 'PC', label: 'Pênalti cometido' },
  { key: 'foulCommitted', abbr: 'FC', label: 'Falta cometida' },
  { key: 'offside', abbr: 'I', label: 'Impedimento' },
];
export type ScoutMap = Record<string, { qty: number; points: number }>;

/** Junta os detalhamentos de várias partidas (breakdown) num total por scout. */
export function sumBreakdowns(list: { rule: string; qty: number; points: number }[][]): ScoutMap {
  const out: ScoutMap = {};
  for (const bd of list) for (const b of bd ?? []) {
    const o = (out[b.rule] ??= { qty: 0, points: 0 });
    o.qty = Math.round((o.qty + (b.qty ?? 0)) * 10) / 10;
    o.points = Math.round((o.points + (b.points ?? 0)) * 10) / 10;
  }
  return out;
}
