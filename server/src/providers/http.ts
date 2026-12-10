import { ApiUsage } from '../models/index.js';

export class ProviderError extends Error {
  constructor(public provider: string, public status: number, message: string, public body?: string) {
    super(`[${provider}] HTTP ${status}: ${message}`);
  }
}
export class QuotaExceededError extends Error {
  constructor(public provider: string, public limit: number) {
    super(`[${provider}] limite diário de ${limit} requisições atingido — a sincronização continua amanhã (00:00 UTC).`);
  }
}
export class MissingKeyError extends Error {
  constructor(public provider: string, envVar: string) {
    super(`[${provider}] chave ausente: preencha ${envVar} no .env (rode \`npm run setup\`).`);
  }
}

const utcDay = () => new Date().toISOString().slice(0, 10);

export async function usageToday(provider: string) {
  const u = await ApiUsage.findOne({ provider, day: utcDay() }).lean();
  return u?.count ?? 0;
}

/** Reserva 1 requisição do orçamento diário; lança QuotaExceededError se acabou. */
export async function consumeDaily(provider: string, limit: number) {
  const day = utcDay();
  const doc = await ApiUsage.findOneAndUpdate(
    { provider, day, count: { $lt: limit } },
    { $inc: { count: 1 } },
    { new: true },
  ).catch(() => null);
  if (doc) return doc.count;
  const exists = await ApiUsage.findOne({ provider, day });
  if (!exists) {
    try {
      await ApiUsage.create({ provider, day, count: 1 });
      return 1;
    } catch {
      return consumeDaily(provider, limit);
    }
  }
  throw new QuotaExceededError(provider, limit);
}

/** Espaçamento mínimo entre chamadas (ex.: 10/min → 6,1 s) para respeitar o limite por minuto. */
export function createThrottle(perMinute: number) {
  const gap = Math.ceil(60000 / Math.max(1, perMinute)) + 100;
  let last = 0;
  let chain: Promise<void> = Promise.resolve();
  return () => {
    chain = chain.then(async () => {
      const wait = last + gap - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
    });
    return chain;
  };
}

export type Fetcher = typeof fetch;

export async function getJson<T>(provider: string, url: string, headers: Record<string, string>, fetcher: Fetcher = fetch): Promise<T> {
  const res = await fetcher(url, { headers: { Accept: 'application/json', ...headers } });
  const text = await res.text();
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = JSON.parse(text);
      msg = j.message || j.error || msg;
    } catch {
      /* corpo não-JSON */
    }
    throw new ProviderError(provider, res.status, msg, text.slice(0, 500));
  }
  return JSON.parse(text) as T;
}
