import { PlayerMatchStat } from '../models/index.js';

export type ScoutMap = Record<string, { qty: number; points: number }>;

/** Scouts que pontuaram (soma de quantidade e pontos por regra) de cada jogador num período. */
export async function scoutsByPlayer(start: Date, end: Date, playerIds: unknown[]) {
  if (!playerIds.length) return new Map<string, ScoutMap>();
  const rows = await PlayerMatchStat.aggregate([
    { $match: { player: { $in: playerIds }, kickoff: { $gte: start, $lte: end } } },
    { $unwind: '$breakdown' },
    { $group: { _id: { p: '$player', r: '$breakdown.rule' }, qty: { $sum: '$breakdown.qty' }, points: { $sum: '$breakdown.points' } } },
  ]);
  const out = new Map<string, ScoutMap>();
  for (const r of rows) {
    const k = String(r._id.p);
    if (!out.has(k)) out.set(k, {});
    out.get(k)![r._id.r] = { qty: Math.round(r.qty * 10) / 10, points: Math.round(r.points * 10) / 10 };
  }
  return out;
}
