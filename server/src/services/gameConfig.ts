import { GameConfig } from '../models/index.js';
import { DEFAULT_GAME_CONFIG, DEFAULT_SCORING, type ScoringRule } from '../scoring/defaults.js';

export type GameConfigData = typeof DEFAULT_GAME_CONFIG & { scoring: ScoringRule[] };

export async function getGameConfig(): Promise<GameConfigData> {
  let doc = await GameConfig.findOne({ singleton: 'main' }).lean();
  if (!doc) {
    await GameConfig.create({ singleton: 'main', ...DEFAULT_GAME_CONFIG, scoring: DEFAULT_SCORING });
    doc = await GameConfig.findOne({ singleton: 'main' }).lean();
  }
  // garante regras novas adicionadas em versões futuras
  const scoring = [...((doc!.scoring as ScoringRule[]) ?? [])];
  for (const r of DEFAULT_SCORING) if (!scoring.find((s) => s.key === r.key)) scoring.push(r);
  return { ...DEFAULT_GAME_CONFIG, ...(doc as any), scoring };
}

export async function updateGameConfig(patch: Partial<GameConfigData>) {
  await getGameConfig();
  await GameConfig.updateOne({ singleton: 'main' }, { $set: patch });
  return getGameConfig();
}
