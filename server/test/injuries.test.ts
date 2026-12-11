import { describe, expect, it } from 'vitest';
import { parseHlDate } from '../src/providers/highlightly.js';

// a mesma leitura de data usada em expireInjuries (dd.mm.aaaa)
describe('lesões', () => {
  it('lê dd.mm.aaaa', () => expect(parseHlDate('23.10.2019')).toBe(Date.UTC(2019, 9, 23)));
  it('retorno no passado é lesão vencida', () => expect((parseHlDate('26.11.2016') ?? 0) < Date.UTC(2026, 11, 10)).toBe(true));
});
