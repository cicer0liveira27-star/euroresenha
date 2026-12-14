import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { useApi, useToast } from '../lib/hooks';
import { dt, NI, pts } from '../lib/format';
import { Empty, ErrorBox, Loading, Section, Stat, Toast } from '../components/ui';

const TABS = ['Sincronização', 'Logs e erros', 'Pontuação', 'Regras do jogo', 'Clubes', 'Usuários'] as const;
const POS = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'] as const;

export default function Admin() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Sincronização');
  return (
    <div>
      <h1 className="h-display mb-4 text-4xl">Painel administrativo</h1>
      <div className="mb-6 flex gap-2 overflow-x-auto pb-1">{TABS.map((t) => <button key={t} className={tab === t ? 'btn-primary shrink-0' : 'btn-ghost shrink-0'} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'Sincronização' && <SyncTab />}
      {tab === 'Logs e erros' && <LogsTab />}
      {tab === 'Pontuação' && <ScoringTab />}
      {tab === 'Regras do jogo' && <RulesTab />}
      {tab === 'Clubes' && <ClubsTab />}
      {tab === 'Usuários' && <UsersTab />}
    </div>
  );
}

const OPS = [
  { op: 'calendario', title: '1. Calendário e clubes', desc: 'football-data.org: clubes, ELENCOS COMPLETOS (todo jogador inscrito entra no mercado, mesmo sem ter jogado) e partidas das 5 ligas (10 req, ~1 min por causa do limite de 10/min).' },
  { op: 'partidas-estatisticas', title: '2. Partidas na Highlightly', desc: 'Liga os jogos à Highlightly para buscar estatísticas (~5 req por liga).' },
  { op: 'estatisticas', title: '3. Estatísticas e jogadores', desc: 'Box-score das partidas encerradas: cria/atualiza jogadores, clubes atuais e pontos (2 req por partida).', max: true },
  { op: 'perfis', title: '4. Perfis dos jogadores', desc: 'Nascimento, nacionalidade, pé, altura, posição detalhada, valor de mercado, lesões e saída das 5 ligas (1 req por jogador).', max: true },
  { op: 'posicoes', title: '4b. Corrigir posições (lateral x zagueiro)', desc: 'A súmula só informa "Defensor"/"Meio-campista". Busca o perfil (1 req por jogador) de quem ainda tem só a posição genérica, começando pelos mais caros.', max: true },
  { op: 'posicoes-wikidata', title: '4c. Posições pelo Wikidata (grátis)', desc: 'Confere a posição de todos os jogadores na "posição em campo" do Wikidata (a base do Wikipédia, que o Google mostra). Tem prioridade sobre as outras fontes; só a posição travada pelo admin passa por cima. Roda sozinho em lotes enquanto o site recebe visitas.', max: true },
  { op: 'fotos', title: '5. Fotos (Wikimedia Commons)', desc: 'Busca no Wikidata/Commons fotos com licença livre (CC0, CC BY, CC BY-SA, domínio público) para quem está sem foto, com crédito do autor. Não usa a cota da Highlightly.', max: true },
  { op: 'rotina', title: 'Rotina completa (automática)', desc: 'Executa 1→5 dentro do limite diário. Roda sozinha todo dia às 03:10 (Brasília) com AUTO_SYNC=true.' },
];

