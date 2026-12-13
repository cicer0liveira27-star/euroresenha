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
        shotsOffTarget: s.shotsOffTarget,
        foulsCommitted: s.foulsCommitted,
        foulsSuffered: s.foulsSuffered,
        offsides: s.offsides,
        tackles: s.tackles,
        interceptions: s.interceptions,
        saves: s.saves,
        goalsConceded: s.goalsConceded,
        yellow: s.yellow ?? 0,
        red: s.red ?? 0,
        secondYellow: s.secondYellow ?? 0,
        penaltiesMissed: s.penaltiesMissed,
        penaltiesSaved: s.penaltiesSaved,
        penaltiesWon: (s as any).penaltiesWon,
        shotsPost: (s as any).shotsPost,
        penaltiesCommitted: (s as any).penaltiesCommitted,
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

/**
 * Lesão vencida: o status "lesionado" guarda o retorno previsto (dd.mm.aaaa) na nota. Se a data
 * já passou, volta a "ativo" sem gastar requisição. Lesão sem data fica até o próximo perfil.
 */
export async function expireInjuries(now = new Date()) {
  let cleared = 0;
  // status do admin com data de fim vencida: volta a ativo e destrava
  const manual = await Player.find({ statusLocked: true, statusUntil: { $lt: now } }).select('status statusNote statusLocked statusUntil');
  for (const p of manual) {
    p.status = 'ativo';
    p.statusNote = undefined;
    p.statusLocked = false;
    p.statusUntil = undefined;
    await p.save();
    cleared++;
  }
  const injured = await Player.find({ status: 'lesionado', statusLocked: { $ne: true }, statusNote: /retorno previsto/ }).select('status statusNote');
  for (const p of injured) {
    const m = p.statusNote?.match(/retorno previsto (\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
    if (!m) continue;
    const until = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) + 24 * 3600 * 1000;
    if (until > now.getTime()) continue;
    p.status = 'ativo';
    p.statusNote = undefined;
    await p.save();
    cleared++;
  }
  return { cleared };
}

/**
 * Depois que o admin muda a tabela de preços: quem ainda está no preço inicial (nunca variou numa
 * rodada) ganha o preço inicial novo; quem já variou só é ajustado aos novos limites mínimo/máximo.
 */
export async function repriceAfterConfigChange() {
  const cfg = await getGameConfig();
  let initial = 0;
  let clamped = 0;
  const cursor = Player.find({ position: { $exists: true } }).select('position price priceChangedAt seasonStats').cursor();
  for await (const p of cursor) {
    const before = p.price ?? 0;
    if (!p.get('priceChangedAt')) {
      p.price = initialPrice(p.position as any, p.seasonStats?.avgPoints ?? 0, cfg.pricing);
      if (p.price !== before) initial++;
    } else {
      p.price = Math.min(cfg.pricing.max, Math.max(cfg.pricing.min, before));
      if (p.price !== before) clamped++;
    }
    if (p.price !== before) await p.save();
  }
  return { initial, clamped };
}
