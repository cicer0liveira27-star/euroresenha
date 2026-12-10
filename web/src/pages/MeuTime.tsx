import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi, useToast } from '../lib/hooks';
import { cr, dt, NI, POS_LABEL, pts } from '../lib/format';
import { Crest, Empty, Img, Loading, PosChip, Section, Stat, StatusChip, Toast } from '../components/ui';
import { Pitch } from '../components/Pitch';
import { Kit } from '../components/Kit';
import { KitEditor } from '../components/KitEditor';
import { DEFAULT_KIT, type Kit as KitT } from '../lib/kit';

const ORDER = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'];

export function CrestEditor({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Crest crest={value} size={72} />
      <div><label className="label">Formato</label><select className="input" value={value.shape} onChange={(e) => onChange({ ...value, shape: e.target.value })}><option value="escudo">Escudo</option><option value="circulo">Círculo</option><option value="diamante">Diamante</option></select></div>
      <div><label className="label">Cor 1</label><input type="color" className="h-10 w-14 rounded-lg bg-transparent" value={value.primary} onChange={(e) => onChange({ ...value, primary: e.target.value })} /></div>
      <div><label className="label">Cor 2</label><input type="color" className="h-10 w-14 rounded-lg bg-transparent" value={value.secondary} onChange={(e) => onChange({ ...value, secondary: e.target.value })} /></div>
      <div><label className="label">Sigla</label><input className="input w-20 uppercase" maxLength={3} value={value.initials} onChange={(e) => onChange({ ...value, initials: e.target.value.toUpperCase() })} /></div>
    </div>
  );
}

