import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ACTIVE_LEAGUE_NAME, LEAGUE_FLAG } from '../lib/format';

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'cadastro'>('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  if (user) return <Navigate to="/" replace />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      mode === 'login' ? await login(form.email, form.password) : await register(form.name, form.email, form.password);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  const switchTo = (m: 'login' | 'cadastro') => { setMode(m); setError(null); };
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="pitch-lines relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/15" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-pitch-950 via-pitch-950/40 to-transparent" />
        <div className="relative text-xs font-bold tracking-[0.3em] text-flood">TEMPORADA 2026/2027</div>
        <div className="relative">
          <img src="/logo.webp" alt="EuroResenha" width={320} height={320} className="h-80 w-80" />
          <p className="mt-6 max-w-md text-chalk/80">Fantasy da Premier League, La Liga e Serie A com jogadores reais e pontuação pelos eventos de cada partida.</p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {Object.entries(ACTIVE_LEAGUE_NAME).map(([k, v]) => (
              <li key={k} className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-pitch-950/60 px-3 py-1 text-xs font-semibold backdrop-blur">
                <span aria-hidden>{LEAGUE_FLAG[k]}</span>{v}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm">
          <img src="/logo.webp" alt="EuroResenha" width={176} height={176} className="mx-auto mb-4 h-44 w-44 lg:hidden" />
          <h1 className="h-display text-3xl">{mode === 'login' ? 'Bem-vindo de volta' : 'Crie sua conta'}</h1>
          <p className="mt-1 text-sm text-mute">{mode === 'login' ? 'Entre para escalar seu time da rodada.' : 'Monte seu elenco e dispute com os amigos.'}</p>
          <div role="tablist" aria-label="Modo" className="mt-5 grid grid-cols-2 rounded-xl border border-white/10 bg-pitch-900/70 p-1">
            {(['login', 'cadastro'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchTo(m)}
                className={`rounded-lg py-1.5 text-sm font-semibold transition-colors ${mode === m ? 'bg-flood text-pitch-950' : 'text-mute hover:text-chalk'}`}>
                {m === 'login' ? 'Entrar' : 'Criar conta'}
              </button>
            ))}
          </div>
          <div className="mt-5 space-y-4">
            {mode === 'cadastro' && (
              <div><label className="label" htmlFor="n">Nome</label><input id="n" className="input" required minLength={2} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            )}
            <div><label className="label" htmlFor="e">E-mail</label><input id="e" type="email" className="input" placeholder="voce@email.com" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div>
              <label className="label" htmlFor="p">Senha</label>
              <div className="relative">
                <input id="p" type={show ? 'text' : 'password'} className="input pr-10" required minLength={mode === 'cadastro' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-mute hover:text-chalk">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === 'cadastro' && <p className="mt-1 text-[11px] text-mute">Mínimo de 8 caracteres.</p>}
            </div>
          </div>
          {error && <p role="alert" className="mt-4 rounded-lg border border-coral/30 bg-coral/10 px-3 py-2 text-sm text-coral">{error}</p>}
          <button className="btn-primary mt-6 w-full py-2.5" disabled={busy}>{busy ? 'Aguarde…' : <>{mode === 'login' ? 'Entrar' : 'Criar conta'}<ArrowRight className="h-4 w-4" /></>}</button>
        </form>
      </div>
    </div>
  );
}
