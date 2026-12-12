import { describe, expect, it } from 'vitest';
import { applyPosition } from '../src/services/positions.js';
import { mapWikidataPositionLabel, wikidataPosition } from '../src/providers/wikimedia.js';

describe('ordem de confiança da posição', () => {
  it('súmula não muda quem já tem posição', () => {
    const p: any = { position: 'ATA', positionSource: 'elenco' };
    expect(applyPosition(p, 'MEI', 'sumula')).toBe(false);
    expect(p.position).toBe('ATA');
  });
  it('fontes automáticas não trocam posição existente (o admin cuida)', () => {
    const p: any = { position: 'MEI', positionSource: 'perfil' };
    expect(applyPosition(p, 'ATA', 'wikidata', 'winger (Wikidata)')).toBe(false);
    expect(p.position).toBe('MEI');
  });
  it('jogador novo, sem posição, é preenchido', () => {
    const p: any = {};
    applyPosition(p, 'ATA', 'elenco');
    expect(p.position).toBe('ATA');
  });
  it('perfil não desfaz o Wikidata', () => {
    const p: any = { position: 'ATA', positionSource: 'wikidata' };
    expect(applyPosition(p, 'MEI', 'perfil')).toBe(false);
  });
  it('admin travado ninguém muda', () => {
    const p: any = { position: 'LAT', positionLocked: true };
    expect(applyPosition(p, 'ZAG', 'wikidata')).toBe(false);
  });
});

describe('rótulos de posição do Wikidata', () => {
  it.each([
    ['goalkeeper', 'GOL'], ['centre-back', 'ZAG'], ['left-back', 'LAT'], ['wing-back', 'LAT'],
    ['defensive midfielder', 'MEI'], ['attacking midfielder', 'MEI'], ['winger', 'ATA'], ['forward', 'ATA'], ['centre-forward', 'ATA'],
  ])('%s → %s', (l, pos) => expect(mapWikidataPositionLabel(l)?.position).toBe(pos));
  it('genérico só vale sem específico', () => {
    const labels = new Map([['Q1', ['midfielder']], ['Q2', ['winger']]]);
    const e: any = { id: 'X', claims: { P413: [{ mainsnak: { datavalue: { value: { id: 'Q1' } } } }, { mainsnak: { datavalue: { value: { id: 'Q2' } } } }] } };
    expect(wikidataPosition(e, labels)).toEqual({ position: 'ATA', label: 'winger' });
  });
});
