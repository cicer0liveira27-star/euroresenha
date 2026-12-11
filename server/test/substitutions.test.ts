import { describe, expect, it } from 'vitest';
import { applySubstitutions } from '../src/scoring/substitutions.js';

const pos: Record<string, any> = { g1: 'GOL', z1: 'ZAG', z2: 'ZAG', rg: 'GOL', rz: 'ZAG', ra: 'ATA', a1: 'ATA' };
const run = (played: string[], settled: string[] = Object.keys(pos)) =>
  applySubstitutions(['g1', 'z1', 'z2', 'a1'], { GOL: 'rg', ZAG: 'rz', ATA: 'ra' }, (id) => pos[id], (id) => played.includes(id), (id) => settled.includes(id));

describe('reservas', () => {
  it('reserva entra no lugar de quem não jogou, mesma posição', () => {
    expect(run(['g1', 'z2', 'a1', 'rz'])).toEqual([{ player: 'g1' }, { player: 'rz', subFor: 'z1' }, { player: 'z2' }, { player: 'a1' }]);
  });
  it('reserva que também não jogou não entra', () => expect(run(['g1', 'z2', 'a1'])[1]).toEqual({ player: 'z1' }));
  it('reserva entra uma vez só', () => {
    const r = run(['g1', 'a1', 'rz']);
    expect(r.filter((x) => x.subFor).length).toBe(1);
  });
  it('jogo do titular ainda sem estatística: não substitui', () => expect(run(['g1', 'z2', 'a1', 'rz'], ['g1', 'z2', 'a1', 'rz'])[1]).toEqual({ player: 'z1' }));
});

describe('reserva de luxo', () => {
  const pts: Record<string, number> = { g1: 5, z1: 2, z2: 6, a1: 9, rz: 4, rg: 8, ra: 1 };
  const lux = (pos: any, captain: string | null = null) =>
    applySubstitutions(['g1', 'z1', 'z2', 'a1'], { GOL: 'rg', ZAG: 'rz', ATA: 'ra' }, (id) => pos2[id], () => true, () => true, { pos, pointsOf: (id) => pts[id], captain });
  const pos2: Record<string, any> = { g1: 'GOL', z1: 'ZAG', z2: 'ZAG', rg: 'GOL', rz: 'ZAG', ra: 'ATA', a1: 'ATA' };
  it('troca o pior da posição se o reserva pontuar mais', () => expect(lux('ZAG')[1]).toEqual({ player: 'rz', subFor: 'z1', luxury: true }));
  it('não troca se o reserva pontuar menos', () => expect(lux('ATA').some((e) => e.luxury)).toBe(false));
  it('não troca o capitão', () => expect(lux('GOL', 'g1').some((e) => e.luxury)).toBe(false));
});
