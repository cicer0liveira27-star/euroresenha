import { useEffect, useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { api } from '../lib/api';
import { pts } from '../lib/format';
import { playCrowd } from '../lib/pwa';
import { Crest } from './ui';

interface Celeb { rodada: number; points: number; team: string; crest?: any }

const COLORS = ['#d9ff4a', '#6fc3ff', '#ff6b5b', '#ffd43b', '#ffffff', '#51cf66'];

/**
 * Parabéns ao campeão da rodada: aparece no primeiro acesso depois do encerramento e fica pendente
 * até o dono do time fechar (aí o servidor marca como vista e ela não volta).
 */
export function Celebration() {
  const [c, setC] = useState<Celeb | null>(null);
  useEffect(() => {
    api<{ celebration: Celeb | null }>('/team/celebration').then((r) => setC(r.celebration)).catch(() => {});
  }, []);
  useEffect(() => { if (c) playCrowd('gol'); }, [c]);
  useEffect(() => {
    if (!c) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);
  // confete: posição, atraso, duração e cor sorteados uma vez
  const pieces = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 2.5,
    dur: 2.8 + Math.random() * 2.5,
    color: COLORS[i % COLORS.length],
    w: 6 + Math.random() * 6,
    round: Math.random() < 0.3,
  })), []);
  if (!c) return null;
  function close() {
    const n = c!.rodada;
    setC(null);
    api(`/team/celebration/${n}/seen`, { method: 'POST' }).catch(() => {});
  }
  return (
    <div role="dialog" aria-modal="true" aria-label={`Campeão da rodada ${c.rodada}`} className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-pitch-950/85 p-4 backdrop-blur-sm" onClick={close}>
      <div aria-hidden className="pointer-events-none absolute inset-0 motion-reduce:hidden">
        {pieces.map((p, i) => (
          <span key={i} className="confetti" style={{ left: `${p.left}%`, width: p.w, height: p.round ? p.w : p.w * 1.6, background: p.color, borderRadius: p.round ? '999px' : '2px', animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }} />
        ))}
      </div>
      <div className="celebrate-pop card relative w-full max-w-sm border-flood/40 p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <div aria-hidden className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-flood/20 blur-3xl" />
        <div className="trophy-bounce mx-auto mb-3 grid h-20 w-20 place-items-center rounded-full border border-flood/40 bg-flood/10 text-flood">
          <Trophy className="h-10 w-10" strokeWidth={2} />
        </div>
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-flood">Campeão da rodada {c.rodada}</p>
        <h2 className="h-display mt-1 text-3xl">Parabéns!</h2>
        <div className="mt-3 flex items-center justify-center gap-2">
          <Crest crest={c.crest} size={36} />
          <span className="text-lg font-semibold">{c.team}</span>
        </div>
        <p className="mt-2 text-sm text-mute">Você fez <b className="text-chalk">{pts(c.points)} pontos</b>, a maior pontuação da rodada.</p>
        <button className="btn-primary mt-5 w-full" onClick={close} autoFocus>Valeu!</button>
      </div>
    </div>
  );
}
