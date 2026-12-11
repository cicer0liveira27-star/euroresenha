import { api } from './api';

export const POSITIONS = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'] as const;
export type Bench = Record<string, string | null | undefined>;

export const benchFromTeam = (team: any): Bench =>
  Object.fromEntries(POSITIONS.map((k) => [k, team?.bench?.[k] ? String(team.bench[k]) : null]));

/**
 * Depois de contratar no Mercado: coloca o jogador na primeira vaga livre da posição —
 * titular se a formação ainda pede, senão o banco. Devolve onde ele entrou.
 */
export async function autoPlace(team: any, squad: any[], formations: Record<string, Record<string, number>>, player: { _id: string; position?: string; price?: number }) {
  const pos = player.position;
  if (!pos) return 'elenco' as const;
  const formation = team.formation ?? '4-3-3';
  const need = formations[formation]?.[pos] ?? 0;
  const starters: string[] = (team.starters ?? []).map(String);
  const posOf = new Map(squad.map((p) => [String(p._id), p.position]));
  const priceOf = new Map(squad.map((p) => [String(p._id), p.price ?? 0]));
  const maxStarter = Math.max(0, ...starters.filter((id) => posOf.get(id) === pos).map((id) => priceOf.get(id) ?? 0));
  const bench = benchFromTeam(team);
  let where: 'titular' | 'banco' | 'elenco' = 'elenco';
  if (starters.filter((id) => posOf.get(id) === pos).length < need) {
    starters.push(player._id);
    where = 'titular';
  } else if (!bench[pos] && (player.price ?? 0) <= maxStarter) {
    bench[pos] = player._id;
    where = 'banco';
  }
  if (where !== 'elenco') {
    await api('/team/lineup', { method: 'PUT', body: { formation, starters, captain: team.captain ? String(team.captain) : null, bench, luxury: team.luxury ?? null } });
  }
  return where;
}
