import { useState } from 'react';
import { api } from '../lib/api';
import { cr } from '../lib/format';

/** Vende o elenco inteiro e o técnico de uma vez, depois de confirmar o total. */
export function SellAllButton({ squad, coach, marketOpen, onDone, onError, className = '' }: {
  squad: { price?: number | null }[];
  coach?: { price?: number | null } | null;
  marketOpen: boolean;
  onDone: (msg: string) => void;
  onError: (msg: string) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const total = squad.reduce((a, p) => a + (p.price ?? 0), 0) + (coach?.price ?? 0);
  const empty = !squad.length && !coach;
  const run = async () => {
    const what = `${squad.length} jogador(es)${coach ? ' e o técnico' : ''}`;
    if (!window.confirm(`Vender ${what} por ${cr(total)}? Os reservas continuam no banco.`)) return;
    setBusy(true);
    try {
      const r = await api('/team/sell-all', { method: 'POST' });
      onDone(`Time vendido: ${r.sold} jogador(es)${r.coach ? ' e o técnico' : ''} por ${cr(r.total)}.`);
    } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <button className={`btn-danger ${className}`} disabled={!marketOpen || empty || busy} onClick={run}
      title={!marketOpen ? 'Mercado fechado' : empty ? 'Elenco vazio' : undefined}>
      Vender time todo
    </button>
  );
}
