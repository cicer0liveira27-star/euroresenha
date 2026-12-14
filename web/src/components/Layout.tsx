import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Users, ArrowLeftRight, CalendarDays, Download, Share, Flag, House, ListOrdered, LogOut, MoreHorizontal, Settings, Shirt, Trophy, UserRound, X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { useInstall } from '../lib/pwa';
import { Celebration } from './Celebration';

interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }
interface NavGroup { heading?: string; items: NavItem[] }

const GROUPS: NavGroup[] = [
  { items: [
    { to: '/meu-time', label: 'Meu time', icon: Shirt },
    { to: '/mercado', label: 'Mercado', icon: ArrowLeftRight },
    { to: '/times', label: 'Times', icon: Users },
    { to: '/inicio', label: 'Início', icon: House },
  ] },
  { heading: 'Temporada', items: [
    { to: '/calendario', label: 'Calendário', icon: CalendarDays },
    { to: '/rodadas', label: 'Rodadas', icon: ListOrdered },
  ] },
  { heading: 'Competição', items: [
    { to: '/ligas', label: 'Ligas', icon: Flag },
    { to: '/rankings', label: 'Rankings', icon: Trophy },
  ] },
];
const ACCOUNT: NavItem[] = [{ to: '/perfil', label: 'Perfil', icon: UserRound }];
const ADMIN: NavItem = { to: '/admin', label: 'Admin', icon: Settings };
/** Itens fixos da barra inferior no celular; o restante vai para "Mais". */
const MOBILE_MAIN = ['/meu-time', '/mercado', '/times', '/rodadas'];

