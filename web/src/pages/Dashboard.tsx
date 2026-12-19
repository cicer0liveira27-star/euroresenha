import { Link } from 'react-router-dom';
import { Activity, ArrowRight, CalendarDays, Lock, Trophy, Users, Wallet } from 'lucide-react';
import { useApi } from '../lib/hooks';
import { cr, dt, LEAGUE_FLAG, NI, pts, time } from '../lib/format';
import { Crest, Empty, Img, Loading, Section, Stat } from '../components/ui';
import { PlayerCard } from '../components/PlayerCard';
import { Kit } from '../components/Kit';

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
      <div className="card relative mb-6 overflow-hidden p-5 md:p-7">
        <div aria-hidden className="pitch-lines pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 opacity-40 [mask-image:linear-gradient(to_left,black,transparent)] md:block" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-flood">Temporada {meta?.season ?? '2026/2027'}</div>
            <h1 className="h-display mt-1 text-4xl leading-none md:text-5xl">{team ? team.name : 'Bem-vindo ao EuroResenha'}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-mute">
              {meta?.currentRodada ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/8 bg-white/4 px-2.5 py-1">
                  <CalendarDays className="h-3.5 w-3.5" />Rodada {meta.currentRodada.number} · {dt(meta.currentRodada.start, { day: '2-digit', month: 'short' })} a {dt(meta.currentRodada.end, { day: '2-digit', month: 'short' })}
                </span>
              ) : <span>Rodadas aparecem após a primeira sincronização do calendário.</span>}
              {meta?.nextRodada?.lockAt && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-coral/25 bg-coral/10 px-2.5 py-1 text-coral">
                  <Lock className="h-3.5 w-3.5" />Mercado fecha {dt(meta.nextRodada.lockAt)}
                </span>
              )}
            </div>
          </div>
          {team ? (
            <div className="flex shrink-0 items-end gap-3">
              <div className="drop-shadow-[0_8px_24px_rgba(217,255,74,0.15)]"><Crest crest={team.crest} size={72} /></div>
              <Link to="/perfil" title="Editar camisa" className="drop-shadow-[0_14px_24px_rgba(0,0,0,0.45)] transition-transform hover:-rotate-3 hover:scale-105"><Kit kit={team.kit} size={104} badge={team.crest?.initials} /></Link>
            </div>
          ) : null}
        </div>
      </div>

      {empty && (
        <div className="mb-8"><Empty title="Ainda não há jogadores importados">Um administrador precisa rodar a sincronização em <b>Admin → Sincronização</b>. Os dados vêm das fontes reais — nada é inventado.</Empty></div>
      )}

      {loading ? <Loading /> : !team ? (
        <div className="card mb-8 flex flex-wrap items-center justify-between gap-4 border-flood/25 p-6">
          <div><div className="h-display text-2xl">Monte seu time</div><p className="text-sm text-mute">Você começa com {cr(meta?.rules?.initialBudget)} para contratar até {meta?.rules?.squad?.maxPlayers} jogadores.</p></div>
          <Link to="/meu-time" className="btn-primary">Criar meu time<ArrowRight className="h-4 w-4" /></Link>
        </div>
      ) : (
        <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-[1.7fr_1fr_1fr]">
          <div className="col-span-2 grid md:col-span-1 md:row-span-2">
            <Stat destaque accent label="Pontos totais" value={pts(team.totalPoints)} icon={Trophy} />
          </div>
          <Stat label="Rodada atual" value={mine.livePoints != null ? pts(mine.livePoints) : '—'} icon={Activity} hint={mine.livePoints != null ? 'Parcial ao vivo' : 'Sem jogos em andamento'} />
          <Stat label="Saldo" value={cr(team.budget)} icon={Wallet} />
          <div className="col-span-2 grid">
            <Stat label="Elenco" value={`${team.squad.length}/${meta?.rules?.squad?.maxPlayers ?? 15}`} icon={Users}>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/8"><div className="h-full rounded-full bg-flood" style={{ width: `${Math.min(100, (team.squad.length / (meta?.rules?.squad?.maxPlayers ?? 15)) * 100)}%` }} /></div>
            </Stat>
          </div>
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
    <div className="grid gap-2.5 sm:grid-cols-2">
      {items.map((m) => <MatchCard key={m._id} m={m} />)}
    </div>
  );
}

function MatchCard({ m }: { m: any }) {
  const placar = (m.status === 'encerrado' || m.status === 'ao_vivo') && m.score;
  return (
    <div className={`rounded-[20px] border p-3.5 ${m.status === 'ao_vivo' ? 'border-coral/50 bg-coral/8' : 'border-white/8 bg-linear-to-br from-pitch-800 to-pitch-900'}`}>
      <div className="mb-3 flex items-center justify-between gap-2 text-[13px] text-mute">
        <span>{LEAGUE_FLAG[m.leagueKey]} {dt(m.kickoff, { day: '2-digit', month: '2-digit' })}</span>
        <span className={m.status === 'ao_vivo' ? 'font-bold text-coral' : ''}>{m.status === 'ao_vivo' ? 'Ao vivo' : m.status === 'encerrado' ? 'Encerrado' : time(m.kickoff)}</span>
      </div>
      {([['home', m.home], ['away', m.away]] as const).map(([lado, c]) => (
        <div key={lado} className="flex min-h-9 items-center gap-2.5 text-[15px] font-semibold">
          <Img src={c?.crest} alt="" className="h-7 w-7 shrink-0 bg-transparent object-contain" fallback=" " />
          <span className="min-w-0 flex-1 truncate">{c?.shortName ?? c?.name ?? NI}</span>
          {placar && <span className="h-display text-2xl">{m.score[lado]}</span>}
        </div>
      ))}
    </div>
  );
}

export function MatchRow({ m }: { m: any }) {
  const showScore = m.status === 'encerrado' || m.status === 'ao_vivo';
  return (
    <div className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-white/[0.03]">
      <div className="w-16 shrink-0 text-xs text-mute">
        <div>{dt(m.kickoff, { day: '2-digit', month: '2-digit' })}</div>
        <div className={m.status === 'ao_vivo' ? 'inline-flex items-center gap-1 font-bold text-coral' : ''}>{m.status === 'ao_vivo' ? <><span className="h-1.5 w-1.5 rounded-full bg-coral motion-safe:animate-pulse" />AO VIVO</> : m.status === 'adiado' ? 'Adiado' : time(m.kickoff)}</div>
      </div>
      <span className="w-6 text-center">{LEAGUE_FLAG[m.leagueKey]}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
        <span className="truncate">{m.home?.shortName ?? m.home?.name ?? NI}</span>
        <Img src={m.home?.crest} alt="" className="h-6 w-6 shrink-0 bg-transparent object-contain" fallback=" " />
      </div>
      <div className={`h-display w-16 shrink-0 rounded-lg py-0.5 text-center text-lg ${showScore && m.score ? 'bg-white/6' : 'text-mute'}`}>{showScore && m.score ? `${m.score.home}–${m.score.away}` : 'x'}</div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Img src={m.away?.crest} alt="" className="h-6 w-6 shrink-0 bg-transparent object-contain" fallback=" " />
        <span className="truncate">{m.away?.shortName ?? m.away?.name ?? NI}</span>
      </div>
    </div>
  );
}
