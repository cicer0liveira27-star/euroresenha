import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';

const NAV = [
  { to: '/', label: 'Início', icon: '◉', end: true },
  { to: '/mercado', label: 'Mercado', icon: '⇄' },
  { to: '/meu-time', label: 'Meu time', icon: '▦' },
  { to: '/calendario', label: 'Calendário', icon: '◷' },
  { to: '/rodadas', label: 'Rodadas', icon: '№' },
  { to: '/ligas', label: 'Ligas', icon: '⚑' },
  { to: '/rankings', label: 'Rankings', icon: '▲' },
  { to: '/perfil', label: 'Perfil', icon: '☺' },
];

export function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const { data: meta } = useApi('/meta');
  const items = user?.role === 'admin' ? [...NAV, { to: '/admin', label: 'Admin', icon: '⚙' }] : NAV;
  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px]">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/6 p-5 md:flex">
        <div className="mb-8">
          <div className="h-display text-3xl leading-none">Euro<span className="text-flood">Resenha</span></div>
          <div className="mt-1 text-xs font-semibold tracking-widest text-mute">FANTASY · {meta?.season ?? '2026/2027'}</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${isActive ? 'bg-flood text-pitch-950' : 'text-chalk/80 hover:bg-white/5'}`}>
              <span className="w-5 text-center">{n.icon}</span>{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 rounded-xl border border-white/8 p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-mute">Mercado</span>
            <span className={`chip ${meta?.marketOpen ? 'bg-flood/15 text-flood' : 'bg-coral/15 text-coral'}`}>{meta?.marketOpen ? 'Aberto' : 'Fechado'}</span>
          </div>
          <div className="mt-2 truncate font-semibold">{user?.name}</div>
          <button className="mt-1 text-mute underline-offset-2 hover:text-chalk hover:underline" onClick={() => { logout(); nav('/entrar'); }}>Sair</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-white/6 px-4 py-3 md:hidden">
          <div className="h-display text-2xl">Euro<span className="text-flood">Resenha</span></div>
          <span className={`chip ${meta?.marketOpen ? 'bg-flood/15 text-flood' : 'bg-coral/15 text-coral'}`}>Mercado {meta?.marketOpen ? 'aberto' : 'fechado'}</span>
        </header>
        <main className="flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10"><Outlet /></main>
        <footer className="px-4 pb-24 text-[11px] text-mute md:px-8 md:pb-6">
          {(meta?.attribution ?? []).join(' · ')} · Horários no fuso de Brasília.
        </footer>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-white/8 bg-pitch-950/95 backdrop-blur md:hidden">
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex min-w-[68px] flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${isActive ? 'text-flood' : 'text-mute'}`}>
            <span className="text-base">{n.icon}</span>{n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
