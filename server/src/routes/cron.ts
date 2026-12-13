import { Router } from 'express';
import { ah } from '../middleware/errors.js';
import { processRodadas } from '../services/rodadas.js';
import { refreshLiveRodada, runDailyBudget } from '../services/sync.js';

/** Chamado pelo Vercel Cron (Authorization: Bearer CRON_SECRET). */
const r = Router();
r.get('/daily', ah(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'não autorizado' });
  const results = await runDailyBudget('automatico');
  await processRodadas();
  res.json({ ok: true, results: results.length });
}));
// Pulso do ao vivo (GitHub Actions a cada 5 min): roda a atualização da rodada e espera terminar.
// Sem senha de propósito — a rotina respeita o próprio intervalo e a cota, então chamadas a mais não gastam nada.
r.get('/live', ah(async (_req, res) => {
  await processRodadas().catch(() => null);
  const out = await refreshLiveRodada().catch((e) => ({ error: String(e?.message ?? e) }));
  res.json({ ok: true, out });
}));
export default r;
