import { describe, expect, it } from 'vitest';
import { coachMatchPoints } from '../src/services/coaches.js';
import { mapFdPosition } from '../src/providers/footballData.js';

describe('técnico', () => {
  it('(soma dos atletas ÷ 11) + 1 na vitória', () => {
    expect(coachMatchPoints([10, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0], true)).toBe(3); // 22/11 + 1
    expect(coachMatchPoints([10, 5, 3, 2, 1, 1], false)).toBe(2);
  });
  it('cartões dos atletas não são descontados à parte', () => {
    // a nota do atleta já inclui o cartão; o técnico só divide a soma
    expect(coachMatchPoints([-1, 12], false)).toBe(1);
  });
  it('sanidade: módulo da football-data segue carregando', () => expect(mapFdPosition('Goalkeeper')).toBe('GOL'));
});
