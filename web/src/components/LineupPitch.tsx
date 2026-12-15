import { Plus } from 'lucide-react';
import { Img } from './ui';
import { Kit } from './Kit';
import type { Kit as KitT } from '../lib/kit';
import { cr, pts } from '../lib/format';
import { NextMatch, type NextMatchInfo } from './NextMatch';

export interface SlotPlayer { _id: string; name: string; photo?: string; position?: string; price?: number; club?: { shortName?: string; name?: string; crest?: string } | null; nextMatches?: NextMatchInfo[]; leagueRemoved?: boolean }
export interface Slot { pos: string; index: number; player: SlotPlayer | null; bench?: boolean }

const SHORT: Record<string, string> = { GOL: 'GOL', ZAG: 'ZAG', LAT: 'LAT', MEI: 'MEI', ATA: 'ATA' };
const FULL: Record<string, string> = { GOL: 'Goleiro', ZAG: 'Zagueiro', LAT: 'Lateral', MEI: 'Meia', ATA: 'Atacante' };

/** Vagas da formação na ordem da lista do Cartola: goleiro, laterais, zagueiros, meias, atacantes. */
export function buildSlots(need: Record<string, number>, starters: SlotPlayer[]): Slot[] {
  return ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'].flatMap((pos) => {
    const ps = starters.filter((p) => p.position === pos);
    return Array.from({ length: need[pos] ?? 0 }, (_, i) => ({ pos, index: i, player: ps[i] ?? null }));
  });
}

/**
 * Lista lateral (como no Cartola): uma linha por vaga titular e, abaixo, os 5 reservas.
 * Tocar numa linha abre a escolha. No reserva dá para marcar o "Reserva de luxo" (só um).
 */
type LiveInfo = Record<string, { points: number; played: boolean; delta: number | null }>;

/** Valor, pontos da rodada e prévia de valorização (▲) / desvalorização (▼) do jogador. */
function LiveLine({ p, info, note }: { p: SlotPlayer; info?: LiveInfo; note?: string }) {
  const i = info?.[p._id];
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-mute">
      <span>{cr(p.price)}</span>
      {i?.delta != null && i.delta !== 0 && (
        <span className={`font-bold ${i.delta > 0 ? 'text-flood' : 'text-coral'}`}>{i.delta > 0 ? '▲' : '▼'} {cr(Math.abs(i.delta))}</span>
      )}
      {i && !i.played && <span>não jogou (ainda)</span>}
      {note && <span className="font-semibold text-amber-300">{note}</span>}
    </span>
  );
}