const initials = (name?: string) => (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');

function MarketPill({ open, long }: { open?: boolean; long?: boolean }) {
  return (
    <span className={`chip gap-1.5 ${open ? 'bg-flood/15 text-flood' : 'bg-coral/15 text-coral'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-flood motion-safe:animate-pulse' : 'bg-coral'}`} />
      {long ? `Mercado ${open ? 'aberto' : 'fechado'}` : open ? 'Aberto' : 'Fechado'}
    </span>
  );
}

function InstallButton({ compact }: { compact?: boolean }) {
  const { canInstall, iosHint, install } = useInstall();
  if (canInstall) return <button onClick={install} className={`btn-ghost w-full ${compact ? 'py-1.5 text-xs' : ''}`}><Download className="h-4 w-4" />Instalar app</button>;
  if (iosHint) return <p className="flex items-center gap-2 rounded-xl border border-white/8 p-2.5 text-xs text-mute"><Share className="h-4 w-4 shrink-0" />Para instalar: toque em Compartilhar e depois em “Adicionar à Tela de Início”.</p>;
  return null;
}

function SideLink({ n }: { n: NavItem }) {
  return (
    <NavLink to={n.to} end={n.end} className={({ isActive }) =>
      `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${isActive ? 'bg-flood/10 text-flood' : 'text-chalk/70 hover:bg-white/5 hover:text-chalk'}`}>
      {({ isActive }) => (
        <>
          <span aria-hidden className={`absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-flood transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`} />
          <n.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
          {n.label}
        </>
      )}
    </NavLink>
  );
}

/**
 * Enquanto alguém está com o app aberto, a cada 2 min ele cutuca a atualização da rodada
 * (o servidor respeita o próprio intervalo e a cota; chamadas a mais não gastam nada).
 */
function useLivePulse() {
  useEffect(() => {
    const ping = () => { if (document.visibilityState === 'visible') fetch('/api/cron/live').catch(() => {}); };
    const t = setInterval(ping, 120000);
    return () => clearInterval(t);
  }, []);
}

export function Layout() {
  useLivePulse();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const { data: meta } = useApi('/meta');
  const [moreOpen, setMoreOpen] = useState(false);
  const account = user?.role === 'admin' ? [...ACCOUNT, ADMIN] : ACCOUNT;
  const all = [...GROUPS.flatMap((g) => g.items), ...account];
  const mobileMain = all.filter((n) => MOBILE_MAIN.includes(n.to));
  const mobileMore = all.filter((n) => !MOBILE_MAIN.includes(n.to));
  const moreActive = mobileMore.some((n) => loc.pathname.startsWith(n.to));
  const signOut = () => { logout(); nav('/entrar'); };

  useEffect(() => setMoreOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <div className="mx-auto flex min-h-screen max-w-[1440px]">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/6 bg-pitch-950/40 px-4 py-5 md:flex">
        <div className="mb-6 px-2">
          <img src="/logo.webp" alt="EuroResenha" width={176} height={176} className="mx-auto h-44 w-44" />
          <div className="mt-1 text-center text-[11px] font-semibold tracking-[0.2em] text-mute">FANTASY · {meta?.season ?? '2026/2027'}</div>
        </div>

        <nav aria-label="Principal" className="flex flex-1 flex-col gap-5 overflow-y-auto">
          {[...GROUPS, { heading: 'Conta', items: account }].map((g, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              {g.heading && <span className="mb-1 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-mute/60">{g.heading}</span>}
              {g.items.map((n) => <SideLink key={n.to} n={n} />)}
            </div>
          ))}
        </nav>

        <div className="mt-4 space-y-3 border-t border-white/6 pt-4">
          <InstallButton compact />
          <div className="flex items-center justify-between px-2 text-xs">
            <span className="text-mute">Mercado</span>
            <MarketPill open={meta?.marketOpen} />
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-white/8 bg-pitch-900/60 p-2.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-flood text-sm font-bold text-pitch-950">{initials(user?.name)}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{user?.name}</div>
              <div className="truncate text-[11px] text-mute">{user?.role === 'admin' ? 'Administrador' : 'Técnico'}</div>
            </div>
            <button aria-label="Sair" title="Sair" onClick={signOut} className="grid h-8 w-8 place-items-center rounded-lg text-mute transition-colors hover:bg-white/6 hover:text-coral">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/6 bg-pitch-950/85 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur md:hidden">
          <div className="flex items-center gap-2"><img src="/logo-sm.webp" alt="" width={40} height={40} className="h-10 w-10" /><span className="h-display text-2xl">Euro<span className="text-flood">Resenha</span></span></div>
          <MarketPill open={meta?.marketOpen} long />
        </header>
        <main className="flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 md:px-10 md:pb-10 md:pt-8"><Outlet /></main>
        <Celebration />
        <footer className="border-t border-white/6 px-4 pb-24 pt-4 text-[11px] text-mute md:px-10 md:pb-6">
          {(meta?.attribution ?? []).join(' · ')} · Horários no fuso de Brasília.
        </footer>
      </div>

      {/* Barra inferior (celular) */}
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/8 bg-pitch-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {mobileMain.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold ${isActive ? 'text-flood' : 'text-mute'}`}>
            {({ isActive }) => (
              <>
                <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${isActive ? 'bg-flood/15' : ''}`}><n.icon className="h-5 w-5" strokeWidth={isActive ? 2.25 : 1.75} /></span>
                {n.label}
              </>
            )}
          </NavLink>
        ))}
        <button aria-expanded={moreOpen} aria-controls="mais-menu" onClick={() => setMoreOpen((v) => !v)} className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold ${moreActive || moreOpen ? 'text-flood' : 'text-mute'}`}>
          <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${moreActive || moreOpen ? 'bg-flood/15' : ''}`}><MoreHorizontal className="h-5 w-5" strokeWidth={1.75} /></span>Mais
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mais opções">
          <button aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={() => setMoreOpen(false)} />
          <div id="mais-menu" className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-white/10 bg-pitch-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-flood text-sm font-bold text-pitch-950">{initials(user?.name)}</div>
                <div className="text-sm font-semibold">{user?.name}</div>
              </div>
              <button aria-label="Fechar" onClick={() => setMoreOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg text-mute hover:bg-white/6"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {mobileMore.map((n) => (
                <NavLink key={n.to} to={n.to} className={({ isActive }) => `flex flex-col items-center gap-1.5 rounded-xl border py-3 text-xs font-semibold ${isActive ? 'border-flood/40 bg-flood/10 text-flood' : 'border-white/8 text-chalk/80'}`}>
                  <n.icon className="h-5 w-5" strokeWidth={1.75} />{n.label}
                </NavLink>
              ))}
            </div>
            <div className="mt-3"><InstallButton /></div>
            <button onClick={signOut} className="btn-danger mt-3 w-full"><LogOut className="h-4 w-4" />Sair</button>
          </div>
        </div>
      )}
    </div>
  );
}
