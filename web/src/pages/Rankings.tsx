import { useState } from 'react';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { pts } from '../lib/format';
import { Crest, Empty, Loading, Section } from '../components/ui';

export function StandingsTable({ rows, byRodada }: { rows: any[]; byRodada?: boolean }) {
  if (!rows?.length) return <Empty title="Sem participantes" />;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">#</th><th>Time</th><th>Últimas rodadas</th><th className="pr-4 text-right">{byRodada ? 'Pts rodada' : 'Total'}</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.teamId} className="border-t border-white/6">
            <td className={`h-display p-3 text-xl ${r.position <= 3 ? 'text-flood' : 'text-mute'}`}>{r.position}</td>
            <td><div className="flex items-center gap-3"><Crest crest={r.crest} size={32} /><div><div className="font-semibold">{r.name}</div><div className="text-xs text-mute">{r.manager}</div></div></div></td>
            <td><div className="flex gap-1">{r.history.slice(-6).map((h: any) => <span key={h.rodada} title={`Rodada ${h.rodada}`} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px]">{pts(h.points)}</span>)}</div></td>
            <td className="h-display pr-4 text-right text-xl">{pts(byRodada ? r.rodadaPoints : r.total)}</td>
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
      <div className="mb-4 flex gap-2">
        <button className={tab === 'geral' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('geral')}>Geral</button>
        <button className={tab === 'amigos' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('amigos')}>Entre amigos</button>
      </div>
      {loading && !data ? <Loading /> : <StandingsTable rows={data ?? []} byRodada={!!rodada} />}
      <p className="mt-2 text-xs text-mute">Logado como {user?.name}.</p>
    </Section>
  );
}
