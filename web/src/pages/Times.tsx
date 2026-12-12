import { useEffect, useState } from 'react';
import { Pencil, Star, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { Crest, Empty, Loading, Section } from '../components/ui';
import { LineupPitch } from '../components/LineupPitch';
import { RodadaScore } from '../components/RodadaScore';
import { pts } from '../lib/format';

/** Todos os times do jogo. */
export default function Times() {
  const { data, loading } = useApi('/teams');
  if (loading && !data) return <Loading />;
  const items: any[] = data?.items ?? [];
  return (
    <Section title="Times" kicker="Veja a escalação de qualquer time na rodada em andamento ou na última encerrada">
      {!items.length ? <Empty title="Nenhum time ainda">Os times aparecem aqui assim que forem criados.</Empty> : (
        <ul className="card divide-y divide-white/6">
          {items.map((t, i) => (
            <li key={t._id}>
              <Link to={`/time/${t._id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
                <span className="w-6 text-sm font-bold text-mute">{i + 1}</span>
                <Crest crest={t.crest} size={36} />
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{t.name}</div><div className="truncate text-xs text-mute">{t.owner}</div></div>
                <span className="font-bold text-flood">{pts(t.totalPoints)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Escalação de um time numa rodada fechada, com a pontuação de cada jogador (ao vivo enquanto rola). */
export function TimeView() {
  const { id } = useParams();
  const { data, loading, reload } = useApi(id ? `/teams/${id}` : null);
  const { user } = useAuth() as any;
  const isAdmin = user?.role === 'admin';
  const live = data?.rodada?.status === 'fechada';
  useEffect(() => {
    if (!live) return;
    const t = setInterval(reload, 60_000);
    return () => clearInterval(t);
  }, [live, reload]);
  if (loading && !data) return <Loading />;
  if (!data?.team) return <Empty title="Time não encontrado">Volte para a <Link to="/times" className="underline">lista de times</Link>.</Empty>;
  const l = data.lineup;
  const players = (l?.players ?? []).map((e: any) => ({ ...(e.info ?? {}), _id: e.player }));
  const need: Record<string, number> = {};
  for (const p of players) if (p.position) need[p.position] = (need[p.position] ?? 0) + 1;
  const livePts = Object.fromEntries((l?.players ?? []).map((e: any) => [e.player, e.points]));
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Crest crest={data.team.crest} size={60} />
        <div className="flex-1"><h1 className="h-display text-4xl">{data.team.name}</h1><p className="text-sm text-mute">{data.team.owner} · {pts(data.team.totalPoints)} pontos no total</p></div>
        <Link to="/times" className="btn-ghost">Todos os times</Link>
      </div>
      {isAdmin && data.rodada && <AdminEscalacao teamId={id!} lineup={l} onSaved={reload} />}
      {!data.rodada ? <Empty title="Nenhuma rodada fechada ainda">A escalação dos outros times aparece quando o mercado fecha.</Empty> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {l ? <LineupPitch need={need} starters={players} captain={l.captain} kit={data.team.kit} live={livePts} disabled onSlot={() => {}} /> : <div />}
          <RodadaScore view={data} live={live} />
        </div>
      )}
    </div>
  );
}

const POSS: [string, string][] = [['GOL', 'Goleiro'], ['LAT', 'Lateral'], ['ZAG', 'Zagueiro'], ['MEI', 'Meia'], ['ATA', 'Atacante']];

/** Admin: acerta banco, reserva de luxo e técnico de um time quando o dono esqueceu de salvar. */
function AdminEscalacao({ teamId, lineup, onSaved }: { teamId: string; lineup: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const init = () => Object.fromEntries(POSS.map(([k]) => [k, lineup?.bench?.[k] ? { _id: lineup.bench[k].player, name: lineup.bench[k].info?.name ?? '—' } : null]));
  const [bench, setBench] = useState<Record<string, any>>(init);
  const [luxury, setLuxury] = useState<string | null>(lineup?.luxury ? String(lineup.luxury) : null);
  const [coach, setCoach] = useState<any>(lineup?.coach ?? null);
  const [search, setSearch] = useState<{ pos: string; q: string } | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setBench(init()); setLuxury(lineup?.luxury ? String(lineup.luxury) : null); setCoach(lineup?.coach ?? null); setMsg(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const isCoach = search?.pos === 'TEC';
  const { data: found } = useApi(search && search.q.length >= 2 ? (isCoach ? '/coaches' : '/players') : null, search ? (isCoach ? { q: search.q } : { q: search.q, position: search.pos, limit: 8 }) : undefined);
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api(`/admin/teams/${teamId}/escalacao`, { method: 'PUT', body: { bench: Object.fromEntries(POSS.map(([k]) => [k, bench[k]?._id ?? null])), luxury, coach: coach?._id ?? null } });
      setMsg(r.snapshot ? `Salvo no time e na rodada ${r.rodada}.` : 'Salvo no time.');
      onSaved();
    } catch (e: any) { setMsg(e?.message ?? 'Não foi possível salvar.'); } finally { setBusy(false); }
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn-ghost mb-4 inline-flex items-center gap-2"><Pencil size={14} /> Editar banco e técnico (admin)</button>;
  return (
    <div className="card mb-6 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-mute">Admin · banco, luxo e técnico</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="text-mute hover:text-white"><X size={18} /></button>
      </div>
      <div className="divide-y divide-white/6">
        {POSS.map(([k, label]) => (
          <div key={k} className="flex flex-wrap items-center gap-2 py-2">
            <span className="w-20 text-xs font-bold uppercase text-mute">{label}</span>
            <button type="button" onClick={() => setSearch({ pos: k, q: '' })} className="min-w-0 flex-1 truncate text-left text-sm font-semibold hover:text-flood">{bench[k]?.name ?? <span className="text-mute">escolher…</span>}</button>
            {bench[k] && <button type="button" title="Reserva de luxo" onClick={() => setLuxury(luxury === String(bench[k]._id) ? null : String(bench[k]._id))} className={`chip inline-flex items-center gap-1 ${luxury === String(bench[k]._id) ? 'bg-flood/20 text-flood' : 'bg-white/5 text-mute'}`}><Star size={12} /> Luxo</button>}
            {bench[k] && <button type="button" onClick={() => { if (luxury === String(bench[k]._id)) setLuxury(null); setBench({ ...bench, [k]: null }); }} className="text-xs text-mute hover:text-coral">tirar</button>}
          </div>
        ))}
        <div className="flex items-center gap-2 py-2">
          <span className="w-20 text-xs font-bold uppercase text-mute">Técnico</span>
          <button type="button" onClick={() => setSearch({ pos: 'TEC', q: '' })} className="min-w-0 flex-1 truncate text-left text-sm font-semibold hover:text-flood">{coach?.name ?? <span className="text-mute">escolher…</span>}</button>
          {coach && <button type="button" onClick={() => setCoach(null)} className="text-xs text-mute hover:text-coral">tirar</button>}
        </div>
      </div>
      {search && (
        <div className="mt-3 rounded-lg bg-white/5 p-3">
          <input autoFocus value={search.q} onChange={(e) => setSearch({ ...search, q: e.target.value })} placeholder={isCoach ? 'Nome do técnico' : `Nome do jogador (${search.pos})`} className="input w-full" />
          <div className="mt-2 max-h-60 overflow-auto">
            {(found?.items ?? []).map((p: any) => (
              <button key={p._id} type="button" onClick={() => { if (isCoach) setCoach(p); else setBench({ ...bench, [search.pos]: p }); setSearch(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-white/5">
                {p.club?.crest && <img src={p.club.crest} alt="" className="h-4 w-4 object-contain" />}
                <span className="flex-1 truncate">{p.name}</span><span className="text-xs text-mute">{p.club?.shortName ?? p.club?.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button type="button" disabled={busy} onClick={save} className="btn-primary">{busy ? 'Salvando…' : 'Salvar'}</button>
        {msg && <span className="text-sm text-mute">{msg}</span>}
      </div>
    </div>
  );
}
