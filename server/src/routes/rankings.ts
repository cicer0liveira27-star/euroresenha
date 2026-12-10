import { Router } from 'express';
import { FantasyLeague, FantasyTeam } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah } from '../middleware/errors.js';
import { standings } from './leagues.js';

const r = Router();
r.use(requireAuth);

r.get('/geral', ah(async (req, res) => {
  const rodada = req.query.rodada ? Number(req.query.rodada) : undefined;
  const ids = (await FantasyTeam.find().select('_id').lean()).map((t) => t._id);
  res.json(await standings(ids, rodada));
}));

r.get('/amigos', ah(async (req, res) => {
  const team = await FantasyTeam.findOne({ owner: req.user!.id });
  if (!team) return res.json([]);
  const leagues = await FantasyLeague.find({ members: team._id }).select('members').lean();
  const ids = [...new Set(leagues.flatMap((l) => l.members.map(String)).concat(String(team._id)))];
  const rodada = req.query.rodada ? Number(req.query.rodada) : undefined;
  res.json(await standings(ids, rodada));
}));

export default r;
