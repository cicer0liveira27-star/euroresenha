import { useState } from 'react';
import { ScoutChips } from '../components/ScoutChips';
import { SCOUTS, sumBreakdowns } from '../lib/scouts';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { age, cr, dt, LEAGUE_NAME, money, NI, or, POS_LABEL, pts, STATUS_LABEL } from '../lib/format';
import { Empty, ErrorBox, Img, Loading, PosChip, Section, Stat, StatusChip } from '../components/ui';

export default function Jogador() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi(`/players/${id}`);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const { player: p, history } = data;
  const info: [string, unknown][] = [
    ['Nome completo', p.fullName], ['Nacionalidade', p.nationality], ['Idade', p.birthDate ? `${age(p.birthDate)} anos (${dt(p.birthDate, { day: '2-digit', month: '2-digit', year: 'numeric' })})` : null],
    ['Posição', p.position ? `${POS_LABEL[p.position]}${p.positionDetail ? ` · ${p.positionDetail}` : ''}` : null], ['Camisa', p.shirtNumber], ['Pé dominante', p.foot], ['Altura', p.height],
    ['Valor de mercado', p.marketValue?.value != null ? money(p.marketValue.value, p.marketValue.currency) : null], ['Liga', LEAGUE_NAME[p.leagueKey]], ['ID na fonte (Highlightly)', p.externalIds?.highlightly],
  ];
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-5">
        <figure className="shrink-0">
          <Img src={p.photo} alt={p.name} className="h-24 w-24 rounded-2xl object-cover object-top" />
          {p.photo && p.photoCredit && (
            <figcaption className="mt-1 max-w-[9rem] text-[10px] leading-tight text-mute">
              Foto: {p.photoSourceUrl ? <a href={p.photoSourceUrl} target="_blank" rel="noreferrer" className="underline">{p.photoCredit}</a> : p.photoCredit}
            </figcaption>
          )}
        </figure>
        <div className="flex-1">
          <h1 className="h-display text-4xl">{p.name}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-mute">
            <Img src={p.club?.crest} alt="" className="h-5 w-5 bg-transparent object-contain" fallback=" " />{p.club?.name ?? NI}
          </div>
          <div className="mt-2 flex gap-1.5"><PosChip pos={p.position} /><StatusChip status={p.status} note={p.statusNote} /></div>
          {p.statusNote && <p className="mt-1 text-xs text-mute">{p.statusNote}</p>}
        </div>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Preço" value={cr(p.price)} accent /><Stat label="Pontos" value={pts(p.seasonStats?.points)} /><Stat label="Média" value={pts(p.seasonStats?.avgPoints)} />
        <Stat label="Jogos" value={p.seasonStats?.games ?? 0} /><Stat label="Gols" value={p.seasonStats?.goals ?? 0} /><Stat label="Assist." value={p.seasonStats?.assists ?? 0} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Section title="Ficha" kicker="Dados da fonte">
          <dl className="card divide-y divide-white/6 text-sm">
            {info.map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-4 py-2"><dt className="text-mute">{k}</dt><dd className={`text-right ${v == null || v === '' ? 'text-mute italic' : ''}`}>{or(v)}</dd></div>)}
          </dl>
          <p className="mt-2 text-[11px] text-mute">Perfil atualizado em {p.profileSyncedAt ? dt(p.profileSyncedAt) : NI}.</p>
          {user?.role === 'admin' && <><StatusAdmin player={p} onSaved={reload} /><PositionAdmin player={p} onSaved={reload} /><PhotoAdmin player={p} onSaved={reload} /></>}
        </Section>
        <Section title="Desempenho por partida" kicker="Histórico">
          {!history.length ? <Empty title="Sem partidas registradas nesta temporada" /> : (
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">Rod.</th><th>Data</th><th>Partida</th><th>Min</th><th>Scouts</th><th className="pr-3 text-right">Pts</th></tr></thead>
                <tbody>{history.map((h: any) => (
                  <tr key={h._id} className="border-t border-white/6" title={(h.breakdown ?? []).map((b: any) => `${b.label}: ${b.points > 0 ? '+' : ''}${b.points}`).join('\n')}>
                    <td className="p-3">{h.rodada ?? '—'}</td><td>{dt(h.kickoff, { day: '2-digit', month: '2-digit' })}</td>
                    <td className="max-w-[220px] truncate">{h.match?.home?.shortName ?? h.match?.home?.name} {h.match?.score ? `${h.match.score.home}–${h.match.score.away}` : 'x'} {h.match?.away?.shortName ?? h.match?.away?.name}</td>
                    <td>{h.minutes}</td><td className="py-2"><ScoutChips scouts={sumBreakdowns([h.breakdown ?? []])} />{!h.breakdown?.length && <span className="text-xs text-mute">—</span>}</td>
                    <td className="h-display pr-3 text-right text-lg text-flood">{pts(h.points)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <SeasonScouts history={history} />
          <p className="mt-2 text-[11px] text-mute">Toque ou passe o mouse numa sigla para ver o nome do scout e quanto ele valeu. <Link to="/mercado" className="underline">Voltar ao mercado</Link></p>
        </Section>
      </div>
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = { highlightly: 'Highlightly', wikimedia: 'Wikimedia Commons (licença livre)', manual: 'definida pelo admin' };

/** Só para admin: colar a URL de uma foto que você tem direito de usar. Fica travada contra o sync. */
function PhotoAdmin({ player, onSaved }: { player: any; onSaved: () => void }) {
  const [url, setUrl] = useState(player.photoSource === 'manual' ? player.photo ?? '' : '');
  const [credit, setCredit] = useState(player.photoSource === 'manual' ? player.photoCredit ?? '' : '');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (u: string | null) => {
    setBusy(true); setMsg(null);
    try {
      await api(`/admin/players/${player._id}/foto`, { method: 'PUT', body: { url: u, credit: u ? credit : undefined } });
      setMsg(u ? 'Foto salva.' : 'Foto removida; a busca automática tenta de novo.');
      if (!u) { setUrl(''); setCredit(''); }
      onSaved();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card mt-4 space-y-2 p-4 text-sm">
      <p className="text-[11px] uppercase tracking-wide text-mute">Admin · Foto do jogador</p>
      <p className="text-xs text-mute">Origem atual: {player.photo ? SOURCE_LABEL[player.photoSource] ?? 'fonte de dados' : 'sem foto (mostra iniciais)'}</p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… (imagem que você tem direito de usar)" className="input w-full" />
      <input value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="Crédito (ex.: Foto: Clube X / autor · licença)" className="input w-full" maxLength={200} />
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy || !url.trim()} onClick={() => save(url.trim())}>Salvar foto</button>
        {player.photo && <button className="btn-ghost" disabled={busy} onClick={() => save(null)}>Remover</button>}
      </div>
      {msg && <p className="text-xs text-mute">{msg}</p>}
      <p className="text-[11px] text-mute">A foto manual não é sobrescrita pelas sincronizações.</p>
    </div>
  );
}

/** Só para admin: corrigir a posição. Fica travada contra o sync até clicar em "Usar a da fonte". */
function PositionAdmin({ player, onSaved }: { player: any; onSaved: () => void }) {
  const [pos, setPos] = useState<string>(player.position ?? 'MEI');
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (position: string | null) => {
    setMsg(null);
    try {
      await api(`/admin/players/${player._id}/posicao`, { method: 'PUT', body: { position } });
      setMsg(position ? 'Posição salva e travada.' : 'Destravada: o próximo sync de perfis busca a posição na fonte.');
      onSaved();
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="card mt-4 space-y-2 p-4 text-sm">
      <p className="text-[11px] uppercase tracking-wide text-mute">Admin · Posição</p>
      <p className="text-xs text-mute">
        {player.positionLocked ? 'Definida pelo admin.' : player.positionDetail ? `Fonte: ${player.positionDetail}.` : 'Ainda não conferida no Wikidata.'}
      </p>
      <div className="flex gap-2">
        <select value={pos} onChange={(e) => setPos(e.target.value)} className="input w-auto">
          {['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'].map((k) => <option key={k} value={k}>{POS_LABEL[k] ?? k}</option>)}
        </select>
        <button className="btn-primary" onClick={() => save(pos)}>Salvar</button>
        {player.positionLocked && <button className="btn-ghost" onClick={() => save(null)}>Usar a da fonte</button>}
      </div>
      {msg && <p className="text-xs text-mute">{msg}</p>}
      <p className="text-[11px] text-mute">Escalações já salvas continuam válidas; a nova posição vale para as próximas trocas.</p>
    </div>
  );
}

/** Só para admin: marcar lesionado/suspenso/ativo. Trava contra o sync; com data de retorno volta a ativo sozinho. */
function StatusAdmin({ player, onSaved }: { player: any; onSaved: () => void }) {
  const [status, setStatus] = useState<string>(player.status === 'nao_informado' ? 'lesionado' : player.status ?? 'lesionado');
  const [note, setNote] = useState('');
  const [until, setUntil] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (st: string | null) => {
    setMsg(null);
    try {
      await api(`/admin/players/${player._id}/status`, { method: 'PUT', body: { status: st, note: note || undefined, until: until || undefined } });
      setMsg(st ? 'Status salvo e travado.' : 'Destravado: o próximo perfil da fonte decide.');
      onSaved();
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="card mt-4 space-y-2 p-4 text-sm">
      <p className="text-[11px] uppercase tracking-wide text-mute">Admin · Status</p>
      <p className="text-xs text-mute">Atual: {STATUS_LABEL[player.status] ?? player.status}{player.statusLocked ? ' (definido pelo admin)' : ' (da fonte)'}{player.statusNote ? ` — ${player.statusNote}` : ''}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input" aria-label="Status">
          {['ativo', 'lesionado', 'suspenso', 'indisponivel'].map((k) => <option key={k} value={k}>{STATUS_LABEL[k] ?? k}</option>)}
        </select>
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="input" aria-label="Retorno previsto" title="Retorno previsto (opcional)" />
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Motivo (ex.: lesão muscular, cartão vermelho)" className="input" maxLength={200} />
      <div className="flex gap-2">
        <button className="btn-primary" onClick={() => save(status)}>Salvar</button>
        {player.statusLocked && <button className="btn-ghost" onClick={() => save(null)}>Usar o da fonte</button>}
      </div>
      {msg && <p className="text-xs text-mute">{msg}</p>}
      <p className="text-[11px] text-mute">Com data de retorno, o jogador volta a "ativo" sozinho no dia seguinte.</p>
    </div>
  );
}

/** Todos os scouts da temporada: quantidade e pontos de cada um. */
function SeasonScouts({ history }: { history: any[] }) {
  const total = sumBreakdowns(history.map((h) => h.breakdown ?? []));
  const list = SCOUTS.filter((s) => total[s.key]?.qty);
  if (!list.length) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mute">Scouts na temporada</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {list.map((s) => {
          const v = total[s.key];
          return (
            <div key={s.key} className="card flex items-center gap-3 px-3 py-2">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-black ${v.points >= 0 ? 'bg-flood/15 text-flood' : 'bg-coral/15 text-coral'}`}>{s.abbr}</span>
              <div className="min-w-0">
                <div className="truncate text-xs text-mute">{s.label}</div>
                <div className="text-sm font-bold">{v.qty.toLocaleString('pt-BR')} <span className={`text-xs font-semibold ${v.points >= 0 ? 'text-flood' : 'text-coral'}`}>({v.points > 0 ? '+' : ''}{v.points.toLocaleString('pt-BR')} pts)</span></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
