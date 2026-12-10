import { describe, expect, it, vi } from 'vitest';
import { mapFdMatch, mapFdStatus } from '../src/providers/footballData.js';
import { parseHlDate, mapBoxPlayer, mapHlMatch, mapHlPosition, mapHlStatus, mergeStats, parseScore, HighlightlyProvider } from '../src/providers/highlightly.js';
import { boxScore, matchesPage } from './fixtures/highlightly.js';

vi.mock('../src/providers/http.js', async (orig) => {
  const real = await orig<typeof import('../src/providers/http.js')>();
  return { ...real, consumeDaily: vi.fn(async () => 1) };
});

describe('football-data.org', () => {
  it('mapeia status oficiais', () => {
    expect(mapFdStatus('TIMED')).toBe('agendado');
    expect(mapFdStatus('IN_PLAY')).toBe('ao_vivo');
    expect(mapFdStatus('PAUSED')).toBe('ao_vivo');
    expect(mapFdStatus('FINISHED')).toBe('encerrado');
    expect(mapFdStatus('POSTPONED')).toBe('adiado');
    expect(mapFdStatus('CANCELLED')).toBe('cancelado');
  });
  it('mapeia partida', () => {
    const m = mapFdMatch({
      id: 9, utcDate: '2026-12-06T15:00:00Z', status: 'FINISHED', matchday: 15,
      homeTeam: { id: 57, name: 'Arsenal FC', shortName: 'Arsenal', tla: 'ARS', crest: 'x' },
      awayTeam: { id: 61, name: 'Chelsea FC', shortName: 'Chelsea', tla: 'CHE', crest: 'y' },
      score: { fullTime: { home: 2, away: 0 } },
    });
    expect(m).toMatchObject({ externalId: 9, status: 'encerrado', matchday: 15, score: { home: 2, away: 0 } });
    expect(m.home.tla).toBe('ARS');
  });
});

describe('Highlightly', () => {
  it('datas no formato da fonte (dd.mm.aaaa, dd/mm/aaaa, ISO)', () => {
    expect(parseHlDate('25.02.2026')).toBe(Date.UTC(2026, 1, 25));
    expect(parseHlDate('30/12/2021')).toBe(Date.UTC(2021, 11, 30));
    expect(parseHlDate('2026-12-10')).toBe(Date.UTC(2026, 11, 10));
    expect(parseHlDate('')).toBeNull();
  });
  it('lesão que já terminou não deixa o jogador como lesionado', async () => {
    const fetcher = async () => new Response(JSON.stringify([{ id: 1, name: 'X', profile: {}, marketValue: [], injuries: [{ fromDate: '10.01.2026', toDate: '25.02.2026', reason: 'Foot injury' }] }]), { status: 200 });
    const p = new HighlightlyProvider('k', 'https://x', 100, fetcher as any);
    expect((await p.fetchPlayerProfile(1))?.activeInjury).toBeUndefined();
  });
  it('status, placar e posição', () => {
    expect(mapHlStatus('Finished after penalties')).toBe('encerrado');
    expect(mapHlStatus('Second half')).toBe('ao_vivo');
    expect(mapHlStatus('Not started')).toBe('agendado');
    expect(mapHlStatus('Postponed')).toBe('adiado');
    expect(parseScore('3 - 1')).toEqual({ home: 3, away: 1 });
    expect(parseScore(null)).toBeUndefined();
    expect(mapHlPosition('Goalkeeper')).toBe('GOL');
    expect(mapHlPosition('Left-Back')).toBe('LAT');
    expect(mapHlPosition('Centre-Back')).toBe('ZAG');
    expect(mapHlPosition('Defender')).toBe('ZAG');
    expect(mapHlPosition('Defensive Midfield')).toBe('MEI');
    expect(mapHlPosition('Right Winger')).toBe('ATA');
    expect(mapHlPosition('Centre-Forward')).toBe('ATA');
  });
  it('mapeia partida com rodada', () => {
    const m = mapHlMatch(matchesPage.data[0] as any);
    expect(m).toMatchObject({ externalId: 1001, status: 'encerrado', matchday: 15, score: { home: 2, away: 0 } });
  });
  it('box-score: estatísticas reais e campos ausentes como null', () => {
    const gk = mapBoxPlayer(boxScore[0].players[0] as any);
    expect(gk).toMatchObject({ position: 'GOL', minutes: 90, saves: 4, goalsConceded: 0, started: true, rating: 7.1 });
    expect(gk.penaltiesSaved).toBeNull();
    const fw = mapBoxPlayer(boxScore[0].players[1] as any);
    expect(fw).toMatchObject({ goals: 1, assists: 1, shotsOnTarget: 2, yellow: 1, tackles: 1, interceptions: 0 });
    const sub = mapBoxPlayer(boxScore[0].players[2] as any);
    expect(sub).toMatchObject({ minutes: 0, started: false, tackles: null });
  });
  it('mergeStats soma múltiplos blocos', () => {
    expect(mergeStats([{ goalsScored: 1 }, { goalsScored: 2, assists: null }])).toEqual({ goalsScored: 3, assists: null });
  });
  it('envia a chave só no cabeçalho e pagina /matches', async () => {
    const fetcher = vi.fn(async (url: string, init: any) => {
      expect(init.headers['x-rapidapi-key']).toBe('k');
      expect(url).not.toContain('k=');
      return new Response(JSON.stringify(matchesPage), { status: 200 });
    });
    const p = new HighlightlyProvider('k', 'https://sports.highlightly.net/football', 100, fetcher as any);
    const list = await p.fetchMatchesByLeagueId(33973, 2026);
    expect(list).toHaveLength(2);
    expect(fetcher.mock.calls[0][0]).toBe('https://sports.highlightly.net/football/matches?leagueId=33973&season=2026&limit=100&offset=0');
  });
  it('erro HTTP vira ProviderError legível', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 }));
    const p = new HighlightlyProvider('k', 'https://sports.highlightly.net/football', 100, fetcher as any);
    await expect(p.fetchBoxScore(1)).rejects.toThrow(/401.*Invalid API key/);
  });
  it('sem chave: erro claro', async () => {
    const p = new HighlightlyProvider('', 'https://x', 100);
    await expect(p.fetchBoxScore(1)).rejects.toThrow(/HIGHLIGHTLY_API_KEY/);
  });
});
