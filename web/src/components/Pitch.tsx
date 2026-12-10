import { Img } from './ui';
import { Kit } from './Kit';
import type { Kit as KitT } from '../lib/kit';
import { pts } from '../lib/format';

export interface PitchPlayer { _id: string; name: string; photo?: string; position?: string; club?: { shortName?: string; name?: string } | null }

const ROWS = ['ATA', 'MEI', 'LAT_ZAG', 'GOL'] as const;

/** Campo com os titulares dispostos pela formação. Laterais ficam nas pontas da linha de defesa. */
export function Pitch({ starters, captain, live, onPick, onCaptain, kit }: { kit?: Partial<KitT> | null; starters: PitchPlayer[]; captain?: string | null; live?: Record<string, number>; onPick?: (p: PitchPlayer) => void; onCaptain?: (p: PitchPlayer) => void }) {
  const by = (pos: string) => starters.filter((p) => p.position === pos);
  const lats = by('LAT');
  const defense = [lats[0], ...by('ZAG'), lats[1]].filter(Boolean) as PitchPlayer[];
  const rows: Record<(typeof ROWS)[number], PitchPlayer[]> = { ATA: by('ATA'), MEI: by('MEI'), LAT_ZAG: defense, GOL: by('GOL') };
  return (
    <div className="pitch-lines relative overflow-hidden rounded-2xl border border-white/10 p-3 sm:p-6">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/15" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-16 w-48 -translate-x-1/2 border-2 border-b-0 border-white/15" />
      <div className="relative flex min-h-[420px] flex-col justify-between gap-4">
        {ROWS.map((r) => (
          <div key={r} className="flex justify-around gap-1">
            {rows[r].length === 0 && <div className="h-20" />}
            {rows[r].map((p) => (
              <button key={p._id} type="button" onClick={() => onPick?.(p)} className="group flex w-[72px] flex-col items-center text-center sm:w-24">
                <div className="relative">
                  {p.photo ? (
                    <div className="rounded-full p-[3px]" style={{ background: `conic-gradient(${kit?.primary ?? '#eef3ee'} 0 50%, ${kit?.secondary ?? '#eef3ee'} 0)` }}>
                      <Img src={p.photo} alt={p.name} className="h-12 w-12 rounded-full bg-pitch-800 sm:h-14 sm:w-14" fallback={<Kit kit={kit} size={40} showSponsor={false} />} />
                    </div>
                  ) : <Kit kit={kit} size={56} showSponsor={false} title={p.name} />}
                  {captain === p._id && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-flood text-[10px] font-black text-pitch-950">C</span>}
                  {live && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-pitch-950/90 px-1.5 text-[11px] font-bold text-flood">{pts(live[p._id] ?? 0)}</span>}
                </div>
                <div className="mt-1.5 w-full truncate rounded bg-pitch-950/80 px-1 text-[11px] font-semibold">{p.name}</div>
                {onCaptain && captain !== p._id && (
                  <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onCaptain(p); }} className="mt-0.5 text-[10px] text-chalk/60 opacity-100 hover:text-flood sm:opacity-0 sm:group-hover:opacity-100">tornar capitão</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
