import { describe, expect, it } from 'vitest';
import { concededGoals, playerLines, type AfFixture } from '../src/providers/apiFootball.js';
import { scoreLine } from '../src/scoring/engine.js';
import { DEFAULT_SCORING } from '../src/scoring/defaults.js';

const st = (o: any) => [{ games: { minutes: 70, substitute: false }, shots: { total: 0, on: 0 }, goals: { total: 0, assists: 0, saves: 0, conceded: 0 }, tackles: {}, fouls: {}, cards: { yellow: 0, red: 0 }, penalty: {}, ...o }];
const fx: AfFixture = {
  fixture: { id: 1, date: '2026-12-12T14:30:00Z', status: { short: '2H', elapsed: 70 } },
  league: { id: 78 },
  teams: { home: { id: 165, name: 'Borussia Dortmund' }, away: { id: 157, name: 'Bayern München' } },
  goals: { home: 0, away: 1 },
  events: [{ time: { elapsed: 55 }, team: { id: 157 }, player: { name: 'H. Kane' }, assist: { name: 'M. Olise' }, type: 'Goal', detail: 'Normal Goal' }],
  players: [
    { team: { id: 165 }, players: [
      { player: { id: 10, name: 'G. Kobel' }, statistics: st({ goals: { total: 0, saves: 3, conceded: 1 } }) },
      { player: { id: 11, name: 'N. Schlotterbeck' }, statistics: st({ tackles: { total: 2, interceptions: 1 }, fouls: { committed: 1, drawn: 2 }, penalty: { commited: 1 } }) },
      { player: { id: 12, name: 'J. Ryerson' }, statistics: st({ games: { minutes: 40, substitute: false } }) }, // saiu aos 40
    ] },
    { team: { id: 157 }, players: [
      { player: { id: 20, name: 'H. Kane' }, statistics: st({ shots: { total: 4, on: 2 }, goals: { total: 1 }, offsides: 2, penalty: { won: 1 } }) },
    ] },
  ],
};

describe('API-Football: estatística ao vivo', () => {
  it('gol do Bayern conta como gol sofrido do Dortmund', () => {
    expect(concededGoals(fx)).toEqual([{ teamId: 165, minute: 55 }]);
  });
  it('zagueiro em campo perde o SG e leva GS; quem saiu antes do gol mantém o SG', () => {
    const l = playerLines(fx);
    const sch = l.find((x) => x.afId === 11)!.line;
    expect(sch.cleanSheet).toBe(false);
    expect(sch.goalsConceded).toBe(1);
    const pts = scoreLine({ ...sch, position: 'ZAG' } as any, DEFAULT_SCORING);
    expect(pts.breakdown.map((b) => b.rule)).not.toContain('cleanSheet');
    expect(pts.breakdown.find((b) => b.rule === 'penaltyCommitted')?.points).toBe(-1);
    expect(pts.breakdown.map((b) => b.rule)).not.toContain('goalsConceded'); // zagueiro só perde o SG
    const gk = scoreLine({ ...l.find((x) => x.afId === 10)!.line, position: 'GOL' } as any, DEFAULT_SCORING);
    expect(gk.breakdown.find((b) => b.rule === 'goalsConceded')?.points).toBe(-1);
    const ry = l.find((x) => x.afId === 12)!.line;
    expect(ry.cleanSheet).toBe(true);
  });
  it('atacante: gol, finalizações, impedimento e pênalti sofrido pontuam', () => {
    const k = playerLines(fx).find((x) => x.afId === 20)!.line;
    const pts = scoreLine({ ...k, position: 'ATA' } as any, DEFAULT_SCORING);
    const by = Object.fromEntries(pts.breakdown.map((b) => [b.rule, b.qty]));
    expect(by).toMatchObject({ goal: 1, shotSaved: 1, shotOff: 2, offside: 2, penaltyWon: 1 });
  });
  it('gol contra é atribuído pelo placar', () => {
    const og: AfFixture = { ...fx, goals: { home: 0, away: 1 }, events: [{ time: { elapsed: 30 }, team: { id: 165 }, player: { name: 'X' }, type: 'Goal', detail: 'Own Goal' }] };
    expect(concededGoals(og)[0].teamId).toBe(165);
    const og2: AfFixture = { ...og, events: [{ time: { elapsed: 30 }, team: { id: 157 }, player: { name: 'X' }, type: 'Goal', detail: 'Own Goal' }] };
    expect(concededGoals(og2)[0].teamId).toBe(165);
  });
});
