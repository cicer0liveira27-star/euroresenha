import { TZ } from '../lib/format';

export interface NextMatchInfo {
  opponent: { _id?: string; name: string; shortName?: string; crest?: string } | null;
  home: boolean;
  kickoff?: string | null;
  status?: string;
}

const when = (d?: string | null) =>
  d ? new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(d)).replace('.', '') : '';

/**
 * Adversário do jogador na rodada: "x ARS (casa) · sáb 12:30". Se o clube joga duas vezes na
 * rodada, mostra os dois jogos. Sem jogo, avisa (o jogador não pontua nessa rodada).
 */
export function NextMatch({ matches, className = '' }: { matches?: NextMatchInfo[]; className?: string }) {
  if (!matches) return null;
  if (!matches.length) return <span className={`text-[11px] text-mute ${className}`}>Sem jogo na rodada</span>;
  return (
    <span className={`flex flex-wrap items-center gap-x-2 text-[11px] text-mute ${className}`}>
      {matches.map((m, i) => (
        <span key={i} className="inline-flex items-center gap-1" title={`${m.home ? 'Em casa' : 'Fora'} contra ${m.opponent?.name ?? 'adversário a definir'}`}>
          <span>x</span>
          {m.opponent?.crest && <img src={m.opponent.crest} alt="" className="h-3.5 w-3.5 object-contain" />}
          <span className="font-semibold text-white/80">{m.opponent?.shortName ?? m.opponent?.name ?? 'a definir'}</span>
          <span>({m.home ? 'casa' : 'fora'})</span>
          {m.kickoff && <span>· {when(m.kickoff)}</span>}
        </span>
      ))}
    </span>
  );
}
