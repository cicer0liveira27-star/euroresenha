import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { FantasyLeague, FantasyTeam, LineupSnapshot, Rodada } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah, parse } from '../middleware/errors.js';
import { GameError } from '../services/fantasy.js';

const r = Router();
r.use(requireAuth);

const code = () => crypto.randomBytes(4).toString('hex').toUpperCase();
async function teamOf(userId: string) {
  const t = await FantasyTeam.findOne({ owner: userId });
  if (!t) throw new GameError('Crie seu time antes de entrar em ligas.', 404);
  return t;
}

/** Classificação: total, por rodada e posição. */
export async function standings(teamIds: unknown[], rodadaNumber?: number) {
  const teams = await FantasyTeam.find({ _id: { $in: teamIds } }).populate('owner', 'name').select('name crest totalPoints owner').lean();
  const snaps = await LineupSnapshot.find({ team: { $in: teamIds } }).select('team rodadaNumber points').lean();
  const byTeam = new Map<string, { rodada: number; points: number }[]>();
  snaps.forEach((s) => {
    const k = String(s.team);
    byTeam.set(k, [...(byTeam.get(k) ?? []), { rodada: s.rodadaNumber ?? 0, points: s.points ?? 0 }]);
  });
  const rows = teams.map((t) => {
    const hist = (byTeam.get(String(t._id)) ?? []).sort((a, b) => a.rodada - b.rodada);
    const rodadaPoints = rodadaNumber ? hist.find((h) => h.rodada === rodadaNumber)?.points ?? 0 : null;
    return { teamId: t._id, name: t.name, crest: t.crest, manager: (t.owner as any)?.name, total: t.totalPoints ?? 0, rodadaPoints, history: hist };
  });
  rows.sort((a, b) => (rodadaNumber ? (b.rodadaPoints ?? 0) - (a.rodadaPoints ?? 0) : b.total - a.total) || a.name.localeCompare(b.name));
  return rows.map((row, i) => ({ position: i + 1, ...row }));
}

r.get('/', ah(async (req, res) => {
  const team = await FantasyTeam.findOne({ owner: req.user!.id });
  const mine = team ? await FantasyLeague.find({ members: team._id }).lean() : [];
  const publicLeagues = await FantasyLeague.find({ type: 'publica', ...(team ? { members: { $ne: team._id } } : {}) }).sort({ createdAt: -1 }).limit(50).lean();
  const strip = (l: any) => ({ ...l, inviteCode: String(l.owner) === req.user!.id || l.type === 'publica' ? l.inviteCode : undefined, membersCount: l.members.length, members: undefined });
  res.json({ mine: mine.map((l) => ({ ...l, membersCount: l.members.length, members: undefined })), public: publicLeagues.map(strip) });
}));

r.post('/', ah(async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(3).max(50), type: z.enum(['publica', 'privada']), description: z.string().trim().max(200).optional() }), req.body);
  const team = await teamOf(req.user!.id);
  const league = await FantasyLeague.create({ ...body, owner: req.user!.id, inviteCode: code(), members: [team._id] });
  res.status(201).json(league);
}));

r.post('/join', ah(async (req, res) => {
  const body = parse(z.object({ code: z.string().trim().min(4).max(16) }), req.body);
  const team = await teamOf(req.user!.id);
  const league = await FantasyLeague.findOneAndUpdate({ inviteCode: body.code.toUpperCase() }, { $addToSet: { members: team._id } }, { new: true });
  if (!league) throw new GameError('Código de convite inválido.', 404);
  res.json(league);
}));

r.post('/:id/join', ah(async (req, res) => {
  const team = await teamOf(req.user!.id);
  const league = await FantasyLeague.findOneAndUpdate({ _id: req.params.id, type: 'publica' }, { $addToSet: { members: team._id } }, { new: true });
  if (!league) throw new GameError('Liga pública não encontrada.', 404);
  res.json(league);
}));

r.post('/:id/leave', ah(async (req, res) => {
  const team = await teamOf(req.user!.id);
  await FantasyLeague.updateOne({ _id: req.params.id }, { $pull: { members: team._id } });
  res.json({ ok: true });
}));

r.get('/:id', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new GameError('id inválido');
  const league = await FantasyLeague.findById(req.params.id).lean();
  if (!league) throw new GameError('Liga não encontrada.', 404);
  const team = await FantasyTeam.findOne({ owner: req.user!.id });
  const isMember = team && league.members.some((m) => String(m) === String(team._id));
  if (league.type === 'privada' && !isMember) throw new GameError('Liga privada: entre com o código de convite.', 403);
  const rodada = req.query.rodada ? Number(req.query.rodada) : undefined;
  const rodadas = await Rodada.find({ status: { $ne: 'aberta' } }).select('number').sort({ number: 1 }).lean();
  res.json({
    league: { ...league, inviteCode: isMember ? league.inviteCode : undefined },
    isMember,
    rodadas: rodadas.map((x) => x.number),
    standings: await standings(league.members, rodada),
  });
}));

export default r;
