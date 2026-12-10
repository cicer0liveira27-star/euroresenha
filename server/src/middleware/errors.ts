import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { GameError } from '../services/fantasy.js';

export const ah = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => fn(req, res, next).catch(next);

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.output<S> {
  return schema.parse(data);
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) return res.status(400).json({ error: 'Dados inválidos.', details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
  if (err instanceof GameError) return res.status(err.status).json({ error: err.message });
  const e = err as { code?: number; name?: string };
  if (e?.code === 11000) return res.status(409).json({ error: 'Registro já existe.' });
  if (e?.name === 'CastError') return res.status(400).json({ error: 'Identificador inválido.' });
  console.error(err);
  // detalhes ficam no log do servidor; o cliente não vê mensagens internas
  res.status(500).json({ error: 'Erro interno.' });
}
