import { Router } from 'express';
import { z } from 'zod';
import { SEASON_LABEL, env } from '../config/env.js';
import { ACTIVE_LEAGUES, ACTIVE_LEAGUE_KEYS, countingMatches, LEAGUE_KEYS } from '../config/leagues.js';
import { Club, Coach, Match, Player, PlayerMatchStat, Rodada, SyncLog } from '../models/index.js';
import { ah, parse } from '../middleware/errors.js';
import { currentRodada, isMarketOpen, nextOpenRodada, scheduledMarketOpening, withOpponents } from '../services/rodadas.js';
import { getGameConfig } from '../services/gameConfig.js';
import { stripAccents } from '../utils/names.js';
import { scoutsByPlayer } from '../services/scouts.js';

const r = Router();

r.get('/meta', ah(async (_req, res) => {
  const [lastCal, lastStats, rodada, next, open, counts, opening] = await Promise.all([
    SyncLog.findOne({ operation: 'calendario', status: { $in: ['ok', 'parcial'] } }).sort({ createdAt: -1 }).lean(),
    SyncLog.findOne({ operation: 'estatisticas', status: { $in: ['ok', 'parcial'] } }).sort({ createdAt: -1 }).lean(),
    currentRodada(),
    nextOpenRodada(),
    isMarketOpen(),
    Promise.all([Player.countDocuments({ active: true, leagueKey: { $in: ACTIVE_LEAGUE_KEYS } }), Club.countDocuments({ active: true, leagueKey: { $in: ACTIVE_LEAGUE_KEYS } }), Match.countDocuments({ leagueKey: { $in: ACTIVE_LEAGUE_KEYS } })]),
    scheduledMarketOpening(),
  ]);
  const cfg = await getGameConfig();
  res.json({
    name: 'EuroResenha',
    season: SEASON_LABEL,
    leagues: ACTIVE_LEAGUES.map(({ key, name, country }) => ({ key, name, country })),
    marketOpen: open,
    marketOpensAt: opening?.at ?? null,
    currentRodada: rodada,
    nextRodada: next,
    lastCalendarSync: lastCal?.finishedAt ?? null,
    lastStatsSync: lastStats?.finishedAt ?? null,
    counts: { players: counts[0], clubs: counts[1], matches: counts[2] },
    rules: { initialBudget: cfg.initialBudget, squad: cfg.squad, formations: cfg.formations, captainMultiplier: cfg.captainMultiplier },
    attribution: ['Football data provided by the Football-Data.org API', 'Dados de jogadores e estatísticas: GOAL API e Highlightly'],
    providers: { calendar: env.CALENDAR_PROVIDER, stats: env.STATS_PROVIDER },
  });
}));

r.get('/clubs', ah(async (req, res) => {
  const league = typeof req.query.league === 'string' && ACTIVE_LEAGUE_KEYS.includes(req.query.league as any) ? req.query.league : undefined;
  const clubs = await Club.find({ active: true, leagueKey: league ?? { $in: ACTIVE_LEAGUE_KEYS } }).sort({ name: 1 }).lean();
  res.json(clubs);
}));

