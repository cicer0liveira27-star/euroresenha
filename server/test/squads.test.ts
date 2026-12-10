import { describe, expect, it } from 'vitest';
import { isSpecificFdPosition, mapFdPosition } from '../src/providers/footballData.js';
import { samePerson } from '../src/services/linking.js';

describe('football-data: posição do elenco', () => {
  it('mapeia termos gerais e detalhados', () => {
    expect(mapFdPosition('Goalkeeper')).toBe('GOL');
    expect(mapFdPosition('Defence')).toBe('ZAG');
    expect(mapFdPosition('Centre-Back')).toBe('ZAG');
    expect(mapFdPosition('Left-Back')).toBe('LAT');
    expect(mapFdPosition('Right-Back')).toBe('LAT');
    expect(mapFdPosition('Midfield')).toBe('MEI');
    expect(mapFdPosition('Defensive Midfield')).toBe('MEI');
    expect(mapFdPosition('Right Winger')).toBe('ATA');
    expect(mapFdPosition('Offence')).toBe('ATA');
    expect(mapFdPosition('Centre-Forward')).toBe('ATA');
    expect(mapFdPosition(null)).toBeUndefined();
  });
  it('genérico x específico', () => {
    expect(isSpecificFdPosition('Defence')).toBe(false);
    expect(isSpecificFdPosition('Left-Back')).toBe(true);
  });
});

describe('mesma pessoa entre fontes', () => {
  it('inicial + sobrenome', () => expect(samePerson({ name: 'A. Gordon' }, { name: 'Anthony Gordon' })).toBe(true));
  it('apelido contido no nome completo', () => expect(samePerson({ name: 'Pedri', fullName: 'Pedro González López' }, { name: 'Pedri' })).toBe(true));
  it('nome igual', () => expect(samePerson({ name: 'Lamine Yamal' }, { name: 'Lamine Yamal' })).toBe(true));
  it('nascimento diferente não é a mesma pessoa', () =>
    expect(samePerson({ name: 'Eric García', birthDate: new Date('2001-01-09') }, { name: 'Eric García', birthDate: new Date('1990-01-01') })).toBe(false));
  it('sobrenome igual com inicial diferente não é', () => expect(samePerson({ name: 'J. Koundé' }, { name: 'Pierre Koundé' })).toBe(false));
  it('nomes diferentes não são', () => expect(samePerson({ name: 'Raphinha' }, { name: 'Lamine Yamal' })).toBe(false));
});
