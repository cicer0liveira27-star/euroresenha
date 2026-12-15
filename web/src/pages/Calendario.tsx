import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { ACTIVE_LEAGUE_NAME, dayLabel, LEAGUE_FLAG, MATCH_STATUS } from '../lib/format';
import { Empty, Loading, Section } from '../components/ui';
import { MatchRow } from './Dashboard';

export default function Calendario() {
  const [sp] = useSearchParams();
  const [league, setLeague] = useState('');
  const [status, setStatus] = useState(sp.get('status') ?? '');
  const [matchday, setMatchday] = useState('');
  const range = useMemo(() => {
    if (status === 'encerrado' || matchday) return {};
    const from = new Date(); from.setHours(from.getHours() - 6);
    const to = new Date(); to.setDate(to.getDate() + 21);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [status, matchday]);
  const { data, loading } = useApi<any[]>('/matches', { league, status, matchday, ...range, order: status === 'encerrado' ? 'desc' : 'asc', limit: 300 });
  const groups = useMemo(() => {
    const m = new Map<string, any[]>();
    (data ?? []).forEach((x) => { const k = dayLabel(x.kickoff); m.set(k, [...(m.get(k) ?? []), x]); });
    return [...m.entries()];
  }, [data]);
  return (
    <Section title="Calendário" kicker="Horários de Brasília">
      <div className="mb-5 flex flex-wrap gap-2">
        <button className={league === '' ? 'btn-primary' : 'btn-ghost'} onClick={() => setLeague('')}>Todas</button>
        {Object.entries(ACTIVE_LEAGUE_NAME).map(([k, v]) => <button key={k} className={league === k ? 'btn-primary' : 'btn-ghost'} onClick={() => setLeague(k)}>{LEAGUE_FLAG[k]} {v}</button>)}
      </div>
      <div className="mb-5 flex flex-wrap gap-3">
        <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Próximos 21 dias</option>{Object.entries(MATCH_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {league && <input className="input w-40" type="number" min={1} max={38} placeholder="Rodada da liga" value={matchday} onChange={(e) => setMatchday(e.target.value)} />}
      </div>
      {loading && !data ? <Loading /> : !groups.length ? <Empty title="Nenhuma partida neste filtro" /> : groups.map(([day, list]) => (
        <div key={day} className="mb-5">
          <div className="mb-2 text-xs font-bold uppercase tracking-widest text-mute">{day}</div>
          <div className="card divide-y divide-white/6">{list.map((m) => <MatchRow key={m._id} m={m} />)}</div>
        </div>
      ))}
    </Section>
  );
}
