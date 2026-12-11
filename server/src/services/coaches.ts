import { Types } from 'mongoose';
import { Club, Coach, Match, Player, PlayerMatchStat } from '../models/index.js';
import type { ProviderCoach } from '../providers/types.js';
import { normalizeName } from '../utils/names.js';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Técnico atual do clube (vem junto com o elenco da football-data). Quem saiu fica inativo. */
export async function upsertCoach(pc: ProviderCoach, clubId: Types.ObjectId, leagueKey: string) {
  let coach = await Coach.findOne({ 'externalIds.footballData': pc.externalId });
  if (!coach) coach = new Coach({ name: pc.name });
  coach.name = pc.name;
  coach.normName = normalizeName(pc.name);
  coach.set('externalIds.footballData', pc.externalId);
  coach.club = clubId;
  coach.leagueKey = leagueKey;
  coach.active = true;
  if (pc.nationality) coach.nationality = pc.nationality;
  if (pc.birthDate && !isNaN(pc.birthDate.getTime())) coach.birthDate = pc.birthDate;
  await coach.save();
  await Coach.updateMany({ club: clubId, _id: { $ne: coach._id }, active: true }, { $set: { active: false } });
  return coach;
}

/**
 * Pontos do técnico num jogo: (soma dos pontos dos atletas do clube no jogo ÷ 11) + 1 se vencer.
 * Cartões não descontam do técnico (o desconto é só do atleta).
 */
export function coachMatchPoints(playerPoints: number[], won: boolean) {
  const sum = playerPoints.reduce((a, b) => a + b, 0);
  return round1(sum / 11 + (won ? 1 : 0));
}

/** Pontos do técnico do clube nos jogos encerrados e já lidos entre `from` e `to`. */
export async function coachPointsFor(clubId: string, from: Date, to: Date) {
  const club = new Types.ObjectId(clubId);
  const matches = await Match.find({ kickoff: { $gte: from, $lte: to }, status: 'encerrado', statsStatus: { $ne: 'pendente' }, $or: [{ home: club }, { away: club }] }).lean();
  let total = 0;
  let games = 0;
  for (const m of matches) {
    const rows = await PlayerMatchStat.find({ match: m._id, club, minutes: { $gt: 0 } }).select('points').lean();
    if (!rows.length) continue;
    const isHome = String(m.home) === clubId;
    const gf = isHome ? m.score?.home : m.score?.away;
    const ga = isHome ? m.score?.away : m.score?.home;
    total += coachMatchPoints(rows.map((r) => r.points ?? 0), gf != null && ga != null && gf > ga);
    games++;
  }
  return { points: round1(total), games };
}

/** Temporada de cada técnico ativo e preço inicial (baseado na força do elenco do clube). */
export async function refreshCoaches(seasonStart = new Date('2026-07-01T00:00:00Z')) {
  const coaches = await Coach.find({ active: true });
  for (const c of coaches) {
    if (!c.club) continue;
    const { points, games } = await coachPointsFor(String(c.club), seasonStart, new Date());
    c.set('seasonStats', { points, games, avgPoints: games ? round1(points / games) : 0 });
    if (!c.priceSetAt) {
      // preço inicial: 60% da média dos 11 jogadores mais caros do clube, entre 3 e 15 CR
      const top = await Player.find({ club: c.club, active: true }).sort({ price: -1 }).limit(11).select('price').lean();
      const avg = top.length ? top.reduce((a, p) => a + (p.price ?? 0), 0) / top.length : 8;
      c.price = Math.min(15, Math.max(3, round1(avg * 0.6)));
      c.priceSetAt = new Date();
    }
    await c.save();
  }
  return { coaches: coaches.length };
}

export const clubName = async (id: unknown) => (await Club.findById(id).select('name').lean())?.name;
