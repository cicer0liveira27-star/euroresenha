import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crown, Search, UserMinus, X } from 'lucide-react';
import { useApi } from '../lib/hooks';
import { cr, POS_LABEL, pts } from '../lib/format';
import { Img, StatusChip } from './ui';
import type { Slot } from './LineupPitch';
import { NextMatch } from './NextMatch';

type P = any;

function Row({ p, right, onClick }: { p: P; right: React.ReactNode; onClick?: () => void }) {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <button type="button" onClick={onClick} disabled={!onClick} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Img src={p.photo} alt={p.name} className="h-11 w-11 shrink-0 rounded-full object-cover object-top" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{p.name}</div>
          <div className="flex items-center gap-1.5 truncate text-[11px] text-mute">
            {p.club?.crest && <img src={p.club.crest} alt="" className="h-3.5 w-3.5 object-contain" />}
            <span className="truncate">{p.club?.shortName ?? p.club?.name}</span>
            <StatusChip status={p.status} note={p.statusNote} />
          </div>
          <NextMatch matches={p.nextMatches} />
        </div>
      </button>
      <div className="text-right text-xs">
        <div className="font-bold text-flood">{cr(p.price)}</div>
        <div className="text-mute">méd. {pts(p.seasonStats?.avgPoints ?? 0)}</div>
      </div>
      {right}
    </div>
  );
}

/**
 * Folha que abre ao tocar numa vaga do campo: opções do titular atual, reservas do elenco
 * na mesma posição e o mercado dessa posição (contratar já escala).
 */
export function SlotPicker({ slot, bench, owned, budget, captain, marketOpen, maxPrice, onClose, onPlace, onRemove, onCaptain, onBuy }: {
  slot: Slot;
  bench: P[];
  owned: Set<string>;
  budget: number;
  captain: string | null;
  marketOpen: boolean;
  maxPrice?: number; // reserva: teto = titular mais caro da posição
  onClose: () => void;
  onPlace: (p: P) => void;
  onRemove: () => void;
  onCaptain: () => void;
  onBuy: (p: P) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [sort, setSort] = useState('-points');
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const { data, loading } = useApi(marketOpen ? '/players' : null, { position: slot.pos, q: term || undefined, sort, limit: 30, maxPrice: maxPrice != null ? maxPrice : undefined });
  const market: P[] = (data?.items ?? []).filter((p: P) => !owned.has(p._id));
  const cur = slot.player as P | null;

  const buy = async (p: P) => {
    setBusy(p._id);
    try { await onBuy(p); } finally { setBusy(null); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Escolher ${POS_LABEL[slot.pos]}`} onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-pitch-900 sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-flood">{slot.pos}</div>
            <h2 className="h-display text-2xl">{slot.bench ? 'Reserva: ' : cur ? 'Trocar ' : 'Escolher '}{POS_LABEL[slot.pos]?.toLowerCase()}</h2>
          </div>
          <div className="flex items-center gap-3">
            {!slot.bench && <span className="text-xs text-mute">Saldo <b className="text-flood">{cr(budget)}</b></span>}
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full p-2 hover:bg-white/8"><X className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="overflow-y-auto">
          {cur && (
            <div className="border-b border-white/8 p-3">
              <div className="mb-2 text-[11px] uppercase tracking-wide text-mute">{slot.bench ? 'No banco' : 'Em campo'}</div>
              <div className="card">
                <Row p={cur} right={null} />
                <div className="flex gap-2 border-t border-white/6 p-2">
                  {!slot.bench && <button className="btn-ghost flex-1 text-xs" disabled={!marketOpen || captain === cur._id} onClick={onCaptain}><Crown className="h-4 w-4" />{captain === cur._id ? 'É o capitão' : 'Capitão'}</button>}
                  <button className="btn-ghost flex-1 text-xs" disabled={!marketOpen} onClick={onRemove}><UserMinus className="h-4 w-4" />{slot.bench ? 'Tirar do banco' : 'Tirar do time'}</button>
                  <Link to={`/jogador/${cur._id}`} className="btn-ghost flex-1 text-xs">Ver</Link>
                </div>
              </div>
            </div>
          )}

          {slot.bench && marketOpen && (
            <p className="border-b border-white/8 px-4 py-2 text-xs text-mute">
              {maxPrice ? <>O reserva <b>não custa saldo</b>: escolha qualquer jogador de até <b className="text-flood">{cr(maxPrice)}</b> (o titular mais caro da posição).</> : 'Escale um titular nesta posição antes de escolher o reserva.'}
            </p>
          )}
          {!marketOpen ? (
            <p className="p-4 text-sm text-mute">Mercado fechado: a escalação volta a abrir quando a rodada terminar.</p>
          ) : (
            <>
              {bench.length > 0 && (
                <div className="border-b border-white/8 py-2">
                  <div className="px-4 pb-1 text-[11px] uppercase tracking-wide text-mute">No seu elenco</div>
                  <div className="divide-y divide-white/6">
                    {bench.map((p) => {
                      const over = maxPrice != null && (p.price ?? 0) > maxPrice;
                      return <Row key={p._id} p={p} onClick={over ? undefined : () => onPlace(p)} right={<button className="btn-primary px-3 py-1.5 text-xs" disabled={over} title={over ? 'Acima do teto do reserva' : undefined} onClick={() => onPlace(p)}>{over ? 'Acima' : slot.bench ? 'No banco' : 'Escalar'}</button>} />;
                    })}
                  </div>
                </div>
              )}
              <div className="py-2">
                <div className="flex items-center gap-2 px-3 pb-2">
                  <div className="relative flex-1">
                    <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
                    <input className="input pl-9" placeholder={`Buscar ${POS_LABEL[slot.pos]?.toLowerCase()} no mercado…`} value={q} onChange={(e) => setQ(e.target.value)} />
                  </div>
                  <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
                    <option value="-points">Mais pontos</option><option value="-avg">Maior média</option><option value="price">Mais baratos</option><option value="-price">Mais caros</option>
                  </select>
                </div>
                {loading && !data ? <p className="p-4 text-sm text-mute">Carregando…</p> : !market.length ? <p className="p-4 text-sm text-mute">Nenhum jogador encontrado.</p> : (
                  <div className="divide-y divide-white/6">
                    {market.map((p) => {
                      const cant = slot.bench ? (maxPrice != null && (p.price ?? 0) > maxPrice) : (p.price ?? 0) > budget;
                      return (
                        <Row key={p._id} p={p} right={
                          <button className="btn-primary px-3 py-1.5 text-xs" disabled={busy !== null || cant || p.status === 'indisponivel'} title={cant ? (maxPrice != null && (p.price ?? 0) > maxPrice ? 'Acima do teto do reserva' : 'Saldo insuficiente') : undefined} onClick={() => buy(p)}>
                            {busy === p._id ? '…' : slot.bench ? 'No banco' : 'Contratar'}
                          </button>
                        } />
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
