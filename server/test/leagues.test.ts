import { describe, expect, it } from 'vitest';
import { ACTIVE_LEAGUE_KEYS, countingMatches, isActiveLeague, REMOVED_LEAGUES_CUTOFF } from '../src/config/leagues.js';

describe('ligas em jogo', () => {
  it('só La Liga, Serie A e Premier League seguem no jogo', () => {
    expect([...ACTIVE_LEAGUE_KEYS].sort()).toEqual(['PD', 'PL', 'SA']);
    expect(isActiveLeague('BL1')).toBe(false);
    expect(isActiveLeague('FL1')).toBe(false);
    expect(isActiveLeague(undefined)).toBe(false);
  });

  it('jogos das ligas que saíram contam só antes do início da rodada 16', () => {
    expect(REMOVED_LEAGUES_CUTOFF.toISOString()).toBe('2026-12-15T03:00:00.000Z');
    const q = countingMatches({ status: 'encerrado', $or: [{ home: 1 }, { away: 1 }] });
    expect(q.status).toBe('encerrado');
    expect(q.$or).toEqual([{ home: 1 }, { away: 1 }]); // o $or da consulta continua intacto
    expect(q.$and).toEqual([{ $or: [{ leagueKey: { $in: ['PL', 'PD', 'SA'] } }, { kickoff: { $lt: REMOVED_LEAGUES_CUTOFF } }] }]);
  });
});
