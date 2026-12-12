import { useEffect } from 'react';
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
      {!data.rodada ? <Empty title="Nenhuma rodada fechada ainda">A escalação dos outros times aparece quando o mercado fecha.</Empty> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {l ? <LineupPitch need={need} starters={players} captain={l.captain} kit={data.team.kit} live={livePts} disabled onSlot={() => {}} /> : <div />}
          <RodadaScore view={data} live={live} />
        </div>
      )}
    </div>
  );
}
