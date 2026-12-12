import { Link } from 'react-router-dom';
import { useState } from 'react';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { pts } from '../lib/format';
import { Crest, Empty, Loading, Section } from '../components/ui';

const MEDAL: Record<number, string> = { 1: 'bg-flood text-pitch-950', 2: 'bg-chalk/85 text-pitch-950', 3: 'bg-amber-600/80 text-pitch-950' };

export function StandingsTable({ rows, byRodada }: { rows: any[]; byRodada?: boolean }) {
  if (!rows?.length) return <Empty title="Sem participantes" />;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">#</th><th>Time</th><th>Últimas rodadas</th><th className="pr-4 text-right">{byRodada ? 'Pts rodada' : 'Total'}</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.teamId} className={`border-t border-white/6 transition-colors hover:bg-white/[0.03] ${r.position === 1 ? 'bg-flood/[0.04]' : ''}`}>
            <td className="p-3"><span className={`h-display grid h-8 w-8 place-items-center rounded-lg text-lg ${MEDAL[r.position] ?? 'text-mute'}`}>{r.position}</span></td>
            <td><div className="flex items-center gap-3"><Crest crest={r.crest} size={32} /><div><Link to={`/time/${r.teamId}`} className="font-semibold hover:text-flood">{r.name}</Link><div className="text-xs text-mute">{r.manager}</div></div></div></td>
            <td><div className="flex gap-1">{r.history.slice(-6).map((h: any) => <span key={h.rodada} title={`Rodada ${h.rodada}`} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px]">{pts(h.points)}</span>)}</div></td>
            <td className={`h-display pr-4 text-right text-xl ${r.position === 1 ? 'text-flood' : ''}`}>{pts(byRodada ? r.rodadaPoints : r.total)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Rankings() {
  const [tab, setTab] = useState<'geral' | 'amigos'>('geral');
  const [rodada, setRodada] = useState('');
  const { data: rodadas } = useApi<any[]>('/rodadas');
  const { data, loading } = useApi<any[]>(`/rankings/${tab}`, { rodada });
  const { user } = useAuth();
  return (
    <Section title="Rankings" kicker={tab === 'geral' ? 'Todos os times' : 'Você e quem está nas suas ligas'}
      action={<select className="input w-44" value={rodada} onChange={(e) => setRodada(e.target.value)}><option value="">Acumulado</option>{(rodadas ?? []).filter((r) => r.status !== 'aberta').map((r) => <option key={r.number} value={r.number}>Rodada {r.number}</option>)}</select>}>
      <div role="tablist" aria-label="Tipo de ranking" className="mb-4 inline-flex rounded-xl border border-white/10 bg-pitch-900/70 p-1">
        {([['geral', 'Geral'], ['amigos', 'Entre amigos']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${tab === k ? 'bg-flood text-pitch-950' : 'text-mute hover:text-chalk'}`}>{l}</button>
        ))}
      </div>
      {loading && !data ? <Loading /> : <StandingsTable rows={data ?? []} byRodada={!!rodada} />}
      <p className="mt-2 text-xs text-mute">Logado como {user?.name}.</p>
    </Section>
  );
}