function SyncTab() {
  const { data, error, reload } = useApi('/admin/status');
  const toast = useToast();
  const [max, setMax] = useState<Record<string, number>>({ estatisticas: 20, perfis: 20, posicoes: 50, 'posicoes-wikidata': 100, fotos: 60 });
  const [mapId, setMapId] = useState<Record<string, string>>({});
  useEffect(() => { const t = setInterval(reload, 5000); return () => clearInterval(t); }, [reload]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const hl = data.providers.highlightly;
  const start = async (op: string) => { try { await api(`/admin/sync/${op}`, { method: 'POST', body: { max: max[op] } }); toast.ok('Sincronização iniciada. Acompanhe nos logs.'); reload(); } catch (e) { toast.err((e as Error).message); } };
  return (
    <div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Highlightly hoje" value={`${hl.usedToday}/${hl.dailyLimit}`} accent={hl.usedToday < hl.dailyLimit} />
        <Stat label="Jogadores ativos" value={data.counts.activePlayers} />
        <Stat label="Partidas sem estatística" value={data.counts.pendingStats} />
        <Stat label="Sem perfil" value={data.counts.playersWithoutProfile} />
      </div>
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <div className={`card p-4 ${data.providers.footballData.configured ? '' : 'border-coral/40'}`}><b>football-data.org</b> — {data.providers.footballData.configured ? `chave configurada · ${data.providers.footballData.perMinute} req/min` : 'FOOTBALL_DATA_API_KEY ausente no .env'}</div>
        <div className={`card p-4 ${hl.configured ? '' : 'border-coral/40'}`}><b>Highlightly</b> — {hl.configured ? `chave configurada · ${hl.baseUrl}` : 'HIGHLIGHTLY_API_KEY ausente no .env'}</div>
      </div>
      {data.running && <div className="card mb-4 border-flood/40 p-3 text-sm">⏳ Em andamento: <b>{data.running}</b></div>}
      <Section title="Operações" kicker="Manual">
        <div className="grid gap-3 md:grid-cols-2">{OPS.map((o) => (
          <div key={o.op} className="card flex flex-col gap-3 p-4">
            <div><div className="font-semibold">{o.title}</div><p className="text-sm text-mute">{o.desc}</p></div>
            <div className="mt-auto flex items-center gap-2">
              {o.max && <><label className="text-xs text-mute">máx.</label><input type="number" min={1} max={200} className="input w-20" value={max[o.op]} onChange={(e) => setMax({ ...max, [o.op]: Number(e.target.value) })} /></>}
              <button className="btn-primary ml-auto" disabled={!!data.running} onClick={() => start(o.op)}>Executar</button>
            </div>
          </div>
        ))}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={async () => { await api('/admin/rodadas/rebuild', { method: 'POST' }); toast.ok('Rodadas recalculadas.'); }}>Recalcular rodadas</button>
          <button className="btn-ghost" onClick={async () => { await api('/admin/rodadas/process', { method: 'POST' }); toast.ok('Rodadas processadas.'); }}>Fechar/pontuar rodadas agora</button>
        </div>
      </Section>
      <RodadaLock onDone={(t) => toast.ok(t)} onError={(t) => toast.err(t)} />
      <MarketOpening onDone={(t) => toast.ok(t)} onError={(t) => toast.err(t)} />
      <Section title="Por liga" kicker="Cobertura">
        <div className="card overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">Liga</th><th>Clubes</th><th>Jogadores</th><th>Partidas</th><th>Ligadas à Highlightly</th><th>ID Highlightly</th></tr></thead>
          <tbody>{data.byLeague.map((l: any) => (
            <tr key={l.key} className="border-t border-white/6"><td className="p-3 font-semibold">{l.name}</td><td>{l.clubs}</td><td>{l.players}</td><td>{l.matches}</td><td>{l.linked}</td>
              <td><div className="flex items-center gap-1"><input className="input w-24 py-1" placeholder={l.highlightlyLeagueId ?? 'auto'} value={mapId[l.key] ?? ''} onChange={(e) => setMapId({ ...mapId, [l.key]: e.target.value })} />
                <button className="btn-ghost px-2 py-1 text-xs" disabled={!mapId[l.key]} onClick={async () => { await api('/admin/provider-map', { method: 'PUT', body: { key: l.key, externalId: Number(mapId[l.key]) } }); toast.ok('ID salvo.'); reload(); }}>ok</button></div></td></tr>
          ))}</tbody>
        </table></div>
        <p className="mt-2 text-xs text-mute">O ID de cada liga na Highlightly é descoberto automaticamente. Só preencha se a descoberta falhar (veja Logs).</p>
      </Section>
      <Toast msg={toast.msg} />
    </div>
  );
}

function LogsTab() {
  const [onlyErr, setOnlyErr] = useState(false);
  const { data, loading } = useApi<any[]>('/admin/logs', { errors: onlyErr ? 1 : undefined });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Section title="Histórico de sincronização" action={<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyErr} onChange={(e) => setOnlyErr(e.target.checked)} />Só com erros</label>}>
      {loading ? <Loading /> : !data?.length ? <Empty title="Nenhuma execução ainda" /> : (
        <div className="card divide-y divide-white/6">{data.map((l) => (
          <div key={l._id} className="px-4 py-3 text-sm">
            <button className="flex w-full flex-wrap items-center gap-3 text-left" onClick={() => setOpen(open === l._id ? null : l._id)}>
              <span className={`chip ${l.status === 'ok' ? 'bg-flood/15 text-flood' : l.status === 'rodando' ? 'bg-sky/15 text-sky' : l.status === 'parcial' ? 'bg-amber-400/15 text-amber-300' : 'bg-coral/15 text-coral'}`}>{l.status}</span>
              <b>{l.operation}</b><span className="text-mute">{l.provider} · {l.trigger}</span><span className="text-mute">{dt(l.createdAt)}</span>
              <span className="ml-auto text-mute">{l.requests} req · {l.errors?.length ?? 0} erro(s)</span>
            </button>
            {open === l._id && (
              <div className="mt-2 space-y-2 text-xs">
                {l.message && <p className="text-coral">{l.message}</p>}
                <pre className="overflow-x-auto rounded-lg bg-pitch-950 p-3 text-mute">{JSON.stringify(l.summary ?? {}, null, 2)}</pre>
                {(l.errors ?? []).map((e: any, i: number) => <p key={i} className="text-coral">• {e.context ? `[${e.context}] ` : ''}{e.message}</p>)}
              </div>
            )}
          </div>
        ))}</div>
      )}
    </Section>
  );
}

