import { Link } from 'react-router-dom';
import { useApi } from '../lib/hooks';
import { Img } from './ui';
import { pts } from '../lib/format';

/** Todos os jogadores que entraram em campo na rodada, do maior para o menor (marca os do seu time). */
export function RodadaPlayers({ rodada, mine, tick }: { rodada: number; mine?: Set<string>; tick?: number }) {
  const { data, loading } = useApi(`/rodadas/${rodada}/jogadores`, { limit: 300, tick });
  const items: any[] = data?.items ?? [];
  if (loading && !data) return <p className="card p-4 text-sm text-mute">Carregando…</p>;
  if (!items.length) return <p className="card p-4 text-sm text-mute">Nenhum jogo desta rodada foi lido ainda. Gols, assistências e cartões entram ao vivo (a cada ~4 min); a pontuação completa chega logo depois do apito.</p>;
  return (
    <ol className="card divide-y divide-white/6">
      {items.map((p, i) => (
        <li key={p._id} className={`flex items-center gap-3 px-4 py-2 ${mine?.has(String(p._id)) ? 'bg-flood/[0.06]' : ''}`}>
          <span className="w-7 text-right text-xs font-bold text-mute">{i + 1}</span>
          <Img src={p.photo} alt={p.name} className="h-8 w-8 rounded-full object-cover object-top" />
          <div className="min-w-0 flex-1">
            <Link to={`/jogador/${p._id}`} className="block truncate text-sm font-semibold hover:text-flood">{p.name}{mine?.has(String(p._id)) && <span className="ml-1.5 rounded bg-flood/20 px-1 text-[10px] font-bold text-flood">SEU</span>}</Link>
            <div className="flex items-center gap-1.5 truncate text-[11px] text-mute">
              <span className="font-bold">{p.position}</span>
              {p.club?.crest && <img src={p.club.crest} alt="" className="h-3.5 w-3.5 object-contain" />}
              <span className="truncate">{p.club?.shortName ?? p.club?.name}</span>
              {p.goals > 0 && <span>⚽{p.goals > 1 ? p.goals : ''}</span>}
              {p.assists > 0 && <span>🅰️{p.assists > 1 ? p.assists : ''}</span>}
              {p.yellow > 0 && <span>🟨</span>}
              {p.red > 0 && <span>🟥</span>}
            </div>
          </div>
          <span className={`w-14 text-right font-bold tabular-nums ${p.points > 0 ? 'text-flood' : p.points < 0 ? 'text-coral' : 'text-mute'}`}>{pts(p.points)}</span>
        </li>
      ))}
    </ol>
  );
}