const playersQuery = z.object({
  q: z.string().trim().max(60).optional(),
  club: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  league: z.enum(ACTIVE_LEAGUE_KEYS as [string, ...string[]]).optional(),
  position: z.enum(['GOL', 'ZAG', 'LAT', 'MEI', 'ATA']).optional(),
  nationality: z.string().trim().max(60).optional(),
  status: z.enum(['ativo', 'lesionado', 'suspenso', 'indisponivel', 'nao_informado']).optional(),
  minPrice: z.coerce.number().optional(),
  maxPrice: z.coerce.number().optional(),
  minPoints: z.coerce.number().optional(),
  minAvg: z.coerce.number().optional(),
  sort: z.enum(['price', '-price', 'points', '-points', 'avg', '-avg', 'name']).default('-points'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const SORTS: Record<string, Record<string, 1 | -1>> = {
  price: { price: 1 }, '-price': { price: -1 }, points: { 'seasonStats.points': 1 }, '-points': { 'seasonStats.points': -1 },
  avg: { 'seasonStats.avgPoints': 1 }, '-avg': { 'seasonStats.avgPoints': -1 }, name: { name: 1 },
};
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Técnicos ativos (mercado de técnicos). */
r.get('/coaches', ah(async (req, res) => {
  const q = parse(z.object({ league: z.string().optional(), q: z.string().optional(), sort: z.enum(['-points', '-avg', 'price', '-price', 'name']).default('-points'), maxPrice: z.coerce.number().optional() }), req.query);
  const filter: Record<string, unknown> = { active: true, leagueKey: { $in: ACTIVE_LEAGUE_KEYS } };
  if (q.league && ACTIVE_LEAGUE_KEYS.includes(q.league as any)) filter.leagueKey = q.league;
  if (q.maxPrice != null) filter.price = { $lte: q.maxPrice };
  if (q.q) filter.normName = { $regex: q.q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '') };
  const sortMap: Record<string, Record<string, 1 | -1>> = { '-points': { 'seasonStats.points': -1 }, '-avg': { 'seasonStats.avgPoints': -1 }, price: { price: 1 }, '-price': { price: -1 }, name: { name: 1 } };
  const items = await Coach.find(filter).sort(sortMap[q.sort]).limit(100).populate('club', 'name shortName crest leagueKey').lean();
  res.json({ items });
}));

r.get('/players', ah(async (req, res) => {
  const q = parse(playersQuery, req.query);
  // mercado: só jogadores das ligas em jogo
  const filter: Record<string, unknown> = { active: true, position: { $exists: true }, leagueKey: { $in: ACTIVE_LEAGUE_KEYS } };
  if (q.q) {
    const re = new RegExp(escapeRe(stripAccents(q.q).toLowerCase()), 'i');
    filter.$or = [{ normName: re }, { name: new RegExp(escapeRe(q.q), 'i') }, { fullName: new RegExp(escapeRe(q.q), 'i') }];
  }
  if (q.club) filter.club = q.club;
  if (q.league) filter.leagueKey = q.league;
  if (q.position) filter.position = q.position;
  if (q.nationality) filter.nationality = new RegExp(`^${escapeRe(q.nationality)}`, 'i');
  if (q.status) filter.status = q.status;
  if (q.minPrice != null || q.maxPrice != null) filter.price = { ...(q.minPrice != null ? { $gte: q.minPrice } : {}), ...(q.maxPrice != null ? { $lte: q.maxPrice } : {}) };
  if (q.minPoints != null) filter['seasonStats.points'] = { $gte: q.minPoints };
  if (q.minAvg != null) filter['seasonStats.avgPoints'] = { $gte: q.minAvg };
  const [items, total] = await Promise.all([
    Player.find(filter).sort({ ...SORTS[q.sort], _id: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate('club', 'name shortName crest leagueKey').lean(),
    Player.countDocuments(filter),
  ]);
  res.json({ items: await withOpponents(items), total, page: q.page, pages: Math.ceil(total / q.limit) });
}));

r.get('/players/nationalities', ah(async (_req, res) => {
  const list = await Player.distinct('nationality', { active: true, leagueKey: { $in: ACTIVE_LEAGUE_KEYS }, nationality: { $nin: [null, ''] } });
  res.json(list.sort());
}));

r.get('/players/:id', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const player = await Player.findById(req.params.id).populate('club').lean();
  if (!player) return res.status(404).json({ error: 'Jogador não encontrado.' });
  const history = await PlayerMatchStat.find({ player: player._id })
    .sort({ kickoff: -1 })
    .limit(60)
    .populate({ path: 'match', select: 'kickoff leagueKey matchday score home away', populate: [{ path: 'home', select: 'name shortName crest' }, { path: 'away', select: 'name shortName crest' }] })
    .lean();
  // rodada de cada partida
  const rodadas = await Rodada.find().select('number start end').lean();
  const withRodada = history.map((h) => ({ ...h, rodada: rodadas.find((r) => h.kickoff && h.kickoff >= r.start && h.kickoff <= r.end)?.number ?? null }));
  res.json({ player, history: withRodada });
}));

const matchesQuery = z.object({
  league: z.enum(LEAGUE_KEYS as [string, ...string[]]).optional(),
  status: z.enum(['agendado', 'ao_vivo', 'encerrado', 'adiado', 'cancelado']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  matchday: z.coerce.number().int().optional(),
  rodada: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(400).default(100),
  order: z.enum(['asc', 'desc']).default('asc'),
});

r.get('/matches', ah(async (req, res) => {
  const q = parse(matchesQuery, req.query);
  const filter: Record<string, unknown> = {};
  if (q.league) filter.leagueKey = q.league;
  if (q.status) filter.status = q.status;
  if (q.matchday) filter.matchday = q.matchday;
  let from = q.from;
  let to = q.to;
  if (q.rodada) {
    const rd = await Rodada.findOne({ number: q.rodada }).lean();
    if (rd) {
      from = rd.start;
      to = rd.end;
    }
  }
  if (from || to) filter.kickoff = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  // só jogos que contam: ligas em jogo, ou Bundesliga/Ligue 1 até a rodada 15
  const items = await Match.find(countingMatches(filter)).sort({ kickoff: q.order === 'asc' ? 1 : -1 }).limit(q.limit).populate('home away', 'name shortName crest tla').lean();
  res.json(items);
}));

r.get('/matches/:id', ah(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'id inválido' });
  const match = await Match.findById(req.params.id).populate('home away', 'name shortName crest').lean();
  if (!match) return res.status(404).json({ error: 'Partida não encontrada.' });
  const stats = await PlayerMatchStat.find({ match: match._id }).sort({ points: -1 }).populate('player', 'name photo position').lean();
  res.json({ match, stats });
}));

