import { describe, expect, it } from 'vitest';
import { tallyEvents } from '../src/providers/apiFootball.js';
import { samePerson } from '../src/services/linking.js';

describe('lances ao vivo (API-Football)', () => {
  const ev = [
    { type: 'Goal', detail: 'Normal Goal', team: { id: 1 }, player: { name: 'L. Yamal' }, assist: { name: 'Pedri' } },
    { type: 'Goal', detail: 'Penalty', team: { id: 1 }, player: { name: 'L. Yamal' }, assist: { name: null } },
    { type: 'Goal', detail: 'Own Goal', team: { id: 2 }, player: { name: 'D. Carvajal' } },
    { type: 'Goal', detail: 'Missed Penalty', team: { id: 2 }, player: { name: 'K. Mbappé' } },
    { type: 'Card', detail: 'Yellow Card', team: { id: 2 }, player: { name: 'K. Mbappé' } },
    { type: 'Card', detail: 'Second Yellow card', team: { id: 1 }, player: { name: 'Gavi' } },
    { type: 'subst', detail: 'Substitution 1', team: { id: 1 }, player: { name: 'Olmo' } },
  ];
  const t = Object.fromEntries(tallyEvents(ev as any).map((r) => [r.name, r]));
  it('gols e assistência', () => { expect(t['L. Yamal'].goals).toBe(2); expect(t['Pedri'].assists).toBe(1); });
  it('gol contra e pênalti perdido não contam como gol', () => { expect(t['D. Carvajal']).toMatchObject({ goals: 0, ownGoals: 1 }); expect(t['K. Mbappé']).toMatchObject({ goals: 0, penaltiesMissed: 1, yellow: 1 }); });
  it('segundo amarelo vira vermelho', () => expect(t['Gavi']).toMatchObject({ red: 1, secondYellow: 1 }));
  it('substituição é ignorada', () => expect(t['Olmo']).toBeUndefined());
  it('nome curto da API casa com o do elenco', () => expect(samePerson({ name: 'Lamine Yamal' }, { name: 'L. Yamal' })).toBe(true));
});
