import { Link, useParams } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { age, cr, dt, LEAGUE_NAME, money, NI, or, POS_LABEL, pts } from '../lib/format';
import { Empty, ErrorBox, Img, Loading, PosChip, Section, Stat, StatusChip } from '../components/ui';

export default function Jogador() {
  const { id } = useParams();
  const { data, loading, error } = useApi(`/players/${id}`);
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
        <Img src={p.photo} alt={p.name} className="h-24 w-24 rounded-2xl" />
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
        </Section>
        <Section title="Desempenho por partida" kicker="Histórico">
          {!history.length ? <Empty title="Sem partidas registradas nesta temporada" /> : (
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-[11px] uppercase text-mute"><tr><th className="p-3">Rod.</th><th>Data</th><th>Partida</th><th>Min</th><th>G</th><th>A</th><th>CA</th><th>CV</th><th className="pr-3 text-right">Pts</th></tr></thead>
                <tbody>{history.map((h: any) => (
                  <tr key={h._id} className="border-t border-white/6" title={(h.breakdown ?? []).map((b: any) => `${b.label}: ${b.points > 0 ? '+' : ''}${b.points}`).join('\n')}>
                    <td className="p-3">{h.rodada ?? '—'}</td><td>{dt(h.kickoff, { day: '2-digit', month: '2-digit' })}</td>
                    <td className="max-w-[220px] truncate">{h.match?.home?.shortName ?? h.match?.home?.name} {h.match?.score ? `${h.match.score.home}–${h.match.score.away}` : 'x'} {h.match?.away?.shortName ?? h.match?.away?.name}</td>
                    <td>{h.minutes}</td><td>{h.goals}</td><td>{h.assists}</td><td>{h.yellow}</td><td>{h.red}</td>
                    <td className="h-display pr-3 text-right text-lg text-flood">{pts(h.points)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-[11px] text-mute">Passe o mouse numa linha para ver o detalhamento da pontuação. <Link to="/mercado" className="underline">Voltar ao mercado</Link></p>
        </Section>
      </div>
    </div>
  );
}
