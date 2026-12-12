import { Router } from 'express';
import { FantasyTeam, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah } from '../middleware/errors.js';
import { GameError } from '../services/fantasy.js';
import { rodadaView, visibleRodada } from '../services/teamView.js';
import { Rodada } from '../models/index.js';

/** Ver o time dos outros: só a escalação de rodada fechada (em andamento ou encerrada). */
const r = Router();
r.use(requireAuth);

r.get('/', ah(async (_req, res) => {
  const teams = await FantasyTeam.find().select('name crest kit totalPoints owner').sort({ totalPoints: -1, name: 1 }).lean();
  const owners = new Map((await User.find({ _id: { $in: teams.map((t) => t.owner) } }).select('name').lean()).map((u) => [String(u._id), u.name]));
  res.json({ items: teams.map((t) => ({ _id: t._id, name: t.name, crest: t.crest, kit: t.kit, totalPoints: t.totalPoints ?? 0, owner: owners.get(String(t.owner)) ?? null })) });
}));

r.get('/:id', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new GameError('Time inválido.');
  const team = await FantasyTeam.findById(req.params.id).select('name crest kit totalPoints owner').lean();
  if (!team) throw new GameError('Time não encontrado.', 404);
  const owner = await User.findById(team.owner).select('name').lean();
  const n = req.query.rodada ? Number(req.query.rodada) : null;
  const rodada = n ? await Rodada.findOne({ number: n, status: { $in: ['fechada', 'pontuada'] } }) : await visibleRodada();
  const view = rodada ? await rodadaView(team._id, rodada) : { rodada: null, lineup: null };
  res.json({ team: { _id: team._id, name: team.name, crest: team.crest, kit: team.kit, totalPoints: team.totalPoints ?? 0, owner: owner?.name ?? null }, ...view });
}));

export default r;
