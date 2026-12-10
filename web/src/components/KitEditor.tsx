import { useState } from 'react';
import { Dices } from 'lucide-react';
import { Kit, SponsorBadge } from './Kit';
import { COLLARS, PATTERNS, PRESETS, randomKit, SPONSORS, SWATCHES, sponsorById, type Kit as KitT } from '../lib/kit';

const TABS = [
  { id: 'prontos', label: 'Prontos' },
  { id: 'estampa', label: 'Estampa' },
  { id: 'cores', label: 'Cores' },
  { id: 'gola', label: 'Gola' },
  { id: 'patrocinio', label: 'Patrocínio' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const same = (a: KitT, b: KitT) => (Object.keys(b) as (keyof KitT)[]).every((k) => a[k]?.toLowerCase() === b[k]?.toLowerCase());

function Option({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label: string }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold transition-colors ${active ? 'border-flood bg-flood/10 text-flood' : 'border-white/8 text-chalk/80 hover:border-white/20 hover:bg-white/4'}`}>
      {children}<span className="leading-tight">{label}</span>
    </button>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {SWATCHES.map((c) => (
          <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={value.toLowerCase() === c}
            onClick={() => onChange(c)} style={{ background: c }}
            className={`h-7 w-7 rounded-full border transition-transform ${value.toLowerCase() === c ? 'scale-110 border-flood ring-2 ring-flood/60' : 'border-white/20 hover:scale-105'}`} />
        ))}
        <label className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-white/30 text-xs text-mute" title="Outra cor">
          +<input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label}: outra cor`} />
        </label>
      </div>
    </div>
  );
}

/** Estúdio de camisa: modelos prontos, estampa, cores, gola e patrocinador. */
export function KitEditor({ value, onChange, badge }: { value: KitT; onChange: (k: KitT) => void; badge?: string }) {
  const [tab, setTab] = useState<Tab>('prontos');
  const set = (patch: Partial<KitT>) => onChange({ ...value, ...patch });
  const sponsor = sponsorById(value.sponsor);
  return (
    <div className="grid gap-5 md:grid-cols-[220px_1fr]">
      <div className="flex flex-col items-center gap-3">
        <div className="pitch-lines grid w-full place-items-center rounded-2xl border border-white/10 py-5">
          <Kit kit={value} size={180} badge={badge} className="drop-shadow-[0_14px_24px_rgba(0,0,0,0.45)]" />
        </div>
        <div className="w-full text-center">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-flood">Patrocínio master</div>
          <div className="font-semibold">{sponsor.name}</div>
          <p className="text-xs text-mute">{sponsor.tagline}</p>
        </div>
        <button type="button" className="btn-ghost w-full" onClick={() => onChange(randomKit())}><Dices className="h-4 w-4" />Sortear camisa</button>
      </div>

      <div className="min-w-0">
        <div role="tablist" aria-label="Partes da camisa" className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-pitch-950/60 p-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${tab === t.id ? 'bg-flood text-pitch-950' : 'text-mute hover:text-chalk'}`}>{t.label}</button>
          ))}
        </div>

        {tab === 'prontos' && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
            {PRESETS.map((p) => (
              <Option key={p.name} label={p.name} active={same(value, p.kit)} onClick={() => onChange(p.kit)}><Kit kit={p.kit} size={64} /></Option>
            ))}
          </div>
        )}

        {tab === 'estampa' && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {PATTERNS.map((p) => (
              <Option key={p.id} label={p.label} active={value.pattern === p.id} onClick={() => set({ pattern: p.id })}><Kit kit={{ ...value, pattern: p.id }} size={56} showSponsor={false} /></Option>
            ))}
          </div>
        )}

        {tab === 'cores' && (
          <div className="space-y-4">
            <ColorRow label="Cor principal" value={value.primary} onChange={(primary) => set({ primary })} />
            <ColorRow label="Cor da estampa" value={value.secondary} onChange={(secondary) => set({ secondary })} />
            <ColorRow label="Gola e punhos" value={value.tertiary} onChange={(tertiary) => set({ tertiary })} />
          </div>
        )}

        {tab === 'gola' && (
          <div className="grid grid-cols-3 gap-2 sm:max-w-sm">
            {COLLARS.map((c) => (
              <Option key={c.id} label={c.label} active={value.collar === c.id} onClick={() => set({ collar: c.id })}><Kit kit={{ ...value, collar: c.id }} size={64} showSponsor={false} /></Option>
            ))}
          </div>
        )}

        {tab === 'patrocinio' && (
          <div className="grid max-h-[360px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {SPONSORS.map((s) => (
              <button key={s.id} type="button" aria-pressed={value.sponsor === s.id} onClick={() => set({ sponsor: s.id })}
                className={`flex items-center gap-3 rounded-xl border p-2 text-left transition-colors ${value.sponsor === s.id ? 'border-flood bg-flood/10' : 'border-white/8 hover:border-white/20 hover:bg-white/4'}`}>
                <SponsorBadge s={s} />
                <div className="min-w-0">
                  <div className={`truncate text-sm font-semibold ${value.sponsor === s.id ? 'text-flood' : ''}`}>{s.icon && <span aria-hidden className="mr-1">{s.icon}</span>}{s.name}</div>
                  <div className="line-clamp-2 text-[11px] text-mute">{s.tagline}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
