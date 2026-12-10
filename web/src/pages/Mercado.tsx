import { useEffect, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { api } from '../lib/api';
import { useApi, useToast } from '../lib/hooks';
import { cr, LEAGUE_NAME, POS_LABEL, STATUS_LABEL } from '../lib/format';
import { Empty, ErrorBox, Loading, Pager, Section, Toast } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';

const initial = { q: '', league: '', club: '', position: '', nationality: '', status: '', minPrice: '', maxPrice: '', minPoints: '', minAvg: '', sort: '-points', page: 1 };

export default function Mercado() {
  const [f, setF] = useState(initial);
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setF((x) => ({ ...x, q, page: 1 })), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error } = useApi('/players', { ...f, limit: 24 });
  const { data: clubs } = useApi('/clubs', { league: f.league || undefined });
  const { data: nats } = useApi<string[]>('/players/nationalities');
  const { data: mine, reload } = useApi('/team');
  const toast = useToast();
  const owned = new Set<string>((mine?.team?.squad ?? []).map(String));
  const set = (k: keyof typeof initial) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, page: 1 });

  const act = async (id: string, kind: 'buy' | 'sell') => {
    try {
      await api(`/team/${kind}/${id}`, { method: 'POST' });
      toast.ok(kind === 'buy' ? 'Jogador contratado!' : 'Jogador vendido.');
      reload();
    } catch (e) { toast.err((e as Error).message); }
  };

  return (
    <div>
      <Section title="Mercado de jogadores" kicker={mine?.team ? `Saldo ${cr(mine.team.budget)} · ${mine.team.squad.length} no elenco` : 'Crie seu time para contratar'}>
        <div className="card mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2"><label className="label">Nome</label><div className="relative"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" /><input className="input pl-9" placeholder="Buscar jogador…" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
          <div><label className="label">Liga</label><select className="input" value={f.league} onChange={(e) => setF({ ...f, league: e.target.value, club: '', page: 1 })}><option value="">Todas</option>{Object.entries(LEAGUE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Clube</label><select className="input" value={f.club} onChange={set('club')}><option value="">Todos</option>{(clubs ?? []).map((c: any) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
          <div><label className="label">Posição</label><select className="input" value={f.position} onChange={set('position')}><option value="">Todas</option>{Object.entries(POS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Status</label><select className="input" value={f.status} onChange={set('status')}><option value="">Todos</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Nacionalidade</label><select className="input" value={f.nationality} onChange={set('nationality')}><option value="">Todas</option>{(nats ?? []).map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label className="label">Preço mín.</label><input type="number" step="0.5" className="input" value={f.minPrice} onChange={set('minPrice')} /></div>
          <div><label className="label">Preço máx.</label><input type="number" step="0.5" className="input" value={f.maxPrice} onChange={set('maxPrice')} /></div>
          <div><label className="label">Pontos mín.</label><input type="number" className="input" value={f.minPoints} onChange={set('minPoints')} /></div>
          <div><label className="label">Média mín.</label><input type="number" step="0.5" className="input" value={f.minAvg} onChange={set('minAvg')} /></div>
          <div><label className="label">Ordenar</label><select className="input" value={f.sort} onChange={set('sort')}>
            <option value="-points">Mais pontos</option><option value="-avg">Maior média</option><option value="-price">Mais caros</option><option value="price">Mais baratos</option><option value="name">Nome</option>
          </select></div>
          <div className="flex items-end"><button className="btn-ghost w-full" onClick={() => { setF(initial); setQ(''); }}><RotateCcw className="h-4 w-4" />Limpar</button></div>
        </div>
        {error ? <ErrorBox error={error} /> : loading && !data ? <Loading /> : !data?.items.length ? (
          <Empty title="Nenhum jogador encontrado" icon={Search}>Ajuste os filtros. Se a base estiver vazia, o admin precisa sincronizar as estatísticas.</Empty>
        ) : (
          <>
            <div className="mb-3 text-xs text-mute">{data.total.toLocaleString('pt-BR')} jogadores</div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {data.items.map((p: any) => (
                <PlayerCard key={p._id} p={p} action={mine?.team && (owned.has(p._id)
                  ? <button className="btn-danger w-full" disabled={!mine.marketOpen} onClick={() => act(p._id, 'sell')}>Vender por {cr(p.price)}</button>
                  : <button className="btn-primary w-full" disabled={!mine.marketOpen || p.status === 'indisponivel'} onClick={() => act(p._id, 'buy')}>Contratar</button>)} />
              ))}
            </div>
            <Pager page={data.page} pages={data.pages} onPage={(page) => setF({ ...f, page })} />
          </>
        )}
      </Section>
      <Toast msg={toast.msg} />
    </div>
  );
}
