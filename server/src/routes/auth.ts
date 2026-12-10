import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { adminEmails, env } from '../config/env.js';
import { User } from '../models/index.js';
import { ah, parse } from '../middleware/errors.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const r = Router();
const registerSchema = z.object({ name: z.string().trim().min(2).max(60), email: z.string().trim().email(), password: z.string().min(8).max(100) });
const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

r.post('/register', ah(async (req, res) => {
  const body = parse(registerSchema, req.body);
  const email = body.email.toLowerCase();
  if (await User.exists({ email })) return res.status(409).json({ error: 'E-mail já cadastrado.' });
  const isFirst = (await User.estimatedDocumentCount()) === 0;
  // sem ADMIN_EMAILS, o 1º cadastro vira admin só fora de produção (em produção, qualquer um poderia chegar primeiro)
  const firstIsAdmin = isFirst && adminEmails.length === 0 && env.NODE_ENV !== 'production';
  const role = adminEmails.includes(email) || firstIsAdmin ? 'admin' : 'user';
  const user = await User.create({ name: body.name, email, passwordHash: await bcrypt.hash(body.password, 12), role });
  const u = { id: String(user._id), name: user.name, role: user.role as 'user' | 'admin' };
  res.status(201).json({ token: signToken(u), user: { ...u, email } });
}));

r.post('/login', ah(async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  // ADMIN_EMAILS pode promover um usuário existente
  if (adminEmails.includes(user.email) && user.role !== 'admin') {
    user.role = 'admin';
    await user.save();
  }
  const u = { id: String(user._id), name: user.name, role: user.role as 'user' | 'admin' };
  res.json({ token: signToken(u), user: { ...u, email: user.email } });
}));

r.get('/me', requireAuth, ah(async (req, res) => {
  const user = await User.findById(req.user!.id).lean();
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json({ id: user._id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt });
}));

r.patch('/me', requireAuth, ah(async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(2).max(60).optional(), password: z.string().min(8).max(100).optional(), currentPassword: z.string().optional() }), req.body);
  const user = await User.findById(req.user!.id).select('+passwordHash');
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  if (body.name) user.name = body.name;
  if (body.password) {
    if (!body.currentPassword || !(await bcrypt.compare(body.currentPassword, user.passwordHash))) return res.status(400).json({ error: 'Senha atual incorreta.' });
    user.passwordHash = await bcrypt.hash(body.password, 12);
  }
  await user.save();
  res.json({ ok: true });
}));

export default r;
