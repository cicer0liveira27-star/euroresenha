import { useEffect, useState } from 'react';
import { Search, UserMinus, X } from 'lucide-react';
import { useApi } from '../lib/hooks';
import { cr, pts } from '../lib/format';

const LEAGUES: [string, string][] = [['', 'Todas as ligas'], ['PL', 'Premier League'], ['PD', 'La Liga'], ['SA', 'Serie A'], ['BL1', 'Bundesliga'], ['FL1', 'Ligue 1']];

/** Escolha do técnico: mercado de técnicos ativos, com troca e dispensa. */
export function CoachPicker({ current, budget, marketOpen, onClose, onHire, onRelease }: {
  current: any | null;
  budget: number;
  marketOpen: boolean;
  onClose: () => void;
  onHire: (c: any) => Promise<void>;
  onRelease: () => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [league, setLeague] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTerm(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const { data, loading } = useApi('/coaches', { q: term || undefined, league: league || undefined });
  const items: any[] = (data?.items ?? []).filter((c: any) => c._id !== current?._id);
  const refund = current?.price ?? 0;
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Escolher técnico" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-pitch-900 sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-flood">TEC</div>
            <h2 className="h-display text-2xl">{current ? 'Trocar técnico' : 'Escolher técnico'}</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-mute">Saldo <b className="text-flood">{cr(budget)}</b></span>
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full p-2 hover:bg-white/8"><X className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="overflow-y-auto">
          <p className="border-b border-white/8 px-4 py-2 text-xs text-mute">Pontua (soma dos pontos dos atletas do clube na rodada ÷ 11) + 1 por vitória. Não perde pontos por cartão.</p>
          {current && (
            <div className="flex items-center gap-3 border-b border-white/8 p-3">
              {current.club?.crest && <img src={current.club.crest} alt="" className="h-8 w-8 object-contain" />}
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{current.name}</div><div className="text-[11px] text-mute">{current.club?.name} · méd. {pts(current.seasonStats?.avgPoints ?? 0)}</div></div>
              <button className="btn-ghost px-3 py-1.5 text-xs" disabled={!marketOpen || busy} onClick={() => run(onRelease)}><UserMinus className="h-4 w-4" />Dispensar</button>
            </div>
          )}
          <div className="flex items-center gap-2 p-3">
            <div className="relative flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
              <input className="input pl-9" placeholder="Buscar técnico…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input w-auto" value={league} onChange={(e) => setLeague(e.target.value)} aria-label="Liga">
              {LEAGUES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {loading && !data ? <p className="p-4 text-sm text-mute">Carregando…</p> : !items.length ? <p className="p-4 text-sm text-mute">Nenhum técnico encontrado. Os técnicos chegam com a sincronização "Calendário e clubes".</p> : (
            <ul className="divide-y divide-white/6">
              {items.map((c) => {
                const cant = (c.price ?? 0) > budget + refund;
                return (
                  <li key={c._id} className="flex items-center gap-3 px-3 py-2.5">
                    {c.club?.crest ? <img src={c.club.crest} alt="" className="h-9 w-9 shrink-0 object-contain" /> : <span className="h-9 w-9" />}
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{c.name}</div><div className="truncate text-[11px] text-mute">{c.club?.name}</div></div>
                    <div className="text-right text-xs"><div className="font-bold text-flood">{cr(c.price)}</div><div className="text-mute">méd. {pts(c.seasonStats?.avgPoints ?? 0)}</div></div>
                    <button className="btn-primary px-3 py-1.5 text-xs" disabled={!marketOpen || busy || cant} title={cant ? 'Saldo insuficiente' : undefined} onClick={() => run(() => onHire(c))}>{current ? 'Trocar' : 'Contratar'}</button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
