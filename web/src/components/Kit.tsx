import { useId } from 'react';
import { DEFAULT_KIT, sponsorById, type Kit as KitT, type Sponsor } from '../lib/kit';

// Camisa desenhada num viewBox 200×210 (frente).
const TORSO = 'M62 22 L82 12 Q100 26 118 12 L138 22 L148 72 L148 190 Q100 199 52 190 L52 72 Z';
const SLEEVE_L = 'M64 21 L18 50 L34 86 L53 74 Z';
const SLEEVE_R = 'M136 21 L182 50 L166 86 L147 74 Z';
const CUFF_L = 'M18 50 L25 46 L41 82 L34 86 Z';
const CUFF_R = 'M182 50 L175 46 L159 82 L166 86 Z';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function Pattern({ kit, gid }: { kit: KitT; gid: string }) {
  const c = kit.secondary;
  switch (kit.pattern) {
    case 'listras': return <>{range(9).map((i) => <rect key={i} x={10 + i * 24} y={0} width={12} height={210} fill={c} />)}</>;
    case 'horizontais': return <>{range(9).map((i) => <rect key={i} x={0} y={22 + i * 24} width={200} height={12} fill={c} />)}</>;
    case 'faixa': return <polygon points="40,6 72,6 172,210 140,210" fill={c} />;
    case 'metade': return <rect x={100} y={0} width={100} height={210} fill={c} />;
    case 'peito': return <rect x={0} y={74} width={200} height={26} fill={c} />;
    case 'v': return <polygon points="56,16 76,16 100,66 124,16 144,16 100,102" fill={c} />;
    case 'xadrez': return <>{range(10).flatMap((r) => range(10).filter((k) => (r + k) % 2 === 0).map((k) => <rect key={`${r}-${k}`} x={k * 22} y={r * 22} width={22} height={22} fill={c} />))}</>;
    case 'risca': return <>{range(15).map((i) => <rect key={i} x={6 + i * 14} y={0} width={2} height={210} fill={c} />)}</>;
    case 'degrade': return <rect x={0} y={0} width={200} height={210} fill={`url(#${gid}-deg)`} />;
    case 'bolinhas': return <>{range(11).flatMap((r) => range(11).map((k) => <circle key={`${r}-${k}`} cx={k * 20 + (r % 2 ? 10 : 0)} cy={r * 20 + 6} r={4.5} fill={c} />))}</>;
    default: return null;
  }
}

function Collar({ kit }: { kit: KitT }) {
  const t = kit.tertiary;
  if (kit.collar === 'v') return <path d="M81 12 L100 42 L119 12" fill="none" stroke={t} strokeWidth={6} strokeLinejoin="round" />;
  if (kit.collar === 'polo') return (
    <g>
      <path d="M100 30 L100 58" stroke={t} strokeWidth={4} />
      <circle cx={100} cy={40} r={1.8} fill={kit.primary} /><circle cx={100} cy={50} r={1.8} fill={kit.primary} />
      <path d="M80 11 L100 30 L90 42 L74 19 Z" fill={t} stroke="rgba(0,0,0,.3)" strokeWidth={1} />
      <path d="M120 11 L100 30 L110 42 L126 19 Z" fill={t} stroke="rgba(0,0,0,.3)" strokeWidth={1} />
    </g>
  );
  return <path d="M81 12 Q100 32 119 12" fill="none" stroke={t} strokeWidth={6} strokeLinecap="round" />;
}

