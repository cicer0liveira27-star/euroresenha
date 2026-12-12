import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING } from '../src/scoring/defaults.js';
import { initialPrice, priceAfterRound, scoreLine } from '../src/scoring/engine.js';
import { DEFAULT_GAME_CONFIG } from '../src/scoring/defaults.js';

const base = { minutes: 90, goals: 0, assists: 0, yellow: 0, red: 0 };

describe('motor de pontuação', () => {
  it('quem não entrou em campo não pontua', () => {
    expect(scoreLine({ ...base, minutes: 0, position: 'ATA', goals: 3 }, DEFAULT_SCORING).points).toBe(0);
  });
  it('atacante: gol + assistência + amarelo (tabela Cartola)', () => {
    const r = scoreLine({ ...base, position: 'ATA', goals: 1, assists: 1, yellow: 1 }, DEFAULT_SCORING);
    expect(r.points).toBe(12); // 8 + 5 − 1
    expect(r.breakdown.map((b) => b.rule)).toEqual(['goal', 'assist', 'yellow']);
  });
  it('goleiro: SG + 7 defesas (1,3 cada)', () => {
    const r = scoreLine({ ...base, position: 'GOL', saves: 7, goalsConceded: 0, cleanSheet: true }, DEFAULT_SCORING);
    expect(r.points).toBe(14.1); // 5 + 9,1
  });
  it('zagueiro não perde ponto por gol sofrido (só o SG); −3 gol contra', () => {
    const r = scoreLine({ ...base, position: 'ZAG', goalsConceded: 5, ownGoals: 1, cleanSheet: false }, DEFAULT_SCORING);
    expect(r.points).toBe(-3);
  });
  it('goleiro: SG +5 sem gol; com gols perde o SG e −1 por gol', () => {
    expect(scoreLine({ ...base, position: 'GOL', goalsConceded: 0, cleanSheet: true }, DEFAULT_SCORING).points).toBe(5);
    expect(scoreLine({ ...base, position: 'GOL', goalsConceded: 1, cleanSheet: false }, DEFAULT_SCORING).points).toBe(-1);
    expect(scoreLine({ ...base, position: 'GOL', goalsConceded: 3, cleanSheet: false }, DEFAULT_SCORING).points).toBe(-3);
  });
  it('SG vale para quem entrou em campo; meia não ganha SG', () => {
    expect(scoreLine({ ...base, minutes: 10, position: 'LAT', cleanSheet: true }, DEFAULT_SCORING).points).toBe(5);
    expect(scoreLine({ ...base, position: 'MEI', cleanSheet: true }, DEFAULT_SCORING).points).toBe(0);
  });
  it('segundo amarelo conta como vermelho, sem somar o amarelo', () => {
    expect(scoreLine({ ...base, position: 'MEI', yellow: 2, secondYellow: 1, red: 0 }, DEFAULT_SCORING).points).toBe(-4); // −1 + −3
  });
  it('finalizações: FD (no alvo sem gol), FF, faltas e impedimento', () => {
    const r = scoreLine({ ...base, position: 'ATA', goals: 1, shotsOnTarget: 3, shotsOffTarget: 2, foulsSuffered: 2, foulsCommitted: 1, offsides: 1, tackles: 2 }, DEFAULT_SCORING);
    // 8 gol + 2×1,2 FD + 2×0,8 FF + 2×0,5 FS − 0,3 FC − 0,1 I + 2×1,5 DS
    expect(r.points).toBe(15.6);
  });
  it('dado não informado pela fonte (null) não pontua nem penaliza', () => {
    expect(scoreLine({ ...base, position: 'GOL', saves: null, goalsConceded: null, shotsOnTarget: null }, DEFAULT_SCORING).points).toBe(0);
  });
  it('regra configurável: mudar valor muda a pontuação sem mexer no código', () => {
    const rules = DEFAULT_SCORING.map((r) => (r.key === 'goal' ? { ...r, points: 10 } : r));
    expect(scoreLine({ ...base, position: 'ATA', goals: 1 }, rules).points).toBe(10);
  });
  it('regra desativada é ignorada', () => {
    const rules = DEFAULT_SCORING.map((r) => (r.key === 'goal' ? { ...r, enabled: false } : r));
    expect(scoreLine({ ...base, position: 'ATA', goals: 1 }, rules).points).toBe(0);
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
