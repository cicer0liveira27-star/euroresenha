import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { dt, LEAGUE_FLAG, pts } from '../lib/format';
import { Empty, Img, Loading, PosChip, Section } from '../components/ui';
import { MatchRow } from './Dashboard';

const ST: Record<string, string> = { aberta: 'Mercado aberto', fechada: 'Em andamento', pontuada: 'Encerrada' };

export default function Rodadas() {
  const { data: rodadas, loading } = useApi<any[]>('/rodadas');
  const { data: meta } = useApi('/meta');
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { if (n == null && meta?.currentRodada) setN(meta.currentRodada.number); else if (n == null && rodadas?.length) setN(rodadas[0].number); }, [meta, rodadas, n]);
  const { data: matches } = useApi<any[]>(n ? '/matches' : null, { rodada: n, limit: 200 });
  const { data: top } = useApi(n ? `/rodadas/${n}/destaques` : null);
  if (loading) return <Loading />;
  if (!rodadas?.length) return <Empty title="Nenhuma rodada ainda">As rodadas são criadas a partir do calendário real sincronizado.</Empty>;
  const r = rodadas.find((x) => x.number === n);
  return (
    <div>
      <Section title="Rodadas" kicker="Terça a segunda · horário de Brasília">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {rodadas.map((x) => (
            <button key={x.number} onClick={() => setN(x.number)} className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs ${x.number === n ? 'border-flood bg-flood/10' : 'border-white/10 hover:bg-white/5'}`}>
              <div className="h-display text-lg">{x.number}</div><div className="text-mute">{dt(x.start, { day: '2-digit', month: '2-digit' })}</div>
            </button>
          ))}
        </div>
        {r && <p className="mt-2 text-sm text-mute">Rodada {r.number}: {dt(r.start)} a {dt(r.end)} · {ST[r.status]} {r.lockAt && `· mercado fecha ${dt(r.lockAt)}`}</p>}
      </Section>
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Partidas" kicker={`${matches?.length ?? 0} jogos nas 5 ligas`}>
          {!matches ? <Loading /> : <div className="card divide-y divide-white/6">{matches.map((m) => <MatchRow key={m._id} m={m} />)}</div>}
        </Section>
        <Section title="Pontuação dos jogadores" kicker="Dados reais da rodada">
          {!top?.top?.length ? <Empty title="Sem pontuação nesta rodada ainda" /> : (
            <div className="card divide-y divide-white/6">
              {top.top.map((t: any, i: number) => (
                <div key={t._id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-6 text-mute">{i + 1}</span>
                  <Img src={t.player.photo} alt={t.player.name} className="h-8 w-8 rounded-lg" />
                  <Link to={`/jogador/${t.player._id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-flood">{t.player.name}</Link>
                  <PosChip pos={t.player.position} />
                  <span className="hidden w-32 truncate text-xs text-mute sm:block">{t.club?.name}</span>
                  <span className="text-xs text-mute">{t.games}j · {t.goals}g · {t.assists}a</span>
                  <span className="h-display w-12 text-right text-lg text-flood">{pts(t.points)}</span>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>
      <p className="text-xs text-mute">{Object.entries(LEAGUE_FLAG).map(([k, f]) => `${f} ${k}`).join('  ')}</p>
    </div>
  );
}