function CreateTeam({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [crest, setCrest] = useState({ shape: 'escudo', primary: '#0b3d2e', secondary: '#d9ff4a', initials: 'ER' });
  const [kit, setKit] = useState<KitT>(DEFAULT_KIT);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    try { await api('/team', { method: 'POST', body: { name, crest, kit } }); onDone(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-flood">Fundação do clube</div>
        <h1 className="h-display text-4xl">Crie seu time</h1>
      </div>
      <div className="card space-y-4 p-5">
        <div><label className="label" htmlFor="tn">Nome do time</label><input id="tn" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Resenha FC" /></div>
        <div><div className="label">Escudo</div><CrestEditor value={crest} onChange={setCrest} /></div>
      </div>
      <div className="card p-5">
        <h2 className="h-display mb-4 text-2xl">Uniforme e patrocínio</h2>
        <KitEditor value={kit} onChange={setKit} badge={crest.initials} />
      </div>
      {err && <p role="alert" className="text-sm text-coral">{err}</p>}
      <button className="btn-primary w-full py-3 sm:w-auto" disabled={name.trim().length < 3 || !crest.initials} onClick={submit}>Fundar o time</button>
    </div>
  );
}

export default function MeuTime() {
  const { data, loading, reload } = useApi('/team');
  const { data: meta } = useApi('/meta');
  const toast = useToast();
  const [formation, setFormation] = useState('4-3-3');
  const [starters, setStarters] = useState<string[]>([]);
  const [captain, setCaptain] = useState<string | null>(null);
  const [validation, setValidation] = useState<{ ok: boolean; errors: string[] } | null>(null);

  useEffect(() => {
    if (!data?.team) return;
    setFormation(data.team.formation ?? '4-3-3');
    setStarters((data.team.starters ?? []).map(String));
    setCaptain(data.team.captain ? String(data.team.captain) : null);
    setValidation(data.validation);
  }, [data]);

  const squad: any[] = data?.squad ?? [];
  const byId = useMemo(() => new Map(squad.map((p) => [p._id, p])), [squad]);
  const formations: Record<string, Record<string, number>> = meta?.rules?.formations ?? {};
  const need = formations[formation] ?? {};
  const countPos = (pos: string) => starters.filter((id) => byId.get(id)?.position === pos).length;

  if (loading && !data) return <Loading />;
  if (!data?.team) return <CreateTeam onDone={reload} />;
  const { team, marketOpen } = data;

  const toggle = (id: string) => {
    const p = byId.get(id);
    if (!p) return;
    if (starters.includes(id)) { setStarters(starters.filter((s) => s !== id)); if (captain === id) setCaptain(null); return; }
    if (countPos(p.position) >= (need[p.position] ?? 0)) return toast.err(`${formation}: já tem ${need[p.position] ?? 0} ${POS_LABEL[p.position]}(s).`);
    setStarters([...starters, id]);
  };
  const autoFill = () => {
    const pick: string[] = [];
    for (const pos of ORDER) {
      const best = squad.filter((p) => p.position === pos && p.status !== 'indisponivel').sort((a, b) => (b.seasonStats?.avgPoints ?? 0) - (a.seasonStats?.avgPoints ?? 0));
      pick.push(...best.slice(0, need[pos] ?? 0).map((p) => p._id));
    }
    setStarters(pick);
    if (!captain || !pick.includes(captain)) setCaptain(pick.sort((a, b) => (byId.get(b)?.seasonStats?.avgPoints ?? 0) - (byId.get(a)?.seasonStats?.avgPoints ?? 0))[0] ?? null);
  };
  const save = async () => {
    try {
      const r = await api('/team/lineup', { method: 'PUT', body: { formation, starters, captain } });
      setValidation(r.validation);
      r.validation.ok ? toast.ok('Escalação salva e válida!') : toast.err('Salva como rascunho — corrija os avisos para pontuar.');
    } catch (e) { toast.err((e as Error).message); }
  };
  const sell = async (id: string) => {
    try { await api(`/team/sell/${id}`, { method: 'POST' }); toast.ok('Jogador vendido.'); reload(); } catch (e) { toast.err((e as Error).message); }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Crest crest={team.crest} size={64} />
        <Link to="/perfil" title="Editar camisa" className="transition-transform hover:-rotate-3 hover:scale-105"><Kit kit={team.kit} size={60} badge={team.crest?.initials} /></Link>
        <div className="flex-1"><h1 className="h-display text-4xl">{team.name}</h1>
          <p className="text-sm text-mute">{marketOpen ? `Mercado aberto${data.nextRodada?.lockAt ? ` · fecha ${dt(data.nextRodada.lockAt)}` : ''}` : 'Mercado fechado — rodada em andamento'}</p></div>
        <Link to="/mercado" className="btn-primary">Ir ao mercado</Link>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pontos totais" value={pts(team.totalPoints)} accent />
        <Stat label="Parcial da rodada" value={data.livePoints != null ? pts(data.livePoints) : '—'} />
        <Stat label="Saldo" value={cr(team.budget)} />
        <Stat label="Valor do elenco" value={cr(data.squadValue)} />
      </div>

      {squad.length === 0 ? <Empty title="Seu elenco está vazio">Contrate jogadores no mercado: até {meta?.rules?.squad?.maxPlayers} no total, no máximo {meta?.rules?.squad?.maxPerClub} por clube.</Empty> : (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
          <Section title="Escalação" kicker={`${starters.length}/11 titulares`} action={
            <div className="flex gap-2">
              <select className="input w-28" value={formation} disabled={!marketOpen} onChange={(e) => { setFormation(e.target.value); setStarters([]); }}>{Object.keys(formations).map((f) => <option key={f}>{f}</option>)}</select>
              <button className="btn-ghost" disabled={!marketOpen} onClick={autoFill}>Auto</button>
              <button className="btn-primary" disabled={!marketOpen} onClick={save}>Salvar</button>
            </div>}>
            <Pitch kit={team.kit} starters={starters.map((id) => byId.get(id)).filter(Boolean)} captain={captain} live={!marketOpen ? data.live : undefined} onPick={(p) => marketOpen && toggle(p._id)} onCaptain={marketOpen ? (p) => setCaptain(p._id) : undefined} />
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {ORDER.map((pos) => <span key={pos} className={`chip ${countPos(pos) === (need[pos] ?? 0) ? 'bg-flood/15 text-flood' : 'bg-white/5 text-mute'}`}>{pos} {countPos(pos)}/{need[pos] ?? 0}</span>)}
              <span className="chip bg-white/5 text-mute">Capitão ×{meta?.rules?.captainMultiplier ?? 2}: {captain ? byId.get(captain)?.name : NI}</span>
            </div>
            {validation && !validation.ok && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-sm text-coral">{validation.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </Section>
          <Section title="Elenco" kicker={`${squad.length}/${meta?.rules?.squad?.maxPlayers ?? 15} jogadores`}>
            <div className="card divide-y divide-white/6">
              {ORDER.flatMap((pos) => squad.filter((p) => p.position === pos)).map((p) => {
                const on = starters.includes(p._id);
                return (
                  <div key={p._id} className={`flex items-center gap-3 px-3 py-2 ${on ? 'bg-flood/5' : ''}`}>
                    <input type="checkbox" aria-label={`Escalar ${p.name}`} className="h-4 w-4 accent-[#d9ff4a]" checked={on} disabled={!marketOpen} onChange={() => toggle(p._id)} />
                    <Img src={p.photo} alt={p.name} className="h-9 w-9 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <Link to={`/jogador/${p._id}`} className="block truncate text-sm font-semibold hover:text-flood">{p.name} {captain === p._id && <span className="text-flood">(C)</span>}</Link>
                      <div className="flex items-center gap-1.5 text-[11px] text-mute"><PosChip pos={p.position} /><StatusChip status={p.status} note={p.statusNote} /><span className="truncate">{p.club?.shortName ?? p.club?.name}</span></div>
                    </div>
                    <div className="text-right text-xs"><div className="font-bold text-flood">{cr(p.price)}</div><div className="text-mute">méd. {pts(p.seasonStats?.avgPoints ?? 0)}</div></div>
                    <button className="btn-ghost px-2 py-1 text-xs" disabled={!marketOpen} onClick={() => sell(p._id)}>Vender</button>
                  </div>
                );
              })}
            </div>
          </Section>
        </div>
      )}
      <History />
      <Toast msg={toast.msg} />
    </div>
  );
}

function History() {
  const { data } = useApi('/team/history');
  if (!data?.snapshots?.length) return null;
  return (
    <Section title="Pontuação por rodada" kicker="Histórico">
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-mute"><tr><th className="p-3">Rodada</th><th>Formação</th><th>Pontos</th><th>Melhor jogador</th></tr></thead>
          <tbody>{data.snapshots.map((s: any) => {
            const best = [...(s.players ?? [])].sort((a, b) => b.points - a.points)[0];
            return <tr key={s._id} className="border-t border-white/6"><td className="p-3 font-semibold">{s.rodadaNumber}</td><td>{s.formation}</td><td className="h-display text-lg text-flood">{pts(s.points)}</td><td>{best?.player?.name ?? '—'} {best && `(${pts(best.points)})`}</td></tr>;
          })}</tbody>
        </table>
      </div>
    </Section>
  );
}
