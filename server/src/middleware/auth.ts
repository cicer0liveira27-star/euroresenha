import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';

export interface AuthUser { id: string; role: 'user' | 'admin'; name: string }
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: AuthUser }
  }
}

export const signToken = (u: AuthUser) => jwt.sign(u, env.JWT_SECRET, { expiresIn: '30d' });

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Faça login para continuar.' });
  try {
    req.user = jwt.verify(h.slice(7), env.JWT_SECRET) as AuthUser;
    next();
  } catch {
    res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  }
}

/** O papel vem do banco, não do token: quem perde o acesso de admin perde na hora. */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, async () => {
    try {
      const u = await User.findById(req.user!.id).select('role').lean();
      if (u?.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito a administradores.' });
      req.user!.role = 'admin';
      next();
    } catch (e) {
      next(e);
    }
  });
}
