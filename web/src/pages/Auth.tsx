import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'cadastro'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/" replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      mode === 'login' ? await login(form.email, form.password) : await register(form.name, form.email, form.password);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="pitch-lines relative hidden flex-col justify-end p-12 lg:flex">
        <div className="h-display text-7xl leading-[0.85]">Euro<br /><span className="text-flood">Resenha</span></div>
        <p className="mt-6 max-w-md text-chalk/80">Fantasy das cinco grandes ligas europeias — Premier League, La Liga, Serie A, Bundesliga e Ligue 1 — com jogadores reais e pontuação pelos eventos de cada partida.</p>
        <div className="mt-6 text-xs font-bold tracking-[0.3em] text-flood">TEMPORADA 2026/2027</div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="card w-full max-w-sm p-6">
          <div className="h-display mb-1 text-3xl lg:hidden">Euro<span className="text-flood">Resenha</span></div>
          <h1 className="h-display text-2xl">{mode === 'login' ? 'Entrar' : 'Criar conta'}</h1>
          <div className="mt-5 space-y-3">
            {mode === 'cadastro' && (
              <div><label className="label" htmlFor="n">Nome</label><input id="n" className="input" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            )}
            <div><label className="label" htmlFor="e">E-mail</label><input id="e" type="email" className="input" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="label" htmlFor="p">Senha</label><input id="p" type="password" className="input" required minLength={mode === 'cadastro' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              {mode === 'cadastro' && <p className="mt-1 text-[11px] text-mute">Mínimo de 8 caracteres.</p>}</div>
          </div>
          {error && <p className="mt-3 text-sm text-coral">{error}</p>}
          <button className="btn-primary mt-5 w-full" disabled={busy}>{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
          <button type="button" className="mt-3 w-full text-sm text-mute hover:text-chalk" onClick={() => { setMode(mode === 'login' ? 'cadastro' : 'login'); setError(null); }}>
            {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
}
