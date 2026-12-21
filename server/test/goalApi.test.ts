import { describe, expect, it } from 'vitest';
import { completeFromHighlightly, goalConceded, goalPlayerLines, goalStatsComplete, ownGoals } from '../src/providers/goalApi.js';
import { scoreLine } from '../src/scoring/engine.js';
import { DEFAULT_SCORING } from '../src/scoring/defaults.js';

// Man City 3x3 Chelsea (12/12), como a GOAL API devolve
const events = [
  { time: '20', type: 'GOAL', awayScorer: 'L. Colwill', score: '0 - 1' },
  { time: '52', type: 'GOAL', homeScorer: 'E. Haaland', score: '1 - 1' },
  { time: '62', type: 'GOAL', homeScorer: 'I. Ndiaye', score: '2 - 1' },
  { time: '75', type: 'GOAL', awayScorer: 'M. Rogers', score: '2 - 2' },
  { time: '78', type: 'GOAL', awayScorer: 'C. Palmer', score: '2 - 3' },
  { time: '84', type: 'GOAL', homeScorer: 'L. Colwill (o.g.)', score: '3 - 3' },
];
const p = (o: any) => ({ isSubstitute: false, minutesPlayed: '90', shotsTotal: '0', shotsOnGoal: '0', goals: '0', assists: '0', offsides: '0', foulsDrawn: '0', foulsCommitted: '0', tackles: '0', saves: '0', yellowCards: '0', redCards: '0', ...o });

describe('GOAL API', () => {
  it('gols sofridos por lado e minuto, pelo placar', () => {
    const c = goalConceded(events);
    expect(c.filter((g) => g.side === 'home').map((g) => g.minute)).toEqual([20, 75, 78]);
    expect(c.filter((g) => g.side === 'away').map((g) => g.minute)).toEqual([52, 62, 84]);
  });
  it('gol contra vai para o jogador do outro lado', () => {
    expect(ownGoals(events)).toEqual([{ side: 'away', name: 'L. Colwill' }]);
  });
  it('linhas: scouts, SG/GS com o jogador em campo, gol contra', () => {
    const lines = goalPlayerLines({
      home: [p({ playerName: 'Rúben Dias', playerPosition: 'Defenders', tackles: '3', foulsCommitted: '2', foulsDrawn: '1', hitWoodwork: '1' })],
      away: [
        p({ playerName: 'Levi Colwill', playerPosition: 'Defenders' }),
        p({ playerName: 'Malo Gusto', playerPosition: 'Defenders', isSubstitute: true, minutesPlayed: '14' }), // entrou aos 76
      ],
    }, events, 90);
    const dias = lines.find((l) => l.name === 'Rúben Dias')!.line;
    expect(dias).toMatchObject({ tackles: 3, foulsCommitted: 2, foulsSuffered: 1, shotsPost: 1, goalsConceded: 3, cleanSheet: false });
    const colwill = lines.find((l) => l.name === 'Levi Colwill')!.line;
    expect(colwill.ownGoals).toBe(1);
    const gusto = lines.find((l) => l.name === 'Malo Gusto')!.line;
    expect(gusto.goalsConceded).toBe(1); // só o gol dos 84
    const pts = scoreLine({ ...dias, position: 'ZAG' } as any, DEFAULT_SCORING);
    expect(pts.breakdown.map((b) => b.rule)).toEqual(expect.arrayContaining(['tackle', 'foulCommitted', 'foulSuffered', 'shotPost']));
  });
  it('estatística parada aos 87 min não fecha o jogo logo após o apito', () => {
    expect(goalStatsComplete(87, 138)).toBe(false); // Deportivo 0x3 Real Madrid (20/12)
    expect(goalStatsComplete(90, 115)).toBe(true);
    expect(goalStatsComplete(87, 205)).toBe(true); // a fonte travou: fecha antes das 4h
    expect(goalStatsComplete(70, 230)).toBe(false);
  });
  it('Highlightly acrescenta o cartão que faltou e nunca retira', () => {
    const mbappe = { position: 'ATA', minutes: 87, goals: 2, assists: 1, shotsTotal: 5, shotsOnTarget: 4, shotsOffTarget: 1, foulsCommitted: 3, foulsSuffered: 0, offsides: 2, yellow: 0, red: 0 };
    const before = scoreLine(mbappe as any, DEFAULT_SCORING);
    const after = scoreLine({ ...mbappe, ...completeFromHighlightly(mbappe, { foulsSuffered: 0, yellow: 1, red: 0 }) } as any, DEFAULT_SCORING);
    expect(before.points).toBe(23.1);
    expect(after.points).toBe(22.1);
    expect(completeFromHighlightly({ yellow: 1, red: 0 }, { yellow: 0, red: 0 })).toMatchObject({ yellow: 1 });
  });
});
