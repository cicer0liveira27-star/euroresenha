import cron from 'node-cron';
import { env } from '../config/env.js';
import { processRodadas } from '../services/rodadas.js';
import { runDailyBudget, syncCalendar, currentSync } from '../services/sync.js';

/**
 * Agenda (horário UTC):
 *  - a cada 3 h: calendário/resultados (football-data, barato: 5 req por execução)
 *  - 06:10 UTC diariamente: rotina completa dentro do orçamento diário da Highlightly
 *  - a cada 10 min: fecha mercado / pontua rodadas
 */
export function startScheduler() {
  if (!env.AUTO_SYNC) {
    console.log('[cron] AUTO_SYNC=false — sincronização só pelo painel admin');
    return;
  }
  const safe = (name: string, fn: () => Promise<unknown>) => async () => {
    if (await currentSync()) return;
    try {
      await fn();
    } catch (e) {
      console.error(`[cron:${name}]`, e instanceof Error ? e.message : e);
    }
  };
  if (env.FOOTBALL_DATA_API_KEY) cron.schedule('20 */3 * * *', safe('calendario', () => syncCalendar('automatico')), { timezone: 'UTC' });
  cron.schedule('10 6 * * *', safe('rotina', () => runDailyBudget('automatico')), { timezone: 'UTC' });
  cron.schedule('*/10 * * * *', safe('rodadas', processRodadas), { timezone: 'UTC' });
  console.log('[cron] sincronização automática ativa');
}
