import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(here, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const bool = z
  .string()
  .optional()
  .transform((v) => v === undefined || v === '' ? true : v.toLowerCase() === 'true');

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().optional().default(''),
  JWT_SECRET: z.string().optional().default(''),
  ADMIN_EMAILS: z.string().optional().default(''),
  FOOTBALL_DATA_API_KEY: z.string().optional().default(''),
  FOOTBALL_DATA_PER_MINUTE: z.coerce.number().default(10),
  HIGHLIGHTLY_API_KEY: z.string().optional().default(''),
  HIGHLIGHTLY_BASE_URL: z.string().default('https://sports.highlightly.net/football'),
  HIGHLIGHTLY_DAILY_LIMIT: z.coerce.number().default(100),
  CALENDAR_PROVIDER: z.enum(['football-data', 'highlightly']).default('football-data'),
  STATS_PROVIDER: z.enum(['highlightly']).default('highlightly'),
  SEASON_YEAR: z.coerce.number().default(2026),
  AUTO_SYNC: bool,
});

export const env = schema.parse(process.env);

if (!env.JWT_SECRET) {
  if (env.NODE_ENV === 'production') throw new Error('JWT_SECRET é obrigatório em produção. Rode `npm run setup`.');
  env.JWT_SECRET = 'dev-only-secret-troque-rodando-npm-run-setup';
}

export const adminEmails = env.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
export const SEASON_LABEL = `${env.SEASON_YEAR}/${env.SEASON_YEAR + 1}`;