r.get('/rodadas', ah(async (_req, res) => {
  res.json(await Rodada.find().sort({ number: 1 }).lean());
}));

/** Todos os jogadores que entraram em campo na rodada, da maior para a menor pontuação. */
r.get('/rodadas/:number/jogadores', ah(async (req, res) => {
  const rodada = await Rodada.findOne({ number: Number(req.params.number) }).lean();
  if (!rodada) return res.status(404).json({ error: 'Rodada não encontrada.' });
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 300));
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 40) : '';
  const qre = new RegExp(escapeRe(stripAccents(q).toLowerCase()), 'i');
  const rows = await PlayerMatchStat.aggregate([
    { $match: { kickoff: { $gte: rodada.start, $lte: rodada.end }, minutes: { $gt: 0 } } },
    { $group: { _id: '$player', points: { $sum: '$points' }, minutes: { $sum: '$minutes' }, goals: { $sum: '$goals' }, assists: { $sum: '$assists' }, yellow: { $sum: '$yellow' }, red: { $sum: '$red' } } },
    { $sort: { points: -1, minutes: -1 } },
    { $group: { _id: null, all: { $push: '$$ROOT' } } },
    { $unwind: { path: '$all', includeArrayIndex: 'idx' } },
    { $replaceRoot: { newRoot: { $mergeObjects: ['$all', { rank: { $add: ['$idx', 1] } }] } } },
    ...(q ? [] : [{ $limit: limit }]),
    { $lookup: { from: 'players', localField: '_id', foreignField: '_id', as: 'p' } },
    { $unwind: '$p' },
    { $lookup: { from: 'clubs', localField: 'p.club', foreignField: '_id', as: 'c' } },
    ...(q ? [{ $match: { $or: [{ 'p.normName': qre }, { 'p.name': qre }, { 'c.name': qre }, { 'c.shortName': qre }] } }, { $limit: limit }] : []),
    { $sort: { rank: 1 } },
    { $project: { rank: 1, points: { $round: ['$points', 1] }, minutes: 1, goals: 1, assists: 1, yellow: 1, red: 1, name: '$p.name', position: '$p.position', photo: '$p.photo', club: { $first: { $map: { input: '$c', as: 'x', in: { name: '$$x.name', shortName: '$$x.shortName', crest: '$$x.crest' } } } } } },
  ]);
  const sc = await scoutsByPlayer(rodada.start, rodada.end, rows.map((r) => r._id));
  res.json({ rodada: { number: rodada.number, status: rodada.status }, items: rows.map((r) => ({ ...r, scouts: sc.get(String(r._id)) ?? {} })) });
}));

r.get('/rodadas/:number/destaques', ah(async (req, res) => {
  const rd = await Rodada.findOne({ number: Number(req.params.number) }).lean();
  if (!rd) return res.status(404).json({ error: 'Rodada não encontrada.' });
  const top = await PlayerMatchStat.aggregate([
    { $match: { kickoff: { $gte: rd.start, $lte: rd.end } } },
    { $group: { _id: '$player', points: { $sum: '$points' }, games: { $sum: 1 }, goals: { $sum: '$goals' }, assists: { $sum: '$assists' } } },
    { $sort: { points: -1 } },
    { $limit: 50 },
    { $lookup: { from: 'players', localField: '_id', foreignField: '_id', as: 'player' } },
    { $unwind: '$player' },
    { $lookup: { from: 'clubs', localField: 'player.club', foreignField: '_id', as: 'club' } },
    { $unwind: { path: '$club', preserveNullAndEmptyArrays: true } },
    { $project: { points: 1, games: 1, goals: 1, assists: 1, 'player._id': 1, 'player.name': 1, 'player.photo': 1, 'player.position': 1, 'club.name': 1, 'club.crest': 1 } },
  ]);
  res.json({ rodada: rd, top });
}));

export default r;
