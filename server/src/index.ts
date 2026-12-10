import { env } from './config/env.js';
import { connectDb } from './db/connect.js';
import { createApp } from './app.js';
import { startScheduler } from './jobs/scheduler.js';
import { getGameConfig } from './services/gameConfig.js';
import { runMigrations } from './services/migrations.js';

async function main() {
  await connectDb();
  await getGameConfig();
  await runMigrations();
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`\n⚽ EuroResenha API em http://localhost:${env.PORT}`);
    if (!env.FOOTBALL_DATA_API_KEY) console.warn('⚠️  FOOTBALL_DATA_API_KEY vazio — rode `npm run setup`.');
    if (!env.HIGHLIGHTLY_API_KEY) console.warn('⚠️  HIGHLIGHTLY_API_KEY vazio — rode `npm run setup`.');
  });
  startScheduler();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
