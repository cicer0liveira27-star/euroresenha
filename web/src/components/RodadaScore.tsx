import { Link } from 'react-router-dom';
import { ArrowDownUp } from 'lucide-react';
import { Img } from './ui';
import { pts } from '../lib/format';
import { ScoutChips } from './ScoutChips';

const ORDER = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'];
const FULL: Record<string, string> = { GOL: 'GOL', ZAG: 'ZAG', LAT: 'LAT', MEI: 'MEI', ATA: 'ATA' };

/**
 * Pontuação dos jogadores na rodada (parcial ao vivo enquanto a rodada está em andamento):
 * titulares (com quem entrou do banco), técnico e total do time.
 */
export function RodadaScore({ view, live }: { view: any; live?: boolean }) {
  const l = view?.lineup;
  if (!l) return <p className="card p-4 text-sm text-mute">Este time não tinha escalação válida na rodada {view?.rodada?.number ?? ''}.</p>;
  // da maior para a menor pontuação
  const rows = [...l.players].sort((a: any, b: any) => (b.points ?? 0) - (a.points ?? 0) || ORDER.indexOf(a.info?.position) - ORDER.indexOf(b.info?.position));
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/8 px-4 py-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-mute">Rodada {view.rodada.number} · {live ? 'parcial ao vivo' : 'final'}</div>
          {live && <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-mute"><span className="h-2 w-2 animate-pulse rounded-full bg-flood" aria-hidden />gols e cartões ao vivo a cada ~4 min</div>}
        </div>
        <div className="text-right"><div className="text-[11px] uppercase tracking-wide text-mute">Total</div><div className={`h-display text-3xl ${l.points < 0 ? 'text-coral' : 'text-flood'}`}>{pts(l.points)}</div></div>
      </div>
      <ul className="divide-y divide-white/6">
        {rows.map((e: any) => (
          <li key={e.player} className="flex items-center gap-3 px-4 py-2">
            <span className="w-9 text-[11px] font-bold text-mute">{FULL[e.info?.position] ?? ''}</span>
            <Img src={e.info?.photo} alt={e.info?.name ?? ''} className="h-8 w-8 rounded-full object-cover object-top" />
            <div className="min-w-0 flex-1">
              <Link to={`/jogador/${e.player}`} className="block truncate text-sm font-semibold hover:text-flood">
                {e.info?.name ?? '—'}{e.captain && <span className="ml-1.5 rounded bg-flood px-1 text-[10px] font-black text-pitch-950">C</span>}
              </Link>
              <div className="flex items-center gap-1.5 truncate text-[11px] text-mute">
                {e.info?.club?.crest && <img src={e.info.club.crest} alt="" className="h-3.5 w-3.5 object-contain" />}
                <span className="truncate">{e.info?.club?.shortName ?? e.info?.club?.name}</span>
                {e.subFor && <span className="inline-flex items-center gap-0.5 text-amber-300"><ArrowDownUp className="h-3 w-3" aria-hidden />{e.luxury ? 'luxo' : 'reserva'} no lugar de {e.out}</span>}
                {!e.subFor && !e.played && <span>não jogou (ainda)</span>}
              </div>
              <ScoutChips scouts={e.scouts} className="mt-0.5" />
            </div>
            <span className={`w-14 text-right font-bold tabular-nums ${e.points > 0 ? 'text-flood' : e.points < 0 ? 'text-coral' : 'text-mute'}`}>{pts(e.points)}</span>
          </li>
        ))}
        {l.coach && (
          <li className="flex items-center gap-3 px-4 py-2">
            <span className="w-9 text-[11px] font-bold text-mute">TEC</span>
            {l.coach.club?.crest ? <img src={l.coach.club.crest} alt="" className="h-8 w-8 object-contain" /> : <span className="h-8 w-8" />}
            <div className="min-w-0 flex-1 truncate text-sm font-semibold">{l.coach.name}</div>
            <span className={`w-14 text-right font-bold tabular-nums ${l.coach.points > 0 ? 'text-flood' : 'text-mute'}`}>{pts(l.coach.points)}</span>
          </li>
        )}
      </ul>
      {l.bench && Object.values(l.bench).some(Boolean) && (
        <div className="border-t border-white/8 px-4 py-2 text-[11px] text-mute">
          Banco: {Object.entries(l.bench).filter(([, v]) => v).map(([k, v]: any) => `${k} ${v.info?.name ?? ''} (${pts(v.points)})`).join(' · ')}
        </div>
      )}
    </div>
  );
}
