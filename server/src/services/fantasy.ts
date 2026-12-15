import { Types } from 'mongoose';
import { FantasyTeam, Player, Transaction, type Position } from '../models/index.js';
import type { GameConfigData } from './gameConfig.js';
import { isActiveLeague, leagueByKey } from '../config/leagues.js';

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

type Team = InstanceType<typeof FantasyTeam>;

export async function loadSquad(team: Team) {
  return Player.find({ _id: { $in: team.squad } }).populate('club').lean();
}

/** Regras de elenco: tamanho máximo, limite por posição e por clube, só jogadores ativos das ligas em jogo. */
export async function canBuy(team: Team, playerId: string, cfg: GameConfigData) {
  const player = await Player.findById(playerId);
  if (!player) throw new GameError('Jogador não encontrado.', 404);
  if (!player.active) throw new GameError('Jogador não está mais nas ligas do EuroResenha.');
  if (!isActiveLeague(player.leagueKey)) throw new GameError(`A ${leagueByKey(player.leagueKey ?? '')?.name ?? 'liga'} saiu do EuroResenha: jogadores dela não podem ser contratados.`);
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

const round1 = (n: number) => Math.round(n * 10) / 10;
const CONCURRENT = 'Seu elenco mudou durante a operação. Tente de novo.';

/**
 * Compra atômica: a gravação só acontece se o elenco e o saldo ainda forem exatamente os que
 * foram validados (controle otimista). Duas compras simultâneas não conseguem burlar saldo,
 * tamanho do elenco nem limites por posição/clube.
 */
export async function buy(team: Team, playerId: string, cfg: GameConfigData) {
  if (!Types.ObjectId.isValid(playerId)) throw new GameError('Jogador não encontrado.', 404);
  const player = await canBuy(team, playerId, cfg);
  const price = player.price ?? 0;
  const updated = await FantasyTeam.findOneAndUpdate(
    { _id: team._id, squad: team.squad, budget: team.budget },
    { $push: { squad: player._id }, $set: { budget: round1((team.budget ?? 0) - price) } },
    { new: true },
  );
  if (!updated) throw new GameError(CONCURRENT, 409);
  await Transaction.create({ team: team._id, player: player._id, type: 'compra', price });
  return updated;
}

/**
 * Vende o elenco inteiro de uma vez (e dispensa o técnico): o saldo recebe o preço atual de cada um.
 * Atômico como a venda de um jogador: se o elenco ou o saldo mudarem no meio, nada é gravado.
 * Os reservas não são comprados, então continuam no banco.
 */
export async function sellAll(team: Team) {
  const { Coach } = await import('../models/index.js');
  const players = await Player.find({ _id: { $in: team.squad } }).select('price').lean();
  const coachId = (team as any).coach;
  const coach = coachId ? await Coach.findById(coachId).select('price').lean() : null;
  if (!players.length && !coach) throw new GameError('Não há jogadores nem técnico para vender.');
  const playersTotal = players.reduce((a, p) => a + (p.price ?? 0), 0);
  const total = round1(playersTotal + (coach?.price ?? 0));
  const updated = await FantasyTeam.findOneAndUpdate(
    { _id: team._id, squad: team.squad, budget: team.budget, coach: coachId ?? null },
    {
      $set: { squad: [], starters: [], budget: round1((team.budget ?? 0) + total), lineupValid: false },
      $unset: { captain: 1, coach: 1 },
    },
    { new: true },
  );
  if (!updated) throw new GameError(CONCURRENT, 409);
  if (players.length) await Transaction.insertMany(players.map((p) => ({ team: team._id, player: p._id, type: 'venda', price: p.price ?? 0 })));
  return { team: updated, sold: players.length, coach: !!coach, total };
}

export async function sell(team: Team, playerId: string) {
  if (!team.squad.some((id) => String(id) === playerId)) throw new GameError('Jogador não está no seu elenco.');
  const player = await Player.findById(playerId);
  const price = player?.price ?? 0;
  const pid = new Types.ObjectId(playerId);
  const isCaptain = String(team.captain) === playerId;
  // sai também do banco de reservas
  const unset: Record<string, 1> = {};
  if (isCaptain) unset.captain = 1;
  for (const k of ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']) if (String((team as any).bench?.[k] ?? '') === playerId) unset[`bench.${k}`] = 1;
  const updated = await FantasyTeam.findOneAndUpdate(
    { _id: team._id, squad: team.squad, budget: team.budget },
    {
      $pull: { squad: pid, starters: pid },
      $set: { budget: round1((team.budget ?? 0) + price) },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    },
    { new: true },
  );
  if (!updated) throw new GameError(CONCURRENT, 409);
  await Transaction.create({ team: team._id, player: playerId, type: 'venda', price });
  return updated;
}

/**
 * Valida formação, 11 titulares do próprio elenco, posições e capitão entre os titulares.
 * `structuralOnly` confere só o que depende do usuário (11 titulares distintos do elenco + capitão):
 * usado no fechamento da rodada para uma escalação que já foi salva como válida, para que mudanças
 * vindas da fonte (posição reclassificada, jogador transferido) não zerem o time sem aviso.
 */
export async function validateLineup(
  team: { squad: unknown[]; starters: unknown[]; captain?: unknown; formation?: string | null },
  cfg: GameConfigData,
  opts: { structuralOnly?: boolean } = {},
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  const formation = opts.structuralOnly ? undefined : cfg.formations[team.formation ?? ''];
  if (!formation && !opts.structuralOnly) errors.push(`Formação inválida: ${team.formation}.`);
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

/**
 * Reservas (como no Cartola): 1 por posição, NÃO custam saldo e podem ser qualquer jogador ativo
 * — do elenco ou do mercado — fora dos titulares, na posição certa e com preço igual ou menor que o
 * do titular mais caro da posição. Entradas que não cumprem isso são descartadas (o banco é opcional).
 */
export async function sanitizeBench(squad: unknown[], starters: unknown[], bench: Partial<Record<Position, string | null | undefined>> | undefined) {
  const out: Partial<Record<Position, Types.ObjectId>> = {};
  if (!bench) return out;
  const starterIds = new Set(starters.map(String));
  const ids = Object.values(bench).filter((v): v is string => !!v && Types.ObjectId.isValid(v));
  const players = await Player.find({ _id: { $in: [...ids, ...[...starterIds].filter((i) => Types.ObjectId.isValid(i))] } }).select('position price active leagueKey').lean();
  // reserva só de liga em jogo (um reserva da Bundesliga/Ligue 1 nunca entraria pontuando)
  const activeIds = new Set(players.filter((p) => p.active !== false && isActiveLeague(p.leagueKey)).map((p) => String(p._id)));
  const posOf = new Map(players.map((p) => [String(p._id), p.position]));
  const priceOf = new Map(players.map((p) => [String(p._id), p.price ?? 0]));
  // reserva custa no máximo o titular mais caro da mesma posição
  const maxStarter = (pos: Position) => Math.max(0, ...[...starterIds].filter((i) => posOf.get(i) === pos).map((i) => priceOf.get(i) ?? 0));
  const used = new Set<string>();
  for (const [k, v] of Object.entries(bench) as [Position, string | null | undefined][]) {
    if (!v || used.has(v) || !activeIds.has(v) || starterIds.has(v) || posOf.get(v) !== k) continue;
    if ((priceOf.get(v) ?? 0) > maxStarter(k)) continue;
    out[k] = new Types.ObjectId(v);
    used.add(v);
  }
  return out;
}

/**
 * Saldo de cada time refeito a partir do livro de transações:
 * orçamento inicial atual − compras + vendas − preço do técnico contratado.
 * Usado quando o admin muda o orçamento inicial (e para corrigir saldos antigos).
 */
export async function recomputeBudgets() {
  const cfg = await (await import('./gameConfig.js')).getGameConfig();
  const { Coach } = await import('../models/index.js');
  const ledger = await Transaction.aggregate([
    { $group: { _id: '$team', bought: { $sum: { $cond: [{ $eq: ['$type', 'compra'] }, '$price', 0] } }, sold: { $sum: { $cond: [{ $eq: ['$type', 'venda'] }, '$price', 0] } } } },
  ]);
  const byTeam = new Map(ledger.map((l) => [String(l._id), l]));
  const teams = await FantasyTeam.find().select('budget coach');
  let changed = 0;
  for (const t of teams) {
    const l = byTeam.get(String(t._id));
    const coach = (t as any).coach ? await Coach.findById((t as any).coach).select('price').lean() : null;
    const budget = round1((cfg.initialBudget ?? 0) - (l?.bought ?? 0) + (l?.sold ?? 0) - (coach?.price ?? 0));
    if (budget !== t.budget) {
      t.budget = budget;
      await t.save();
      changed++;
    }
  }
  return { times: teams.length, ajustados: changed, orcamentoInicial: cfg.initialBudget };
}
