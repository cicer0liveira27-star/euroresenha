import { Types } from 'mongoose';
import { Coach, LineupSnapshot, Player, Rodada } from '../models/index.js';
import { coachPointsFor } from './coaches.js';
import { pointsByPlayer } from './rodadas.js';
import { scoutsByPlayer } from './scouts.js';

/**
 * Rodada que pode ser mostrada para qualquer um: a que está em andamento (mercado fechado) ou,
 * com o mercado aberto, a última já encerrada. A escalação do mercado aberto nunca aparece.
 */
export async function visibleRodada() {
  const running = await Rodada.findOne({ status: 'fechada' }).sort({ number: 1 });
  if (running) return running;
  return Rodada.findOne({ status: 'pontuada' }).sort({ number: -1 });
}

/** Escalação congelada de um time numa rodada, com a pontuação de cada jogador (parcial ao vivo ou final). */
export async function rodadaView(teamId: Types.ObjectId | string, rodada: InstanceType<typeof Rodada>) {
  const snap = await LineupSnapshot.findOne({ team: teamId, rodada: rodada._id }).lean();
  if (!snap) return { rodada: { number: rodada.number, status: rodada.status }, lineup: null };
  const s = snap as any;
  const benchIds = Object.values(s.bench ?? {}).filter(Boolean) as Types.ObjectId[];
  const ids = [...snap.starters, ...benchIds];
  const pts = await pointsByPlayer(rodada.start, rodada.end, ids);
  const sc = await scoutsByPlayer(rodada.start, rodada.end, ids);
  const players = await Player.find({ _id: { $in: ids } }).select('name position photo price club status').populate('club', 'name shortName crest').lean();
  const byId = new Map(players.map((p) => [String(p._id), p]));
  // substituições já resolvidas pela apuração (reserva/reserva de luxo); se ainda não houver, os titulares
  const resolved: { player: string; points: number; captain?: boolean; subFor?: string; luxury?: boolean }[] = s.players?.length
    ? s.players.map((e: any) => ({ player: String(e.player), points: e.points ?? 0, captain: e.captain, subFor: e.subFor ? String(e.subFor) : undefined, luxury: e.luxury }))
    : snap.starters.map((id) => ({ player: String(id), points: pts.get(String(id))?.points ?? 0, captain: String(id) === String(snap.captain) }));
  const lineup = resolved.map((e) => ({
    ...e,
    info: byId.get(e.player) ?? null,
    scouts: sc.get(e.player) ?? {},
    played: (pts.get(e.player)?.played ?? 0) > 0,
    out: e.subFor ? byId.get(e.subFor)?.name : undefined,
  }));
  const bench = Object.fromEntries(Object.entries(s.bench ?? {}).map(([k, v]) => [k, v ? { player: String(v), info: byId.get(String(v)) ?? null, points: pts.get(String(v))?.points ?? 0, played: (pts.get(String(v))?.played ?? 0) > 0 } : null]));
  let coach = null;
  if (s.coach) {
    const c = await Coach.findById(s.coach).select('name club price').populate('club', 'name shortName crest').lean();
    if (c) coach = { ...c, points: rodada.status === 'pontuada' && s.coachPoints != null ? s.coachPoints : (c.club ? (await coachPointsFor(String((c.club as any)._id ?? c.club), rodada.start, rodada.end)).points : 0) };
  }
  return {
    rodada: { number: rodada.number, status: rodada.status, start: rodada.start, end: rodada.end },
    lineup: { formation: snap.formation, captain: snap.captain ? String(snap.captain) : null, luxury: s.luxury ?? null, players: lineup, bench, coach, points: snap.points ?? 0 },
  };
}
