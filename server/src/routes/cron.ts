import { Router } from 'express';
import { ah } from '../middleware/errors.js';
import { processRodadas } from '../services/rodadas.js';
import { runDailyBudget } from '../services/sync.js';

/** Chamado pelo Vercel Cron (Authorization: Bearer CRON_SECRET). */
const r = Router();
r.get('/daily', ah(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'não autorizado' });
  const results = await runDailyBudget('automatico');
  await processRodadas();
  res.json({ ok: true, results: results.length });
}));
export default r;
