import { Link } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { cr, dt, LEAGUE_FLAG, NI, pts, time } from '../lib/format';
import { Crest, Empty, Img, Loading, Section, Stat } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';

export default function Dashboard() {
  const { data: meta } = useApi('/meta');
  const { data: mine, loading } = useApi('/team');
  const now = new Date();
  const { data: next } = useApi('/matches', { from: now.toISOString(), limit: 8, status: 'agendado' });
  const { data: last } = useApi('/matches', { status: 'encerrado', limit: 8, order: 'desc' });
  const { data: top } = useApi('/players', { sort: '-points', limit: 4 });
  const team = mine?.team;
  const empty = meta && meta.counts.players === 0;
  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-flood">Temporada {meta?.season ?? '2026/2027'}</div>
          <h1 className="h-display text-4xl md:text-5xl">{team ? team.name : 'Bem-vindo ao EuroResenha'}</h1>
          <p className="mt-1 text-sm text-mute">
            {meta?.currentRodada ? `Rodada ${meta.currentRodada.number} · ${dt(meta.currentRodada.start, { day: '2-digit', month: 'short' })} a ${dt(meta.currentRodada.end, { day: '2-digit', month: 'short' })}` : 'Rodadas aparecem após a primeira sincronização do calendário.'}
            {meta?.nextRodada?.lockAt && ` · mercado fecha ${dt(meta.nextRodada.lockAt)}`}
          </p>
        </div>
        {team && <Crest crest={team.crest} size={64} />}
      </div>

      {empty && (
        <div className="mb-8"><Empty title="Ainda não há jogadores importados">Um administrador precisa rodar a sincronização em <b>Admin → Sincronização</b>. Os dados vêm das fontes reais — nada é inventado.</Empty></div>
      )}

      {loading ? <Loading /> : !team ? (
        <div className="card mb-8 flex flex-wrap items-center justify-between gap-4 p-6">
          <div><div className="h-display text-2xl">Monte seu time</div><p className="text-sm text-mute">Você começa com {cr(meta?.rules?.initialBudget)} para contratar até {meta?.rules?.squad?.maxPlayers} jogadores.</p></div>
          <Link to="/meu-time" className="btn-primary">Criar meu time</Link>
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Pontos totais" value={pts(team.totalPoints)} accent />
          <Stat label="Rodada atual" value={mine.livePoints != null ? pts(mine.livePoints) : '—'} />
          <Stat label="Saldo" value={cr(team.budget)} />
          <Stat label="Elenco" value={`${team.squad.length}/${meta?.rules?.squad?.maxPlayers ?? 15}`} />
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Próximas partidas" kicker="Calendário" action={<Link to="/calendario" className="text-sm text-mute hover:text-flood">Ver tudo →</Link>}>
          <MatchList items={next} empty="Sem partidas agendadas sincronizadas." />
        </Section>
        <Section title="Últimos resultados" kicker="Encerradas" action={<Link to="/calendario?status=encerrado" className="text-sm text-mute hover:text-flood">Ver tudo →</Link>}>
          <MatchList items={last} empty="Nenhum resultado sincronizado." />
        </Section>
      </div>

      <Section title="Destaques da temporada" kicker="Mais pontos" action={<Link to="/mercado" className="text-sm text-mute hover:text-flood">Mercado →</Link>}>
        {top?.items?.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{top.items.map((p: any) => <PlayerCard key={p._id} p={p} />)}</div> : <Empty title="Sem estatísticas ainda" />}
      </Section>
      <p className="text-xs text-mute">Última atualização do calendário: {meta?.lastCalendarSync ? dt(meta.lastCalendarSync) : NI} · estatísticas: {meta?.lastStatsSync ? dt(meta.lastStatsSync) : NI}</p>
    </div>
  );
}

export function MatchList({ items, empty }: { items: any[] | null; empty: string }) {
  if (!items) return <Loading />;
  if (!items.length) return <Empty title={empty} />;
  return (
    <div className="card divide-y divide-white/6">
      {items.map((m) => <MatchRow key={m._id} m={m} />)}
    </div>
  );
}

export function MatchRow({ m }: { m: any }) {
  const showScore = m.status === 'encerrado' || m.status === 'ao_vivo';
  return (
    <div className="flex items-center gap-3 px-4 py-3 text-sm">
      <div className="w-16 shrink-0 text-xs text-mute">
        <div>{dt(m.kickoff, { day: '2-digit', month: '2-digit' })}</div>
        <div className={m.status === 'ao_vivo' ? 'font-bold text-coral' : ''}>{m.status === 'ao_vivo' ? 'AO VIVO' : m.status === 'adiado' ? 'Adiado' : time(m.kickoff)}</div>
      </div>
      <span className="w-6 text-center">{LEAGUE_FLAG[m.leagueKey]}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
        <span className="truncate">{m.home?.shortName ?? m.home?.name ?? NI}</span>
        <Img src={m.home?.crest} alt="" className="h-6 w-6 shrink-0 bg-transparent object-contain" fallback=" " />
      </div>
      <div className="h-display w-14 shrink-0 text-center text-lg">{showScore && m.score ? `${m.score.home}–${m.score.away}` : 'x'}</div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Img src={m.away?.crest} alt="" className="h-6 w-6 shrink-0 bg-transparent object-contain" fallback=" " />
        <span className="truncate">{m.away?.shortName ?? m.away?.name ?? NI}</span>
      </div>
    </div>
  );
}