export function SlotList({ slots, bench, captain, luxury, disabled, onSlot, onLuxury, coach, onCoach, info, notes }: {
  /** rodada em andamento: pontos, se jogou e prévia de valorização de cada jogador */
  info?: LiveInfo;
  /** observação por jogador (ex.: "entrou no lugar de Cucurella", "em campo") */
  notes?: Record<string, string>;
  coach?: any | null;
  onCoach: () => void;
  slots: Slot[];
  bench: Record<string, SlotPlayer | null | undefined>;
  captain?: string | null;
  luxury?: string | null;
  disabled?: boolean;
  onSlot: (s: Slot) => void;
  onLuxury: (pos: string | null) => void;
}) {
  const row = (s: Slot, key: string) => (
    <li key={key} className="flex items-center border-b border-white/8 last:border-b-0">
      <button type="button" disabled={disabled && !s.player} onClick={() => onSlot(s)}
        className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left hover:bg-white/5 focus:bg-white/5 focus:outline-none">
        <span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wide text-mute">{FULL[s.pos]}</span>
        {s.player ? (
          <>
            {s.player.club?.crest ? <img src={s.player.club.crest} alt="" className="h-5 w-5 shrink-0 object-contain" /> : <span className="h-5 w-5" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{s.player.name}{captain === s.player._id && <span className="ml-1.5 rounded bg-flood px-1 text-[10px] font-black text-pitch-950">C</span>}</span>
              {info && <LiveLine p={s.player} info={info} note={notes?.[s.player._id]} />}
              {s.player.leagueRemoved
                ? <span className="mt-0.5 block text-[11px] font-semibold text-amber-300">Liga saiu do jogo: não pontua mais, venda para liberar o saldo</span>
                : <NextMatch matches={s.player.nextMatches} className="mt-0.5" />}
            </span>
            {info
              ? <span className={`text-sm font-black ${(info[s.player._id]?.points ?? 0) < 0 ? 'text-coral' : 'text-flood'}`}>{pts(info[s.player._id]?.points ?? 0)}</span>
              : <span className="text-xs font-bold text-flood">{cr(s.player.price)}</span>}
          </>
        ) : (
          <span className="flex flex-1 items-center gap-1.5 text-sm text-mute"><Plus className="h-4 w-4 text-[#2fbf55]" aria-hidden />Escolher</span>
        )}
      </button>
      {s.bench && (
        <button type="button" disabled={disabled || !s.player} onClick={() => onLuxury(luxury === s.pos ? null : s.pos)}
          title="Reserva de luxo: substitui o titular da mesma posição com a pior pontuação, se pontuar mais que ele"
          aria-pressed={luxury === s.pos}
          className={`mr-2 rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition disabled:opacity-30 ${luxury === s.pos ? 'bg-amber-400 text-pitch-950' : 'bg-white/5 text-mute hover:text-amber-300'}`}>
          ★ Luxo
        </button>
      )}
    </li>
  );
  return (
    <div className="card overflow-hidden">
      <ul>
        {slots.map((s) => row(s, `${s.pos}-${s.index}`))}
        <li className="flex items-center border-b border-white/8">
          <button type="button" disabled={disabled && !coach} onClick={onCoach}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left hover:bg-white/5 focus:bg-white/5 focus:outline-none">
            <span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wide text-mute">Técnico</span>
            {coach ? (
              <>
                {coach.club?.crest ? <img src={coach.club.crest} alt="" className="h-5 w-5 shrink-0 object-contain" /> : <span className="h-5 w-5" />}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{coach.name}</span>
                <span className="text-xs font-bold text-flood">{cr(coach.price)}</span>
              </>
            ) : (
              <span className="flex flex-1 items-center gap-1.5 text-sm text-mute"><Plus className="h-4 w-4 text-[#2fbf55]" aria-hidden />Escolher</span>
            )}
          </button>
        </li>
      </ul>
      <div className="border-y border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-mute">Reservas</div>
      <ul>{['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'].map((pos) => row({ pos, index: 0, player: bench[pos] ?? null, bench: true }, `r-${pos}`))}</ul>
      <p className="px-3 py-2 text-[11px] leading-snug text-mute">Reserva não custa saldo: vale qualquer jogador de preço igual ou menor que o titular mais caro da posição. Entra se o titular não jogar. ★ Luxo: troca o titular da posição com pior pontuação, se pontuar mais que ele.</p>
    </div>
  );
}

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
  const placed = layoutFormation(slots('GOL'), slots('LAT'), slots('ZAG'), slots('MEI'), slots('ATA'));

  return (
    <div className="mx-auto w-full max-w-[520px]">
      <div className="pitch-cartola relative aspect-[3/4] w-full overflow-hidden rounded-2xl">
        {/* marcações do campo (de cima para baixo: ataque → goleiro) */}
        <div className="pointer-events-none absolute inset-[3%] rounded-md border-2 border-white/50">
          <div className="absolute inset-x-0 top-1/2 border-t-2 border-white/50" />
          <div className="absolute left-1/2 top-1/2 aspect-square w-[24%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/50" />
          <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60" />
          <div className="absolute left-1/2 top-0 h-[15%] w-[56%] -translate-x-1/2 border-2 border-t-0 border-white/50" />
          <div className="absolute left-1/2 top-0 h-[6%] w-[26%] -translate-x-1/2 border-2 border-t-0 border-white/50" />
          <div className="absolute bottom-0 left-1/2 h-[15%] w-[56%] -translate-x-1/2 border-2 border-b-0 border-white/50" />
          <div className="absolute bottom-0 left-1/2 h-[6%] w-[26%] -translate-x-1/2 border-2 border-b-0 border-white/50" />
        </div>
        {placed.map(({ s, x, y }) => {
          const p = s.player;
          return (
            <button
              key={`${s.pos}-${s.index}`}
              type="button"
              disabled={disabled && !p}
              onClick={() => onSlot(s)}
              aria-label={p ? `${p.name}, ${s.pos}. Trocar ou ver opções` : `Vaga de ${s.pos} vazia. Escolher jogador`}
              style={{ left: `${x}%`, top: `${y}%` }}
              className="group absolute flex w-[19%] max-w-[104px] -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center focus:outline-none"
            >
              {p ? (
                <>
                  <span className="mb-0.5 rounded bg-pitch-950/85 px-1.5 text-[10px] font-bold leading-4 text-flood">{cr(p.price)}</span>
                  <div className="relative rounded-full transition group-hover:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-white">
                    {p.photo ? (
                      <div className="rounded-full p-[2px]" style={{ background: `conic-gradient(${kit?.primary ?? '#eef3ee'} 0 50%, ${kit?.secondary ?? '#eef3ee'} 0)` }}>
                        <Img src={p.photo} alt={p.name} className="h-11 w-11 rounded-full bg-pitch-800 object-cover object-top sm:h-14 sm:w-14" fallback={<Kit kit={kit} size={40} showSponsor={false} />} />
                      </div>
                    ) : <Kit kit={kit} size={48} showSponsor={false} title={p.name} />}
                    {captain === p._id && <span className="absolute -left-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-flood text-[10px] font-black text-pitch-950">C</span>}
                    {p.club?.crest && <img src={p.club.crest} alt="" className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-white object-contain p-0.5" />}
                    {live && <span className={`absolute -bottom-2 left-1/2 -translate-x-1/2 rounded bg-pitch-950/90 px-1.5 text-[11px] font-bold ${(live[p._id] ?? 0) < 0 ? 'text-coral' : 'text-flood'}`}>{pts(live[p._id] ?? 0)}</span>}
                  </div>
                  <div className="mt-1 max-w-full truncate rounded bg-pitch-950/85 px-1.5 text-[10px] font-semibold leading-4 sm:text-[11px]">{p.name}</div>
                </>
              ) : (
                <>
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-[#2fbf55] text-white shadow-[0_4px_0_#1e7d38,0_6px_14px_rgba(0,0,0,0.3)] transition group-hover:scale-105 group-hover:bg-[#3ad063] group-focus-visible:ring-4 group-focus-visible:ring-white/70 sm:h-14 sm:w-14">
                    <Plus className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={3} aria-hidden />
                  </span>
                  <div className="mt-1 rounded bg-black/30 px-1.5 text-[10px] font-bold leading-4 tracking-wide text-white">{SHORT[s.pos]}</div>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** x de cada um numa linha com n jogadores, entre as margens `a` e `b` (em %). */
const spread = (n: number, a: number, b: number) => (n <= 1 ? [50] : Array.from({ length: n }, (_, i) => a + (i * (b - a)) / (n - 1)));

/**
 * Posições no campo (em % do retângulo) para qualquer formação, no desenho do Cartola:
 * goleiro embaixo; laterais abertos e um pouco à frente dos zagueiros; meias numa linha
 * (os das pontas um pouco mais avançados); atacantes em cima.
 */
export function layoutFormation(gol: Slot[], lat: Slot[], zag: Slot[], mei: Slot[], ata: Slot[]) {
  const out: { s: Slot; x: number; y: number }[] = [];
  gol.forEach((s) => out.push({ s, x: 50, y: 87 }));
  // defesa
  const zx = zag.length === 1 ? [50] : zag.length === 2 ? [36, 64] : spread(zag.length, 26, 74);
  zag.forEach((s, i) => out.push({ s, x: zx[i], y: 67 }));
  lat.forEach((s, i) => out.push({ s, x: i % 2 === 0 ? 11 : 89, y: 61 }));
  // meio
  const mx = mei.length === 2 ? [34, 66] : mei.length === 3 ? [22, 50, 78] : spread(mei.length, 12, 88);
  mei.forEach((s, i) => {
    const edge = mei.length >= 4 && (i === 0 || i === mei.length - 1);
    out.push({ s, x: mx[i], y: edge ? 33 : 38 });
  });
  // ataque
  const ax = ata.length === 1 ? [50] : ata.length === 2 ? [34, 66] : spread(ata.length, 18, 82);
  ata.forEach((s, i) => out.push({ s, x: ax[i], y: ata.length === 3 && i === 1 ? 12 : 15 }));
  return out;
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
                  {live && <span className={`absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-pitch-950/90 px-1 text-[10px] font-bold ${(live[p._id] ?? 0) < 0 ? 'text-coral' : 'text-flood'}`}>{pts(live[p._id] ?? 0)}</span>}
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