function SponsorPatch({ s }: { s: Sponsor }) {
  if (!s.lines.length) return null;
  const longest = Math.max(...s.lines.map((l) => l.length));
  const fs = Math.min(14, 74 / (longest * 0.56), 30 / s.lines.length);
  const h = s.lines.length * fs * 1.05 + 9;
  const y0 = 122 - h / 2;
  return (
    <g>
      <rect x={58} y={y0} width={84} height={h} rx={3} fill={s.bg} stroke="rgba(0,0,0,.18)" strokeWidth={1} />
      {s.lines.map((l, i) => (
        <text key={i} x={100} y={y0 + 4.5 + fs * 0.88 + i * fs * 1.05} textAnchor="middle" fill={s.fg} fontSize={fs}
          fontFamily={s.serif ? 'Georgia, "Times New Roman", serif' : '"Barlow Condensed", Manrope, sans-serif'} fontWeight={s.serif ? 700 : 800} letterSpacing={s.serif ? 0.3 : 0.6}
          {...(l.length * fs * 0.62 > 72 ? { textLength: 76, lengthAdjust: 'spacingAndGlyphs' } : {})}>
          {l}
        </text>
      ))}
    </g>
  );
}

/** Camisa do time. `badge` mostra a sigla no peito; `showSponsor` liga o patch do patrocinador. */
export function Kit({ kit, size = 120, badge, showSponsor = true, className = '', title }: { kit?: Partial<KitT> | null; size?: number; badge?: string; showSponsor?: boolean; className?: string; title?: string }) {
  const k: KitT = { ...DEFAULT_KIT, ...(kit ?? {}) };
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const sponsor = sponsorById(k.sponsor);
  return (
    <svg width={size} height={(size * 210) / 200} viewBox="0 0 200 210" className={className} role="img" aria-label={title ?? `Camisa${sponsor.lines.length ? ` com patrocínio ${sponsor.name}` : ''}`}>
      <defs>
        <clipPath id={`${gid}-body`}><path d={TORSO} /><path d={SLEEVE_L} /><path d={SLEEVE_R} /></clipPath>
        <linearGradient id={`${gid}-deg`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={k.primary} /><stop offset="1" stopColor={k.secondary} /></linearGradient>
        <linearGradient id={`${gid}-shade`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity=".14" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${gid}-body)`}>
        <rect width={200} height={210} fill={k.primary} />
        <Pattern kit={k} gid={gid} />
        <path d={CUFF_L} fill={k.tertiary} /><path d={CUFF_R} fill={k.tertiary} />
        <rect width={200} height={210} fill={`url(#${gid}-shade)`} />
        <path d="M58 150 Q80 160 74 190 M142 140 Q124 160 130 190" fill="none" stroke="#000" strokeOpacity=".07" strokeWidth={3} />
      </g>
      <g fill="none" stroke="rgba(0,0,0,.45)" strokeWidth={1.5} strokeLinejoin="round"><path d={TORSO} /><path d={SLEEVE_L} /><path d={SLEEVE_R} /></g>
      <Collar kit={k} />
      {badge && (
        <g>
          <path d="M120 44 L134 44 L134 56 Q127 63 120 56 Z" fill={k.tertiary} stroke="rgba(0,0,0,.35)" strokeWidth={1} />
          <text x={127} y={54} textAnchor="middle" fontSize={7} fontWeight={800} fontFamily='"Barlow Condensed", sans-serif' fill={k.primary}>{badge.slice(0, 3)}</text>
        </g>
      )}
      {showSponsor && <SponsorPatch s={sponsor} />}
    </svg>
  );
}

/** Patch do patrocinador fora da camisa (lista do editor). */
export function SponsorBadge({ s }: { s: Sponsor }) {
  if (!s.lines.length) return <div className="grid h-12 w-20 shrink-0 place-items-center rounded-md border border-dashed border-white/20 text-[10px] font-semibold uppercase text-mute">Limpa</div>;
  return (
    <div className="grid h-12 w-20 shrink-0 place-items-center rounded-md px-1 text-center leading-[1.05]" style={{ background: s.bg, color: s.fg, fontFamily: s.serif ? 'Georgia, serif' : undefined }}>
      <span className={s.serif ? 'text-[10px] font-bold' : 'h-display text-[12px]'}>{s.lines.map((l) => <span key={l} className="block">{l}</span>)}</span>
    </div>
  );
}
