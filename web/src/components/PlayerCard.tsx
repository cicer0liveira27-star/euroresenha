import { Link } from 'react-router-dom';
import { cr, LEAGUE_FLAG, NI, pts } from '../lib/format';
import { Img, PosChip, StatusChip } from './ui';
import { NextMatch, type NextMatchInfo } from './NextMatch';

export interface PlayerLite {
  _id: string; name: string; photo?: string; position?: string; price?: number; status?: string; statusNote?: string; nationality?: string;
  club?: { _id?: string; name: string; shortName?: string; crest?: string; leagueKey?: string } | null; leagueKey?: string;
  seasonStats?: { points: number; avgPoints: number; games: number; goals: number; assists: number };
  nextMatches?: NextMatchInfo[];
}

export function PlayerCard({ p, action }: { p: PlayerLite; action?: React.ReactNode }) {
  return (
    <div className="card group flex flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-flood/30 hover:shadow-[0_12px_32px_-16px_rgba(217,255,74,0.25)] motion-reduce:hover:translate-y-0">
      <div className="relative flex items-center gap-3 p-3">
        <Img src={p.photo} alt={p.name} className="h-14 w-14 shrink-0 rounded-xl ring-1 ring-white/10" />
        <div className="min-w-0 flex-1">
          <Link to={`/jogador/${p._id}`} className="block truncate font-semibold hover:text-flood">{p.name}</Link>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-mute">
            <Img src={p.club?.crest} alt={p.club?.name ?? ''} className="h-4 w-4 rounded-sm bg-transparent" fallback=" " />
            <span className="truncate">{p.club?.shortName ?? p.club?.name ?? NI}</span>
            <span>{LEAGUE_FLAG[p.club?.leagueKey ?? p.leagueKey ?? ''] ?? ''}</span>
          </div>
          <NextMatch matches={p.nextMatches} className="mt-0.5" />
          <div className="mt-1.5 flex flex-wrap gap-1"><PosChip pos={p.position} /><StatusChip status={p.status} note={p.statusNote} /></div>
        </div>
      </div>
      <div className="mt-auto grid grid-cols-3 border-t border-white/6 text-center">
        <div className="p-2"><div className="text-[10px] uppercase text-mute">Preço</div><div className="h-display text-lg text-flood">{cr(p.price)}</div></div>
        <div className="border-x border-white/6 p-2"><div className="text-[10px] uppercase text-mute">Pontos</div><div className="h-display text-lg">{pts(p.seasonStats?.points ?? 0)}</div></div>
        <div className="p-2"><div className="text-[10px] uppercase text-mute">Média</div><div className="h-display text-lg">{pts(p.seasonStats?.avgPoints ?? 0)}</div></div>
      </div>
      {action && <div className="border-t border-white/6 p-2">{action}</div>}
    </div>
  );
}
