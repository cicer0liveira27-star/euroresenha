import { Types } from 'mongoose';
import { FantasyTeam, Player, Transaction, type Position } from '../models/index.js';
import type { GameConfigData } from './gameConfig.js';

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

type Team = InstanceType<typeof FantasyTeam>;

export async function loadSquad(team: Team) {
  return Player.find({ _id: { $in: team.squad } }).populate('club').lean();
}

/** Regras de elenco: tamanho máximo, limite por posição e por clube, só jogadores ativos das 5 ligas. */
export async function canBuy(team: Team, playerId: string, cfg: GameConfigData) {
  const player = await Player.findById(playerId);
  if (!player) throw new GameError('Jogador não encontrado.', 404);
  if (!player.active) throw new GameError('Jogador não está mais nas 5 ligas.');
  if (!player.position) throw new GameError('Posição do jogador ainda não informada pela fonte.');
  if (team.squad.some((id) => String(id) === String(player._id))) throw new GameError('Jogador já está no seu elenco.');
  if (team.squad.length >= cfg.squad.maxPlayers) throw new GameError(`Elenco completo (${cfg.squad.maxPlayers} jogadores). Venda alguém antes.`);
  const squad = await Player.find({ _id: { $in: team.squad } }).select('position club').lean();
  const samePos = squad.filter((p) => p.position === player.position).length;
  const lim = cfg.squad.limits[player.position as Position];
  if (samePos >= lim) throw new GameError(`Limite de ${lim} jogador(es) na posição ${player.position}.`);
  const sameClub = squad.filter((p) => String(p.club) === String(player.club)).length;
  if (sameClub >= cfg.squad.maxPerClub) throw new GameError(`Máximo de ${cfg.squad.maxPerClub} jogadores do mesmo clube.`);
  if ((team.budget ?? 0) < (player.price ?? 0)) throw new GameError(`Créditos insuficientes: faltam ${((player.price ?? 0) - (team.budget ?? 0)).toFixed(1)} CR.`);
  return player;
}

export async function buy(team: Team, playerId: string, cfg: GameConfigData) {
  const player = await canBuy(team, playerId, cfg);
  team.squad.push(player._id);
  team.budget = Math.round(((team.budget ?? 0) - (player.price ?? 0)) * 10) / 10;
  await team.save();
  await Transaction.create({ team: team._id, player: player._id, type: 'compra', price: player.price });
  return team;
}

export async function sell(team: Team, playerId: string) {
  const idx = team.squad.findIndex((id) => String(id) === playerId);
  if (idx < 0) throw new GameError('Jogador não está no seu elenco.');
  const player = await Player.findById(playerId);
  const price = player?.price ?? 0;
  team.squad.splice(idx, 1);
  team.starters = team.starters.filter((id) => String(id) !== playerId) as any;
  if (String(team.captain) === playerId) team.captain = undefined as any;
  team.budget = Math.round(((team.budget ?? 0) + price) * 10) / 10;
  await team.save();
  await Transaction.create({ team: team._id, player: playerId, type: 'venda', price });
  return team;
}

/** Valida formação, 11 titulares do próprio elenco, posições e capitão entre os titulares. */
export async function validateLineup(
  team: { squad: unknown[]; starters: unknown[]; captain?: unknown; formation?: string | null },
  cfg: GameConfigData,
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  const formation = cfg.formations[team.formation ?? ''];
  if (!formation) errors.push(`Formação inválida: ${team.formation}.`);
  const starters = (team.starters ?? []).map(String);
  if (new Set(starters).size !== starters.length) errors.push('Jogador repetido na escalação.');
  if (starters.length !== 11) errors.push(`A escalação precisa de 11 titulares (tem ${starters.length}).`);
  const squadIds = new Set((team.squad ?? []).map(String));
  const outside = starters.filter((s) => !squadIds.has(s));
  if (outside.length) errors.push('Há titular que não está no seu elenco.');
  if (!team.captain) errors.push('Escolha um capitão.');
  else if (!starters.includes(String(team.captain))) errors.push('O capitão precisa estar entre os titulares.');
  if (formation && starters.length) {
    const players = await Player.find({ _id: { $in: starters.map((s) => new Types.ObjectId(s)) } }).select('position active').lean();
    const count: Record<string, number> = { GOL: 0, ZAG: 0, LAT: 0, MEI: 0, ATA: 0 };
    players.forEach((p) => p.position && count[p.position]++);
    for (const pos of Object.keys(formation)) {
      if (count[pos] !== formation[pos as Position]) errors.push(`${team.formation} pede ${formation[pos as Position]} ${pos}, você escalou ${count[pos]}.`);
    }
    if (players.some((p) => !p.active)) errors.push('Há titular que saiu das 5 ligas.');
  }
  return { ok: errors.length === 0, errors };
}
