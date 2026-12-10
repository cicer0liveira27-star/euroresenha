import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokenStore } from './api';

export interface User { id: string; name: string; email: string; role: 'user' | 'admin' }
interface Ctx { user: User | null; ready: boolean; login: (email: string, password: string) => Promise<void>; register: (name: string, email: string, password: string) => Promise<void>; logout: () => void; refresh: () => Promise<void> }

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setUser(null); setReady(true); return; }
    try { const me = await api('/auth/me'); setUser({ ...me, id: me.id ?? me._id }); } catch { setUser(null); }
    setReady(true);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const login = async (email: string, password: string) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    tokenStore.set(r.token); setUser(r.user);
  };
  const register = async (name: string, email: string, password: string) => {
    const r = await api('/auth/register', { method: 'POST', body: { name, email, password } });
    tokenStore.set(r.token); setUser(r.user);
  };
  const logout = () => { tokenStore.set(null); setUser(null); };
  return <AuthCtx.Provider value={{ user, ready, login, register, logout, refresh }}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);
