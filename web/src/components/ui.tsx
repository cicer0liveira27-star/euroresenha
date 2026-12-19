import { useEffect, useState, type PointerEvent, type ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { NI, POS_COLOR, STATUS_COLOR, STATUS_LABEL } from '../lib/format';

const initialsOf = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** Foto com fallback: sem URL ou se a imagem falhar, mostra as iniciais (ou o `fallback`). */
export function Img({ src, alt, className = '', fallback }: { src?: string | null; alt: string; className?: string; fallback?: ReactNode }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (!src || broken) return <div className={`grid place-items-center overflow-hidden bg-pitch-700 text-xs font-bold text-mute ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>{fallback ?? initialsOf(alt)}</div>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={`${/\bobject-(contain|fill|none)\b/.test(className) ? '' : 'object-cover object-top'} ${className}`} onError={() => setBroken(true)} />;
}

export const PosChip = ({ pos }: { pos?: string | null }) => <span className={`chip ${POS_COLOR[pos ?? ''] ?? 'bg-white/5 text-mute'}`}>{pos ?? NI}</span>;
export const StatusChip = ({ status, note }: { status?: string | null; note?: string | null }) => (
  <span title={note ?? undefined} className={`chip ${STATUS_COLOR[status ?? 'nao_informado']}`}>{STATUS_LABEL[status ?? 'nao_informado']}</span>
);

export function Section({ title, kicker, action, children }: { title: string; kicker?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          {kicker && <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-flood">{kicker}</div>}
          <h2 className="h-display text-2xl">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export const Loading = ({ label = 'Carregando…' }: { label?: string }) => (
  <div className="flex items-center gap-3 p-6 text-sm text-mute"><span className="h-3 w-3 animate-ping rounded-full bg-flood" />{label}</div>
);
export const ErrorBox = ({ error }: { error: string }) => <div className="card border-coral/30 p-4 text-sm text-coral">{error}</div>;
export function Empty({ title, children, icon: Icon = Inbox }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="card p-8 text-center">
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl border border-white/8 bg-white/4 text-mute"><Icon className="h-5 w-5" strokeWidth={1.75} /></div>
      <div className="h-display text-xl text-chalk/80">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-mute">{children}</div>}
    </div>
  );
}

export function Toast({ msg }: { msg: { text: string; kind: 'ok' | 'err' } | null }) {
  if (!msg) return null;
  return (
    <div role="status" className={`fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-3 text-sm font-semibold shadow-2xl md:bottom-6 ${msg.kind === 'ok' ? 'bg-flood text-pitch-950' : 'bg-coral text-white'}`}>
      {msg.text}
    </div>
  );
}

/** Inclina o cartão de leve na direção do ponteiro. */
const inclina = {
  onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect(), s = e.currentTarget.style;
    s.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 7}deg`); s.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 7}deg`);
  },
  onPointerLeave: (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.style.removeProperty('--rx'); e.currentTarget.style.removeProperty('--ry'); },
};

export function Stat({ label, value, accent, icon: Icon, hint, destaque, children }: { label: string; value: ReactNode; accent?: boolean; icon?: LucideIcon; hint?: ReactNode; destaque?: boolean; children?: ReactNode }) {
  return (
    <div {...inclina} className={`stat3d flex flex-col rounded-[22px] border p-4 ${accent ? 'stat3d-cor border-flood/35' : 'border-white/8'} ${destaque ? 'stat3d-destaque' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div className={`text-sm font-semibold ${accent ? 'text-chalk' : 'text-mute'}`}>{label}</div>
        {Icon && <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${accent ? 'bg-flood text-pitch-950' : 'bg-white/6 text-chalk'}`}><Icon className="h-[18px] w-[18px]" strokeWidth={2} /></div>}
      </div>
      <div className={`h-display mt-2 leading-none tabular-nums ${destaque ? 'text-6xl md:text-7xl' : 'text-3xl'} ${accent ? 'text-flood' : ''}`}>{value}</div>
      {children}
      {hint && <div className="mt-auto pt-2 text-[13px] text-mute">{hint}</div>}
    </div>
  );
}

export function Crest({ crest, size = 40 }: { crest?: { shape?: string; primary?: string; secondary?: string; initials?: string } | null; size?: number }) {
  const p = crest?.primary ?? '#173528';
  const s = crest?.secondary ?? '#d9ff4a';
  const shape = crest?.shape ?? 'escudo';
  const path = shape === 'circulo' ? <circle cx="50" cy="50" r="46" /> : shape === 'diamante' ? <path d="M50 4 L96 50 L50 96 L4 50 Z" /> : <path d="M50 4 L92 16 V52 C92 74 72 90 50 96 C28 90 8 74 8 52 V16 Z" />;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <g fill={p} stroke={s} strokeWidth="5">{path}</g>
      <path d="M8 46 H92" stroke={s} strokeWidth="6" opacity="0.5" clipPath="none" />
      <text x="50" y="62" textAnchor="middle" fontFamily="Barlow Condensed" fontWeight="800" fontSize="32" fill={s}>{crest?.initials ?? '?'}</text>
    </svg>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-2 text-sm">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Anterior</button>
      <span className="text-mute">{page} de {pages}</span>
      <button className="btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Próxima</button>
    </div>
  );
}