function ScoringTab() {
  const { data, reload } = useApi('/admin/config');
  const [rules, setRules] = useState<any[]>([]);
  const toast = useToast();
  useEffect(() => { if (data) setRules(data.scoring); }, [data]);
  if (!data) return <Loading />;
  const upd = (i: number, patch: any) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async (rescore: boolean) => {
    try {
      await api('/admin/config', { method: 'PUT', body: { scoring: rules } });
      if (rescore) { const r = await api('/admin/rescore', { method: 'POST' }); toast.ok(`Regras salvas e ${r.rescored} estatísticas recalculadas.`); } else toast.ok('Regras salvas (valem para as próximas partidas).');
      reload();
    } catch (e) { toast.err((e as Error).message); }
  };
  return (
    <Section title="Regras de pontuação" kicker="Valores padrão = Fantasy Premier League" action={<div className="flex gap-2"><button className="btn-ghost" onClick={() => save(false)}>Salvar</button><button className="btn-primary" onClick={() => save(true)}>Salvar e recalcular tudo</button></div>}>
      <div className="card overflow-x-auto"><table className="w-full min-w-[860px] text-sm">
        <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">Ativa</th><th>Evento</th><th>Pontos</th>{POS.map((p) => <th key={p}>{p}</th>)}<th>A cada</th><th>Mínimo (ZAG/LAT/MEI/ATA)</th></tr></thead>
        <tbody>{rules.map((r, i) => (
          <tr key={r.key} className="border-t border-white/6 align-top">
            <td className="p-3"><input type="checkbox" checked={r.enabled} onChange={(e) => upd(i, { enabled: e.target.checked })} /></td>
            <td className="py-2 pr-3"><div className="font-semibold">{r.label}</div>{r.note && <div className="text-[11px] text-mute">{r.note}</div>}</td>
            <td className="py-2"><input type="number" step="0.5" className="input w-20 py-1" value={r.points} onChange={(e) => upd(i, { points: Number(e.target.value) })} /></td>
            {POS.map((p) => (
              <td key={p} className="py-2"><input type="number" step="0.5" className="input w-16 py-1" placeholder="—" value={r.byPosition?.[p] ?? ''} onChange={(e) => {
                const bp = { ...(r.byPosition ?? {}) };
                e.target.value === '' ? delete bp[p] : (bp[p] = Number(e.target.value));
                upd(i, { byPosition: Object.keys(bp).length ? bp : undefined });
              }} /></td>
            ))}
            <td className="py-2">{r.per !== undefined && <input type="number" min={1} className="input w-16 py-1" value={r.per} onChange={(e) => upd(i, { per: Number(e.target.value) })} />}</td>
            <td className="py-2">{r.threshold && <div className="flex gap-1">{(['ZAG', 'LAT', 'MEI', 'ATA'] as const).map((p) => <input key={p} type="number" min={1} className="input w-14 py-1" value={r.threshold[p] ?? ''} onChange={(e) => upd(i, { threshold: { ...r.threshold, [p]: Number(e.target.value) } })} />)}</div>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <p className="mt-2 text-xs text-mute">Colunas por posição sobrepõem o valor geral. Eventos que a fonte não informa (ex.: pênalti defendido) nunca pontuam, para não simular dados.</p>
      <Toast msg={toast.msg} />
    </Section>
  );
}

function RulesTab() {
  const { data, reload } = useApi('/admin/config');
  const [cfg, setCfg] = useState<any>(null);
  const toast = useToast();
  useEffect(() => { if (data) setCfg(structuredClone(data)); }, [data]);
  if (!cfg) return <Loading />;
  const num = (v: string) => Number(v);
  const save = async () => {
    try {
      const r = await api('/admin/config', { method: 'PUT', body: { initialBudget: cfg.initialBudget, captainMultiplier: cfg.captainMultiplier, squad: cfg.squad, pricing: cfg.pricing, formations: cfg.formations } });
      const a = r.applied ?? {};
      const parts = [
        a.orcamento && `saldo de ${a.orcamento.ajustados} time(s) refeito com o orçamento de ${a.orcamento.orcamentoInicial} CR`,
        a.precos && `${a.precos.initial} preço(s) inicial(is) recalculado(s), ${a.precos.clamped} ajustado(s) aos limites`,
        a.formacoes?.timesAjustados && `${a.formacoes.timesAjustados} time(s) passaram para a formação ${a.formacoes.para}`,
        a.elencoAcimaDoLimite && `${a.elencoAcimaDoLimite} time(s) com elenco acima do novo limite (precisam vender)`,
      ].filter(Boolean);
      toast.ok(parts.length ? `Regras salvas: ${parts.join('; ')}.` : 'Regras salvas.');
      reload();
    } catch (e) { toast.err((e as Error).message); }
  };
  return (
    <div>
      <Section title="Mercado e elenco" action={<button className="btn-primary" onClick={save}>Salvar</button>}>
        <div className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><label className="label">Orçamento inicial (CR)</label><input type="number" className="input" value={cfg.initialBudget} onChange={(e) => setCfg({ ...cfg, initialBudget: num(e.target.value) })} /></div>
          <div><label className="label">Multiplicador do capitão</label><input type="number" step="0.5" className="input" value={cfg.captainMultiplier} onChange={(e) => setCfg({ ...cfg, captainMultiplier: num(e.target.value) })} /></div>
          <div><label className="label">Máx. no elenco</label><input type="number" className="input" value={cfg.squad.maxPlayers} onChange={(e) => setCfg({ ...cfg, squad: { ...cfg.squad, maxPlayers: num(e.target.value) } })} /></div>
          <div><label className="label">Máx. por clube</label><input type="number" className="input" value={cfg.squad.maxPerClub} onChange={(e) => setCfg({ ...cfg, squad: { ...cfg.squad, maxPerClub: num(e.target.value) } })} /></div>
          {POS.map((p) => <div key={p}><label className="label">Limite {p}</label><input type="number" className="input" value={cfg.squad.limits[p]} onChange={(e) => setCfg({ ...cfg, squad: { ...cfg.squad, limits: { ...cfg.squad.limits, [p]: num(e.target.value) } } })} /></div>)}
        </div>
      </Section>
      <Section title="Preços (CR)" kicker="Moeda fictícia do jogo">
        <div className="card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
          {POS.map((p) => <div key={p}><label className="label">Base {p}</label><input type="number" step="0.5" className="input" value={cfg.pricing.base[p]} onChange={(e) => setCfg({ ...cfg, pricing: { ...cfg.pricing, base: { ...cfg.pricing.base, [p]: num(e.target.value) } } })} /></div>)}
          {[['perAvgPoint', 'CR por ponto de média'], ['min', 'Preço mínimo'], ['max', 'Preço máximo'], ['maxChangePerRound', 'Variação máx./rodada'], ['changePerPointAboveAvg', 'CR por ponto acima da média']].map(([k, l]) => (
            <div key={k}><label className="label">{l}</label><input type="number" step="0.1" className="input" value={cfg.pricing[k]} onChange={(e) => setCfg({ ...cfg, pricing: { ...cfg.pricing, [k]: num(e.target.value) } })} /></div>
          ))}
        </div>
      </Section>
      <Section title="Formações">
        <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">Formação</th>{POS.map((p) => <th key={p}>{p}</th>)}</tr></thead>
          <tbody>{Object.entries(cfg.formations).map(([name, f]: any) => (
            <tr key={name} className="border-t border-white/6"><td className="p-3 font-semibold">{name}</td>{POS.map((p) => <td key={p}><input type="number" min={0} className="input w-16 py-1" value={f[p]} onChange={(e) => setCfg({ ...cfg, formations: { ...cfg.formations, [name]: { ...f, [p]: num(e.target.value) } } })} /></td>)}</tr>
          ))}</tbody></table></div>
      </Section>
      <Toast msg={toast.msg} />
    </div>
  );
}

function ClubsTab() {
  const { data, reload } = useApi('/admin/status');
  const { data: clubs } = useApi<any[]>('/clubs');
  const [into, setInto] = useState<Record<string, string>>({});
  const toast = useToast();
  if (!data) return <Loading />;
  return (
    <Section title="Clubes para revisar" kicker="Possíveis duplicados entre fontes">
      {!data.clubsToReview.length ? <Empty title="Nada para revisar">Todos os clubes foram vinculados automaticamente entre football-data.org e Highlightly.</Empty> : (
        <div className="card divide-y divide-white/6">{data.clubsToReview.map((c: any) => (
          <div key={c._id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
            <div className="flex-1"><b>{c.name}</b> <span className="text-mute">({c.leagueKey} · fd:{c.externalIds?.footballData ?? NI} · hl:{c.externalIds?.highlightly ?? NI})</span></div>
            <select className="input w-56" value={into[c._id] ?? ''} onChange={(e) => setInto({ ...into, [c._id]: e.target.value })}>
              <option value="">Unir com…</option>{(clubs ?? []).filter((x) => x.leagueKey === c.leagueKey && x._id !== c._id).map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
            </select>
            <button className="btn-primary" disabled={!into[c._id]} onClick={async () => { await api(`/admin/clubs/${c._id}/merge`, { method: 'POST', body: { intoId: into[c._id] } }); toast.ok('Clubes unidos.'); reload(); }}>Unir</button>
            <button className="btn-ghost" onClick={async () => { await api(`/admin/clubs/${c._id}/reviewed`, { method: 'POST' }); reload(); }}>É outro clube</button>
          </div>
        ))}</div>
      )}
      <Toast msg={toast.msg} />
    </Section>
  );
}

function UsersTab() {
  const { data, reload } = useApi<any[]>('/admin/users');
  const toast = useToast();
  if (!data) return <Loading />;
  return (
    <Section title="Usuários" kicker={`${data.length} cadastrados`}>
      <div className="card divide-y divide-white/6">{data.map((u) => (
        <div key={u._id} className="flex items-center gap-3 px-4 py-2 text-sm">
          <div className="flex-1"><b>{u.name}</b> <span className="text-mute">{u.email}</span></div>
          <span className="text-xs text-mute">{dt(u.createdAt, { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>
          <select className="input w-28 py-1" value={u.role} onChange={async (e) => { try { await api(`/admin/users/${u._id}`, { method: 'PATCH', body: { role: e.target.value } }); reload(); } catch (err) { toast.err((err as Error).message); } }}>
            <option value="user">usuário</option><option value="admin">admin</option>
          </select>
        </div>
      ))}</div>
      <Toast msg={toast.msg} />
    </Section>
  );
}

/** Horário de fechamento do mercado de uma rodada (horário de Brasília). */
function RodadaLock({ onDone, onError }: { onDone: (t: string) => void; onError: (t: string) => void }) {
  const { data: rodadas, reload } = useApi<any[]>('/rodadas');
  const [n, setN] = useState('');
  const [when, setWhen] = useState('');
  const editable = (rodadas ?? []).filter((r) => r.status !== 'pontuada');
  const save = async () => {
    try {
      // campo datetime-local = horário de Brasília (UTC−3, sem horário de verão)
      const r = await api(`/admin/rodadas/${n}/fechamento`, { method: 'PUT', body: { lockAt: `${when}:00-03:00` } });
      onDone(`Rodada ${r.number}: mercado fecha ${dt(r.lockAt)}${r.reopened ? ' — mercado reaberto' : ''}.`);
      reload();
    } catch (e) { onError((e as Error).message); }
  };
  return (
    <Section title="Fechamento do mercado" kicker="Por rodada · horário de Brasília">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Rodada</label>
          <select className="input w-56" value={n} onChange={(e) => setN(e.target.value)}>
            <option value="">Escolha…</option>
            {editable.map((r) => <option key={r.number} value={r.number}>{`Rodada ${r.number} · fecha ${dt(r.lockAt)}${r.manual ? ' (manual)' : ''}`}</option>)}
          </select></div>
        <div><label className="label">Fecha em</label><input type="datetime-local" className="input w-56" value={when} onChange={(e) => setWhen(e.target.value)} /></div>
        <button className="btn-primary" disabled={!n || !when} onClick={save}>Salvar</button>
        <p className="w-full text-xs text-mute">A rodada passa a contar pontos a partir desse horário. Se o horário ainda não chegou, o mercado reabre e as escalações congeladas dessa rodada são descartadas.</p>
      </div>
    </Section>
  );
}

/** Horário de agora em Brasília no formato do campo datetime-local (UTC−3, sem horário de verão). */
const nowBrasilia = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 16);

function MarketOpening({ onDone, onError }: { onDone: (t: string) => void; onError: (t: string) => void }) {
  const { data: rodadas, reload } = useApi<any[]>('/rodadas');
  const [n, setN] = useState('');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const running = (rodadas ?? []).filter((r) => r.status === 'fechada');
  useEffect(() => { if (!n && running.length === 1) setN(String(running[0].number)); }, [n, running]);
  const save = async (force = false): Promise<void> => {
    setBusy(true);
    try {
      const r = await api(`/admin/rodadas/${n}/abertura`, { method: 'PUT', body: { openAt: `${when}:00-03:00`, force } });
      const champ = r.champions?.length ? ` Campeão: ${r.champions.map((c: any) => c.name).join(', ')} (${pts(r.champions[0].points)} pts).` : '';
      onDone(r.status === 'pontuada' ? `Rodada ${r.number} encerrada e mercado aberto.${champ}` : `Rodada ${r.number}: encerra e o mercado abre ${dt(r.marketOpensAt)}.`);
      setN(''); setWhen('');
      reload();
    } catch (e) {
      // jogos depois do horário ou sem estatística: o servidor pede confirmação
      if (e instanceof ApiError && e.status === 409 && !force && window.confirm(e.message)) return save(true);
      onError((e as Error).message);
    } finally { setBusy(false); }
  };
  return (
    <Section title="Abertura do mercado" kicker="Encerra a rodada · horário de Brasília">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div><label className="label">Rodada em andamento</label>
          <select className="input w-56" value={n} onChange={(e) => setN(e.target.value)}>
            <option value="">{running.length ? 'Escolha…' : 'Nenhuma rodada em andamento'}</option>
            {running.map((r) => <option key={r.number} value={r.number}>{`Rodada ${r.number} · termina ${dt(r.end)}${r.marketOpensAt ? ` · abre ${dt(r.marketOpensAt)}` : ''}`}</option>)}
          </select></div>
        <div><label className="label">Mercado abre em</label>
          <div className="flex gap-2"><input type="datetime-local" className="input w-56" value={when} onChange={(e) => setWhen(e.target.value)} />
            <button className="btn-ghost" type="button" onClick={() => setWhen(nowBrasilia())}>Agora</button></div></div>
        <button className="btn-primary" disabled={!n || !when || busy} onClick={() => save()}>Abrir mercado</button>
        <p className="w-full text-xs text-mute">A rodada termina nesse horário: pontuação final, valorização dos jogadores e o campeão da rodada recebe a notificação e a animação de parabéns. Até lá o mercado continua fechado. Jogos da rodada depois desse horário não contam pontos (o painel pede confirmação se houver).</p>
      </div>
    </Section>
  );
}
