import type { Request, Response } from 'express';
import { createApp } from './app.js';
import { connectDb } from './db/connect.js';
import { getGameConfig } from './services/gameConfig.js';
import { processRodadas } from './services/rodadas.js';
import { runMigrations } from './services/migrations.js';
import { background } from './utils/background.js';
import { pendingDefenderPositions, syncWikidataPositions } from './services/sync.js';
import { expireInjuries } from './services/players.js';

const app = createApp();
let ready: Promise<void> | null = null;
let lastTick = 0;

/**
 * Handler da Vercel. Conexão reaproveitada entre chamadas. Como o cron grátis roda 1×/dia,
 * o fechamento/pontuação das rodadas também é disparado (no máximo a cada 5 min) pelas próprias visitas.
 */
export default async function handler(req: Request, res: Response) {
  try {
    ready ??= connectDb().then(() => getGameConfig()).then(() => runMigrations());
    await ready;
  } catch (e) {
    ready = null;
    return res.status(503).json({ error: `Banco de dados indisponível: ${(e as Error).message}` });
  }
  if (Date.now() - lastTick > 5 * 60 * 1000) {
    lastTick = Date.now();
    background(processRodadas());
    background(expireInjuries()); // lesões com retorno previsto já passado
    // enquanto houver defensores com posição genérica, corrige um lote pelo Wikidata em segundo plano
    background(
      pendingDefenderPositions()
        .then((n) => (n > 0 ? syncWikidataPositions('automatico', 80, 55_000) : null))
        .catch(() => null),
    );
  }
  return app(req, res);
}
