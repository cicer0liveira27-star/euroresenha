import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING } from '../src/scoring/defaults.js';
import { initialPrice, priceAfterRound, scoreLine } from '../src/scoring/engine.js';
import { DEFAULT_GAME_CONFIG } from '../src/scoring/defaults.js';

const base = { minutes: 90, goals: 0, assists: 0, yellow: 0, red: 0 };

describe('motor de pontuação', () => {
  it('quem não entrou em campo não pontua', () => {
    expect(scoreLine({ ...base, minutes: 0, position: 'ATA', goals: 3 }, DEFAULT_SCORING).points).toBe(0);
  });
  it('atacante: gol + assistência + amarelo', () => {
    const r = scoreLine({ ...base, position: 'ATA', goals: 1, assists: 1, yellow: 1 }, DEFAULT_SCORING);
    // 1 participação + 1 (60+) + 4 gol + 3 assist. − 1 amarelo
    expect(r.points).toBe(8);
    expect(r.breakdown.map((b) => b.rule)).toEqual(['appearance', 'minutes60', 'goal', 'assist', 'yellow']);
  });
  it('goleiro: jogo sem sofrer gol e defesas (a cada 3)', () => {
    const r = scoreLine({ ...base, position: 'GOL', saves: 7, goalsConceded: 0, cleanSheet: true }, DEFAULT_SCORING);
    // 2 + 4 clean sheet + 2 (7 defesas / 3)
    expect(r.points).toBe(8);
  });
  it('zagueiro: gols sofridos a cada 2 e gol contra', () => {
    const r = scoreLine({ ...base, position: 'ZAG', goalsConceded: 5, ownGoals: 1, cleanSheet: false }, DEFAULT_SCORING);
    // 2 − 2 (5/2) − 2 gol contra
    expect(r.points).toBe(-2);
  });
  it('clean sheet exige 60 minutos', () => {
    const r = scoreLine({ ...base, minutes: 30, position: 'ZAG', cleanSheet: true, goalsConceded: 0 }, DEFAULT_SCORING);
    expect(r.points).toBe(1);
  });
  it('segundo amarelo conta como vermelho, sem somar o amarelo', () => {
    const r = scoreLine({ ...base, position: 'MEI', yellow: 2, secondYellow: 1, red: 0 }, DEFAULT_SCORING);
    expect(r.breakdown.find((b) => b.rule === 'red')?.points).toBe(-3);
    expect(r.breakdown.find((b) => b.rule === 'yellow')?.qty).toBe(1);
  });
  it('dado não informado pela fonte (null) não pontua nem penaliza', () => {
    const r = scoreLine({ ...base, position: 'GOL', saves: null, penaltiesSaved: null, goalsConceded: null }, DEFAULT_SCORING);
    expect(r.points).toBe(2);
  });
  it('regra configurável: mudar valor muda a pontuação sem mexer no código', () => {
    const rules = DEFAULT_SCORING.map((r) => (r.key === 'shotOnTarget' ? { ...r, points: 0.5 } : r));
    expect(scoreLine({ ...base, position: 'ATA', shotsOnTarget: 4 }, rules).points).toBe(4);
  });
  it('regra desativada é ignorada', () => {
    const rules = DEFAULT_SCORING.map((r) => (r.key === 'goal' ? { ...r, enabled: false } : r));
    expect(scoreLine({ ...base, position: 'ATA', goals: 2 }, rules).points).toBe(2);
  });
  it('contribuições defensivas por posição', () => {
    expect(scoreLine({ ...base, position: 'ZAG', tackles: 6, interceptions: 4, goalsConceded: 1 }, DEFAULT_SCORING).points).toBe(4);
    expect(scoreLine({ ...base, position: 'MEI', tackles: 6, interceptions: 4 }, DEFAULT_SCORING).points).toBe(2);
  });
});

describe('preços (créditos CR)', () => {
  const p = DEFAULT_GAME_CONFIG.pricing;
  it('preço inicial = base + média × fator, com limites', () => {
    expect(initialPrice('ATA', 0, p)).toBe(6.5);
    expect(initialPrice('MEI', 4, p)).toBe(7.5);
    expect(initialPrice('ATA', 100, p)).toBe(20);
  });
  it('variação por rodada é limitada', () => {
    expect(priceAfterRound(6, 20, 2, p)).toBe(6.5);
    expect(priceAfterRound(6, -5, 2, p)).toBe(5.5);
    expect(priceAfterRound(2, -5, 2, p)).toBe(2);
  });
});
