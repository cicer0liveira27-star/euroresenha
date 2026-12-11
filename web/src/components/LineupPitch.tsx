import { Plus } from 'lucide-react';
import { Img } from './ui';
import { Kit } from './Kit';
import type { Kit as KitT } from '../lib/kit';
import { cr, pts } from '../lib/format';

export interface SlotPlayer { _id: string; name: string; photo?: string; position?: string; price?: number; club?: { shortName?: string; name?: string; crest?: string } | null }
export interface Slot { pos: string; index: number; player: SlotPlayer | null; bench?: boolean }

const SHORT: Record<string, string> = { GOL: 'GOL', ZAG: 'ZAG', LAT: 'LAT', MEI: 'MEI', ATA: 'ATA' };

/**
 * Campo de escalação no estilo Cartola: mostra todas as vagas da formação.
 * Vaga vazia = "+" com a posição; tocar numa vaga (vazia ou ocupada) chama onSlot.
 */
export function LineupPitch({ need, starters, captain, kit, live, disabled, onSlot }: {
  need: Record<string, number>;
  starters: SlotPlayer[];
  captain?: string | null;
  kit?: Partial<KitT> | null;
  live?: Record<string, number>;
  disabled?: boolean;
  onSlot: (slot: Slot) => void;
}) {
  const slots = (pos: string): Slot[] => {
    const ps = starters.filter((p) => p.position === pos);
    return Array.from({ length: need[pos] ?? 0 }, (_, i) => ({ pos, index: i, player: ps[i] ?? null }));
  };
  const lat = slots('LAT');
  const rows: Slot[][] = [
    slots('ATA'),
    slots('MEI'),
    [...(lat[0] ? [lat[0]] : []), ...slots('ZAG'), ...lat.slice(1)], // laterais nas pontas
    slots('GOL'),
  ];

  return (
    <div className="pitch-lines relative overflow-hidden rounded-2xl border border-white/10 px-2 py-4 sm:p-6">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/15" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-16 w-48 -translate-x-1/2 border-2 border-b-0 border-white/15" />
      <div className="relative flex min-h-[460px] flex-col justify-between gap-3">
        {rows.map((row, r) => (
          <div key={r} className="flex justify-around gap-1">
            {row.map((s) => {
              const p = s.player;
              return (
                <button
                  key={`${s.pos}-${s.index}`}
                  type="button"
                  disabled={disabled && !p}
                  onClick={() => onSlot(s)}
                  aria-label={p ? `${p.name}, ${s.pos}. Trocar ou ver opções` : `Vaga de ${s.pos} vazia. Escolher jogador`}
                  className="group flex w-[70px] flex-col items-center text-center focus:outline-none sm:w-24"
                >
                  {p ? (
                    <>
                      <span className="mb-1 rounded-md bg-pitch-950/85 px-1.5 text-[10px] font-bold text-flood">{cr(p.price)}</span>
                      <div className="relative transition group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-flood rounded-full">
                        {p.photo ? (
                          <div className="rounded-full p-[3px]" style={{ background: `conic-gradient(${kit?.primary ?? '#eef3ee'} 0 50%, ${kit?.secondary ?? '#eef3ee'} 0)` }}>
                            <Img src={p.photo} alt={p.name} className="h-12 w-12 rounded-full bg-pitch-800 object-cover object-top sm:h-14 sm:w-14" fallback={<Kit kit={kit} size={40} showSponsor={false} />} />
                          </div>
                        ) : <Kit kit={kit} size={54} showSponsor={false} title={p.name} />}
                        {captain === p._id && <span className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-flood text-[10px] font-black text-pitch-950">C</span>}
                        {p.club?.crest && <img src={p.club.crest} alt="" className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-pitch-950 object-contain p-0.5" />}
                        {live && <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded bg-pitch-950/90 px-1.5 text-[11px] font-bold text-flood">{pts(live[p._id] ?? 0)}</span>}
                      </div>
                      <div className="mt-1.5 w-full truncate rounded bg-pitch-950/85 px-1 text-[11px] font-semibold">{p.name}</div>
                    </>
                  ) : (
                    <>
                      <span className="mb-1 h-[15px]" />
                      <span className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed border-white/40 bg-pitch-950/40 text-white/80 transition group-hover:border-flood group-hover:text-flood group-focus-visible:border-flood">
                        <Plus className="h-6 w-6" aria-hidden />
                      </span>
                      <div className="mt-1.5 rounded bg-pitch-950/70 px-1.5 text-[11px] font-bold tracking-wide text-white/80">{SHORT[s.pos]}</div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

const BENCH_POS = ['GOL', 'ZAG', 'LAT', 'MEI', 'ATA'];

/** Banco de reservas no estilo Cartola: uma vaga por posição. Tocar abre a lista da posição. */
export function BenchRow({ bench, kit, disabled, onSlot, live }: {
  bench: Record<string, SlotPlayer | null | undefined>;
  kit?: Partial<KitT> | null;
  disabled?: boolean;
  live?: Record<string, number>;
  onSlot: (slot: Slot) => void;
}) {
  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-pitch-950/50 p-3">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mute">Banco de reservas</div>
      <div className="grid grid-cols-5 gap-1">
        {BENCH_POS.map((pos) => {
          const p = bench[pos] ?? null;
          return (
            <button key={pos} type="button" disabled={disabled && !p} onClick={() => onSlot({ pos, index: 0, player: p, bench: true })}
              aria-label={p ? `Reserva ${pos}: ${p.name}. Trocar` : `Reserva ${pos} vazia. Escolher jogador`}
              className="group flex flex-col items-center text-center focus:outline-none">
              {p ? (
                <div className="relative">
                  {p.photo
                    ? <Img src={p.photo} alt={p.name} className="h-11 w-11 rounded-full bg-pitch-800 object-cover object-top ring-2 ring-white/15 group-hover:ring-flood" fallback={<Kit kit={kit} size={36} showSponsor={false} />} />
                    : <Kit kit={kit} size={44} showSponsor={false} title={p.name} />}
                  {live && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-pitch-950/90 px-1 text-[10px] font-bold text-flood">{pts(live[p._id] ?? 0)}</span>}
                </div>
              ) : (
                <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-dashed border-white/30 text-white/70 transition group-hover:border-flood group-hover:text-flood group-focus-visible:border-flood">
                  <Plus className="h-5 w-5" aria-hidden />
                </span>
              )}
              <div className="mt-1 w-full truncate text-[10px] font-semibold">{p ? p.name : ''}</div>
              <div className="text-[10px] font-bold tracking-wide text-mute">{pos}{p ? ` · ${cr(p.price)}` : ''}</div>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-mute">Se um titular não entrar em campo, o reserva da mesma posição entra no lugar (sem a braçadeira de capitão).</p>
    </div>
  );
}
