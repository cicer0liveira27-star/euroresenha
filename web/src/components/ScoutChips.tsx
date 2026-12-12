import { SCOUTS, type ScoutMap } from '../lib/scouts';

/** Legenda dos scouts que pontuaram: "G 2 · FD 1 · CA 1" (verde soma, vermelho tira). */
export function ScoutChips({ scouts, className = '' }: { scouts?: ScoutMap | null; className?: string }) {
  const list = SCOUTS.filter((s) => scouts?.[s.key]?.qty);
  if (!list.length) return null;
  return (
    <span className={`inline-flex flex-wrap gap-1 ${className}`}>
      {list.map((s) => {
        const v = scouts![s.key];
        return (
          <abbr key={s.key} title={`${s.label}: ${v.qty} (${v.points > 0 ? '+' : ''}${v.points.toLocaleString('pt-BR')})`}
            className={`rounded px-1 text-[10px] font-bold leading-4 no-underline ${v.points >= 0 ? 'bg-flood/15 text-flood' : 'bg-coral/15 text-coral'}`}>
            {s.abbr}{v.qty !== 1 ? ` ${v.qty}` : ''}
          </abbr>
        );
      })}
    </span>
  );
}
