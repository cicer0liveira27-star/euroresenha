import { Router } from 'express';
import { z } from 'zod';
import { PushSubscription } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah, parse } from '../middleware/errors.js';
import { pushPublicKey, sendToUser } from '../services/push.js';

const r = Router();
r.get('/key', (_req, res) => res.json({ publicKey: pushPublicKey() }));
r.use(requireAuth);

const subSchema = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

r.post('/subscribe', ah(async (req, res) => {
  const body = parse(subSchema, req.body);
  await PushSubscription.updateOne({ endpoint: body.endpoint }, { $set: { user: req.user!.id, keys: body.keys, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 200) } }, { upsert: true });
  res.json({ ok: true });
}));

r.post('/unsubscribe', ah(async (req, res) => {
  const body = parse(z.object({ endpoint: z.string().url().max(1000) }), req.body);
  await PushSubscription.deleteOne({ endpoint: body.endpoint, user: req.user!.id });
  res.json({ ok: true });
}));

r.post('/test', ah(async (req, res) => {
  const sent = await sendToUser(req.user!.id, { title: '⚽ EuroResenha', body: 'Notificações ativadas! Você vai receber gols, assistências e cartões do seu time.', url: '/meu-time' });
  res.json({ sent });
}));

export default r;
