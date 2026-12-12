import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { ROOT_DIR } from './config/env.js';
import { errorHandler } from './middleware/errors.js';
import admin from './routes/admin.js';
import auth from './routes/auth.js';
import data from './routes/data.js';
import leagues from './routes/leagues.js';
import rankings from './routes/rankings.js';
import team from './routes/team.js';
import teams from './routes/teams.js';
import push from './routes/push.js';
import cron from './routes/cron.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
    }),
  );
  app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/] }));
  app.use(express.json({ limit: '200kb' }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 }));
  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300 }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', auth);
  app.use('/api', data);
  app.use('/api/team', team);
  app.use('/api/teams', teams);
  app.use('/api/push', push);
  app.use('/api/leagues', leagues);
  app.use('/api/rankings', rankings);
  app.use('/api/admin', admin);
  app.use('/api/cron', cron);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  // produção: serve o frontend compilado
  const dist = path.join(ROOT_DIR, 'web', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
