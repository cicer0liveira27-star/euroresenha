import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi, useToast } from '../lib/hooks';
import { cr, dt, NI, POS_LABEL, pts } from '../lib/format';
import { Crest, Empty, Img, Loading, PosChip, Section, Stat, StatusChip, Toast } from '../components/ui';
import { buildSlots, LineupPitch, SlotList, type Slot } from '../components/LineupPitch';
import { benchFromTeam, type Bench } from '../lib/lineup';
import { SlotPicker } from '../components/SlotPicker';
import { CoachPicker } from '../components/CoachPicker';
import { RodadaScore } from '../components/RodadaScore';
import { RodadaPlayers } from '../components/RodadaPlayers';
import { PushBanner } from '../components/PushBanner';
import { SellAllButton } from '../components/SellAllButton';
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
  const [bench, setBench] = useState<Bench>({});
  const [luxury, setLuxury] = useState<string | null>(null);
  const [validation, setValidation] = useState<{ ok: boolean; errors: string[] } | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [saving, setSaving] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [tab, setTab] = useState<'meu' | 'todos'>('meu');
  const [tick, setTick] = useState(0);

  // rodada em andamento: recarrega a parcial a cada minuto
  useEffect(() => {
    if (!data?.rodadaAoVivo) return;
    const t = setInterval(() => { reload(); setTick((n) => n + 1); }, 60_000);
    return () => clearInterval(t);
  }, [data?.rodadaAoVivo, reload]);

  useEffect(() => {
    if (!data?.team) return;
    setFormation(data.team.formation ?? '4-3-3');
    setStarters((data.team.starters ?? []).map(String));
    setCaptain(data.team.captain ? String(data.team.captain) : null);
    setBench(benchFromTeam(data.team));
    setLuxury(data.team.luxury ?? null);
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

  /** Salva na hora (o servidor aceita rascunho incompleto; só pontua se ficar válida). */
  const persist = async (f: string, s: string[], c: string | null, b: Bench = bench, quiet = true, lux: string | null = luxury) => {
    const cleanBench = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v && !s.includes(v) ? v : null]));
    const l = lux && cleanBench[lux] ? lux : null;
    setFormation(f); setStarters(s); setCaptain(c); setBench(cleanBench); setLuxury(l);
    setSaving(true);
    try {
      const r = await api('/team/lineup', { method: 'PUT', body: { formation: f, starters: s, captain: c, bench: cleanBench, luxury: l } });
      setValidation(r.validation);
      // o servidor descarta reserva acima do teto de preço: sincroniza com o que ficou salvo
      if (r.team) { setBench(benchFromTeam(r.team)); setLuxury(r.team.luxury ?? null); }
      if (!quiet) r.validation.ok ? toast.ok('Escalação salva e válida!') : toast.err('Salva como rascunho — complete as vagas para pontuar.');
    } catch (e) { toast.err((e as Error).message); } finally { setSaving(false); }
  };
  const place = (sl: Slot, id: string) => {
    if (sl.bench) {
      persist(formation, starters, captain, { ...bench, [sl.pos]: id });
    } else {
      const next = starters.filter((s) => s !== sl.player?._id && s !== id);
      next.push(id);
      // quem entra herda a braçadeira se o substituído era o capitão
      const c = captain && captain === sl.player?._id ? id : captain && next.includes(captain) ? captain : null;
      persist(formation, next, c);
    }
    setSlot(null);
  };
  const remove = (sl: Slot) => {
    if (!sl.player) return;
    if (sl.bench) persist(formation, starters, captain, { ...bench, [sl.pos]: null });
    else persist(formation, starters.filter((s) => s !== sl.player!._id), captain === sl.player._id ? null : captain);
    setSlot(null);
  };
  const buyAndPlace = async (sl: Slot, p: any) => {
    try {
      if (sl.bench) {
        // reserva não é comprado: só entra no banco (não custa saldo)
        await persist(formation, starters, captain, { ...bench, [sl.pos]: p._id });
        toast.ok(`${p.name} está no banco!`);
      } else {
        await api(`/team/buy/${p._id}`, { method: 'POST' });
        const next = starters.filter((s) => s !== sl.player?._id);
        next.push(p._id);
        await persist(formation, next, captain === sl.player?._id ? p._id : captain);
        toast.ok(`${p.name} contratado e escalado!`);
      }
      setSlot(null);
      reload();
    } catch (e) { toast.err((e as Error).message); }
  };
  const changeFormation = (f: string) => {
    const n = formations[f] ?? {};
    const kept: string[] = [];
    for (const pos of ORDER) kept.push(...starters.filter((id) => byId.get(id)?.position === pos).slice(0, n[pos] ?? 0));
    persist(f, kept, captain && kept.includes(captain) ? captain : null);
  };
  const autoFill = () => {
    const pick: string[] = [];
    const b: Bench = {};
    for (const pos of ORDER) {
      const best = squad.filter((p) => p.position === pos && p.status !== 'indisponivel').sort((a, c) => (c.seasonStats?.avgPoints ?? 0) - (a.seasonStats?.avgPoints ?? 0));
      const n = need[pos] ?? 0;
      pick.push(...best.slice(0, n).map((p) => p._id));
      b[pos] = best[n]?._id ?? null; // o próximo da posição vai para o banco
    }
    const cap = captain && pick.includes(captain) ? captain : [...pick].sort((a, c) => (byId.get(c)?.seasonStats?.avgPoints ?? 0) - (byId.get(a)?.seasonStats?.avgPoints ?? 0))[0] ?? null;
    persist(formation, pick, cap, b, false);
  };
  const sell = async (id: string) => {
    try { await api(`/team/sell/${id}`, { method: 'POST' }); toast.ok('Jogador vendido.'); reload(); } catch (e) { toast.err((e as Error).message); }
  };
  const benchIds = new Set(Object.values(bench).filter(Boolean) as string[]);
  const free = squad.filter((p) => !starters.includes(p._id) && !benchIds.has(p._id)); // fora do time e do banco
  const owned = new Set<string>(squad.map((p) => p._id));
  const totalSlots = Object.values(need).reduce((a, b) => a + b, 0);
  const starterPlayers = starters.map((id) => byId.get(id)).filter(Boolean);
  const maxStarterPrice = (pos: string) => Math.max(0, ...starterPlayers.filter((p: any) => p.position === pos).map((p: any) => p.price ?? 0));
  // reservas podem vir do mercado (não estão no elenco): usa os dados que o servidor devolve
  const benchById = new Map<string, any>([...(data.benchPlayers ?? []).map((p: any) => [String(p._id), p] as [string, any]), ...squad.map((p) => [p._id, p] as [string, any])]);
  const benchPlayers = Object.fromEntries(ORDER.map((k) => [k, bench[k] ? benchById.get(bench[k]!) ?? null : null]));
  // rodada em andamento: o reserva que entrou aparece no lugar do titular que não jogou
  const subMap: Record<string, string> = (!marketOpen && data?.subs) || {};
  const shownStarters = starterPlayers.map((p: any) => (subMap[p._id] && benchById.get(subMap[p._id])) || p);
  const subNotes: Record<string, string> = {};
  for (const [out, inn] of Object.entries(subMap)) {
    subNotes[inn] = `entrou no lugar de ${byId.get(out)?.name ?? 'titular'}`;
  }
  const maxPlayers = meta?.rules?.squad?.maxPlayers ?? 16;
  // Só os titulares são comprados: os reservas não custam saldo, só precisam cumprir os requisitos do banco.
  const titularSlots = Object.values(need).reduce((a, n) => a + (n ?? 0), 0) || 11;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Crest crest={team.crest} size={64} />
        <Link to="/perfil" title="Editar camisa" className="transition-transform hover:-rotate-3 hover:scale-105"><Kit kit={team.kit} size={60} badge={team.crest?.initials} /></Link>
        <div className="flex-1"><h1 className="h-display text-4xl">{team.name}</h1>
          <p className="text-sm text-mute">{marketOpen ? (data.marketOpenUntil ? `Mercado reaberto para você até ${dt(data.marketOpenUntil)}` : `Mercado aberto${data.nextRodada?.lockAt ? ` · fecha ${dt(data.nextRodada.lockAt)}` : ''}`) : data.marketOpensAt ? `Mercado fechado · abre ${dt(data.marketOpensAt)}` : 'Mercado fechado — rodada em andamento'}</p></div>
        <div className="flex flex-wrap gap-2">
          <SellAllButton squad={squad} coach={data.coach} marketOpen={marketOpen} onDone={(t) => { toast.ok(t); reload(); }} onError={toast.err} />
          <Link to="/mercado" className="btn-primary">Ir ao mercado</Link>
        </div>
      </div>
      <PushBanner />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pontos totais" value={pts(team.totalPoints)} accent />
        <Stat label="Parcial da rodada" value={data.livePoints != null ? pts(data.livePoints) : '—'} />
        <Stat label="Saldo" value={cr(team.budget)} />
        <Stat label="Comprados" value={`${starters.length}/${titularSlots}`} />
      </div>
      {data.money && (
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Total valorizado" value={<span className="text-flood">{data.money.valorizado != null ? `+${cr(data.money.valorizado)}` : '—'}</span>}
            hint={data.money.rodada ? `Rodada ${data.money.rodada}${data.money.previa ? ' · prévia com a pontuação até agora' : ''}` : 'Sem rodada encerrada ainda'} />
          <Stat label="Total desvalorizado" value={<span className="text-coral">{data.money.desvalorizado != null ? `−${cr(Math.abs(data.money.desvalorizado))}` : '—'}</span>}
            hint={data.money.rodada ? 'Soma dos jogadores comprados que caíram de preço' : 'Sem rodada encerrada ainda'} />
          <Stat label={marketOpen ? 'Disponível no mercado' : 'Disponível no próximo mercado'} value={cr(data.money.disponivel)} accent
            hint={`Saldo ${cr(data.money.saldo)} + elenco ${cr(data.money.elenco)}${data.money.tecnico ? ` + técnico ${cr(data.money.tecnico)}` : ''}`} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0">
        <Section title="Sua escalação" kicker={`${starters.length}/${totalSlots || 11} titulares · ${benchIds.size}/5 reservas${saving ? ' · salvando…' : ''}`} action={
          <div className="flex gap-2">
            <span className="hidden self-center text-[11px] font-bold uppercase tracking-wide text-mute sm:inline">Sua formação</span>
            <select className="input w-28" aria-label="Sua formação" value={formation} disabled={!marketOpen} onChange={(e) => changeFormation(e.target.value)}>{Object.keys(formations).map((f) => <option key={f}>{f}</option>)}</select>
            <button className="btn-ghost" disabled={!marketOpen || !squad.length} onClick={autoFill}>Auto</button>
          </div>}>
          <p className="mb-3 text-xs text-mute">{marketOpen ? 'Toque numa vaga do campo ou da lista para escolher o jogador — do seu elenco ou direto do mercado. Tudo é salvo na hora.' : 'Mercado fechado: rodada em andamento.'}</p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] [&>*]:min-w-0">
            <LineupPitch kit={team.kit} need={need} starters={shownStarters} captain={captain}
              live={!marketOpen ? data.live : undefined} disabled={!marketOpen} onSlot={setSlot} />
            <SlotList slots={buildSlots(need, shownStarters)} bench={benchPlayers} captain={captain} luxury={luxury}
              info={!marketOpen && data.liveInfo && Object.keys(data.liveInfo).length ? data.liveInfo : undefined} notes={subNotes}
              disabled={!marketOpen} onSlot={setSlot} onLuxury={(l) => persist(formation, starters, captain, bench, true, l)}
              coach={data.coach} onCoach={() => setCoachOpen(true)} />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {ORDER.map((pos) => <Link key={pos} to={`/mercado?pos=${pos}`} title={`Ver ${pos} no mercado`} className={`chip ${countPos(pos) === (need[pos] ?? 0) ? 'bg-flood/15 text-flood' : 'bg-white/5 text-mute'}`}>{pos} {countPos(pos)}/{need[pos] ?? 0}{bench[pos] ? ' +R' : ''}</Link>)}
            <span className="chip bg-white/5 text-mute">Capitão ×{meta?.rules?.captainMultiplier ?? 2}: {captain ? byId.get(captain)?.name : NI}</span>
            {validation?.ok && <span className="chip bg-flood/15 text-flood">Escalação válida ✓</span>}
          </div>
          {validation && !validation.ok && starters.length > 0 && <ul className="mt-3 list-disc space-y-0.5 pl-5 text-sm text-coral">{validation.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </Section>
        {data.rodadaAoVivo && (
          <Section title="Pontuação da rodada" kicker={`Rodada ${data.rodadaAoVivo.rodada.number} em andamento`} action={
            <div role="tablist" className="flex rounded-full bg-white/5 p-1 text-xs font-semibold">
              {(['meu', 'todos'] as const).map((k) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1.5 ${tab === k ? 'bg-flood text-pitch-950' : 'text-mute'}`}>{k === 'meu' ? 'Meu time' : 'Todos os jogadores'}</button>
              ))}
            </div>}>
            {tab === 'meu'
              ? <RodadaScore view={data.rodadaAoVivo} live />
              : <RodadaPlayers rodada={data.rodadaAoVivo.rodada.number} mine={new Set((data.rodadaAoVivo.lineup?.players ?? []).map((e: any) => e.player))} tick={tick} />}
          </Section>
        )}
        <Section title="Fora da escalação" kicker={`${free.length} no elenco sem vaga`}>
          {!squad.length ? <Empty title="Elenco vazio">Toque numa vaga do campo para contratar, ou use o <Link to="/mercado" className="underline">mercado</Link>. Até {maxPlayers} jogadores (os reservas não contam nem custam saldo), no máximo {meta?.rules?.squad?.maxPerClub} por clube.</Empty> : (
            <div className="card divide-y divide-white/6">
              {ORDER.flatMap((pos) => free.filter((p) => p.position === pos)).map((p) => (
                <div key={p._id} className="flex items-center gap-3 px-3 py-2">
                  <Img src={p.photo} alt={p.name} className="h-9 w-9 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/jogador/${p._id}`} className="block truncate text-sm font-semibold hover:text-flood">{p.name}</Link>
                    <div className="flex items-center gap-1.5 text-[11px] text-mute"><PosChip pos={p.position} /><StatusChip status={p.status} note={p.statusNote} /><span className="truncate">{p.club?.shortName ?? p.club?.name}</span></div>
                  </div>
                  <div className="text-right text-xs"><div className="font-bold text-flood">{cr(p.price)}</div><div className="text-mute">méd. {pts(p.seasonStats?.avgPoints ?? 0)}</div></div>
                  <button className="btn-ghost px-2 py-1 text-xs" disabled={!marketOpen} onClick={() => sell(p._id)}>Vender</button>
                </div>
              ))}
              {!free.length && <p className="p-3 text-sm text-mute">Todo o elenco está no campo ou no banco.</p>}
            </div>
          )}
        </Section>
      </div>
      {slot && (
        <SlotPicker slot={slot} marketOpen={marketOpen} budget={team.budget} captain={captain} owned={owned}
          maxPrice={slot.bench ? maxStarterPrice(slot.pos) : undefined}
          bench={free.filter((p) => p.position === slot.pos).concat(slot.bench ? [] : squad.filter((p) => p.position === slot.pos && benchIds.has(p._id)))}
          onClose={() => setSlot(null)}
          onPlace={(p) => place(slot, p._id)}
          onRemove={() => remove(slot)}
          onCaptain={() => { persist(formation, starters, slot.player!._id); setSlot(null); }}
          onBuy={(p) => buyAndPlace(slot, p)} />
      )}
      {coachOpen && (
        <CoachPicker current={data.coach} budget={team.budget} marketOpen={marketOpen} onClose={() => setCoachOpen(false)}
          onHire={async (c) => {
            try { await api(`/team/coach/${c._id}`, { method: 'POST' }); toast.ok(`${c.name} é o seu técnico!`); setCoachOpen(false); reload(); } catch (e) { toast.err((e as Error).message); }
          }}
          onRelease={async () => {
            try { await api('/team/coach', { method: 'DELETE' }); toast.ok('Técnico dispensado.'); setCoachOpen(false); reload(); } catch (e) { toast.err((e as Error).message); }
          }} />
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
