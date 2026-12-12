import { describe, expect, it } from 'vitest';
import { eventLines } from '../src/services/push.js';

describe('texto dos alertas', () => {
  it('gol, assistência e amarelo', () => expect(eventLines('Raphinha', { goals: 1, assists: 1, yellow: 1 })).toEqual(['⚽ Gol de Raphinha', '🅰️ Assistência de Raphinha', '🟨 Cartão amarelo para Raphinha']));
  it('dois gols', () => expect(eventLines('Haaland', { goals: 2 })).toEqual(['⚽ 2 gols de Haaland']));
  it('vermelho substitui o amarelo', () => expect(eventLines('X', { yellow: 2, secondYellow: 1 })).toEqual(['🟥 Cartão vermelho para X']));
  it('nada a avisar', () => expect(eventLines('X', {})).toEqual([]));
});
