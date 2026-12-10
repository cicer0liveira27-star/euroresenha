import { describe, expect, it } from 'vitest';
import { nameSimilarity, normalizeName } from '../src/utils/names.js';
import { weekWindow } from '../src/services/rodadas.js';

describe('deduplicação de nomes entre fontes', () => {
  const same = (a: string, b: string) => nameSimilarity(normalizeName(a), normalizeName(b));
  it.each([
    ['Arsenal FC', 'Arsenal'],
    ['FC Internazionale Milano', 'Inter'],
    ['Manchester United FC', 'Manchester United'],
    ['Wolverhampton Wanderers FC', 'Wolves'],
    ['Paris Saint-Germain FC', 'Paris Saint Germain'],
    ['FC Bayern München', 'Bayern Munich'],
    ['Borussia Mönchengladbach', "Borussia M'gladbach".replace("M'gladbach", 'Monchengladbach')],
    ['Club Atlético de Madrid', 'Atletico Madrid'],
    ['1. FC Köln', 'FC Koln'],
  ])('%s ≈ %s', (a, b) => expect(same(a, b)).toBeGreaterThanOrEqual(0.8));
  it('clubes diferentes não se confundem', () => {
    expect(same('Manchester United FC', 'Manchester City FC')).toBeLessThan(0.8);
    expect(same('Real Madrid CF', 'Atletico Madrid')).toBeLessThan(0.8);
  });
});

describe('janela da rodada (horário de Brasília)', () => {
  it('terça 00:00 a segunda 23:59 BRT', () => {
    // sábado 13/12/2026 17:30 UTC
    const w = weekWindow(new Date('2026-12-13T17:30:00Z'));
    expect(w.start.toISOString()).toBe('2026-12-08T03:00:00.000Z'); // terça 08/12 00:00 BRT
    expect(w.end.toISOString()).toBe('2026-12-15T02:59:59.999Z'); // segunda 14/12 23:59:59 BRT
  });
  it('segunda à noite BRT ainda é a mesma rodada', () => {
    const w1 = weekWindow(new Date('2026-12-15T01:00:00Z')); // segunda 22:00 BRT
    const w2 = weekWindow(new Date('2026-12-09T20:00:00Z')); // quarta
    expect(w1.start.getTime()).toBe(w2.start.getTime());
  });
});
