import { Types } from 'mongoose';
import { Player, PlayerMatchStat } from '../models/index.js';
import { initialPrice } from '../scoring/engine.js';
import { getGameConfig } from './gameConfig.js';

/** Recalcula as estatísticas da temporada do jogador a partir das partidas reais registradas. */
export async function recomputePlayerSeason(playerId: string | Types.ObjectId) {
  const id = new Types.ObjectId(String(playerId));
  const [agg] = await PlayerMatchStat.aggregate([
    { $match: { player: id, minutes: { $gt: 0 } } },
    {
      $group: {
        _id: null,
        games: { $sum: 1 },
        minutes: { $sum: '$minutes' },
        goals: { $sum: '$goals' },
        assists: { $sum: '$assists' },
        yellow: { $sum: '$yellow' },
        red: { $sum: '$red' },
        points: { $sum: '$points' },
      },
    },
  ]);
  const s = agg ?? { games: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, points: 0 };
  const avg = s.games ? Math.round((s.points / s.games) * 10) / 10 : 0;
  await Player.updateOne(
    { _id: id },
    { $set: { seasonStats: { games: s.games, minutes: s.minutes, goals: s.goals, assists: s.assists, yellow: s.yellow, red: s.red, points: Math.round(s.points * 10) / 10, avgPoints: avg } } },
  );
}

/** Jogadores novos recebem preço inicial (base da posição + média). Depois o preço só muda por rodada. */
export async function ensureInitialPrices() {
  const cfg = await getGameConfig();
  const fresh = await Player.find({ $or: [{ priceSetAt: null }, { priceSetAt: { $exists: false } }] }).limit(5000);
  for (const p of fresh) {
    if (!p.position) continue;
    p.price = initialPrice(p.position as any, p.seasonStats?.avgPoints ?? 0, cfg.pricing);
    p.set('priceSetAt', new Date());
    await p.save();
  }
}

/** Reaplica as regras de pontuação a TODAS as estatísticas salvas (após o admin mudar as regras). */
export async function rescoreAll() {
  const { scoreLine } = await import('../scoring/engine.js');
  const cfg = await getGameConfig();
  const cursor = PlayerMatchStat.find().cursor();
  let n = 0;
  const players = new Set<string>();
  for await (const s of cursor) {
    const { points, breakdown } = scoreLine(
      {
        position: (s.position ?? 'MEI') as any,
        minutes: s.minutes ?? 0,
        goals: s.goals ?? 0,
        assists: s.assists ?? 0,
        shotsTotal: s.shotsTotal,
        shotsOnTarget: s.shotsOnTarget,
        tackles: s.tackles,
        interceptions: s.interceptions,
        saves: s.saves,
        goalsConceded: s.goalsConceded,
        yellow: s.yellow ?? 0,
        red: s.red ?? 0,
        secondYellow: s.secondYellow ?? 0,
        penaltiesMissed: s.penaltiesMissed,
        penaltiesSaved: s.penaltiesSaved,
        ownGoals: s.ownGoals ?? 0,
        cleanSheet: s.cleanSheet ?? false,
      },
      cfg.scoring,
    );
    s.points = points;
    s.set('breakdown', breakdown);
    await s.save();
    players.add(String(s.player));
    n++;
  }
  for (const id of players) await recomputePlayerSeason(id);
  return n;
}
