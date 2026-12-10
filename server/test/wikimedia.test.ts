import { describe, expect, it } from 'vitest';
import { defenderRole, FREE_LICENSE, pickEntity, stripHtml, WikimediaPhotos } from '../src/providers/wikimedia.js';

// Respostas no formato da API do Wikidata/Commons — fixtures de teste.
const saka = {
  id: 'Q1', labels: { en: { value: 'Bukayo Saka' } },
  claims: {
    P106: [{ mainsnak: { datavalue: { value: { id: 'Q937857' } } } }],
    P18: [{ mainsnak: { datavalue: { value: 'Bukayo Saka 2023.jpg' } } }],
    P569: [{ mainsnak: { datavalue: { value: { time: '+2001-09-05T00:00:00Z' } } } }],
    P54: [{ mainsnak: { datavalue: { value: { id: 'QARS' } } } }],
  },
};
const homonimo = { ...saka, id: 'Q2', claims: { ...saka.claims, P569: [{ mainsnak: { datavalue: { value: { time: '+1990-01-01T00:00:00Z' } } } }], P54: [] } };
const naoJogador = { ...saka, id: 'Q3', claims: { ...saka.claims, P106: [{ mainsnak: { datavalue: { value: { id: 'Q33999' } } } }] } };
const teams = new Map([['QARS', ['Arsenal F.C.', 'Arsenal']]]);

describe('Wikimedia: escolha do jogador certo', () => {
  it('aceita pela data de nascimento', () => {
    expect(pickEntity([homonimo, saka] as any, { name: 'Bukayo Saka', birthDate: new Date('2001-09-05') }, teams)?.id).toBe('Q1');
  });
  it('aceita pelo clube quando não há data', () => {
    expect(pickEntity([homonimo, saka] as any, { name: 'B. Saka', clubName: 'Arsenal' }, teams)?.id).toBe('Q1');
  });
  it('recusa quem não é jogador ou não bate data nem clube', () => {
    expect(pickEntity([naoJogador] as any, { name: 'Bukayo Saka', clubName: 'Arsenal' }, teams)).toBeNull();
    expect(pickEntity([homonimo] as any, { name: 'Bukayo Saka', clubName: 'Chelsea' }, teams)).toBeNull();
    expect(pickEntity([saka] as any, { name: 'Bukayo Saka', birthDate: new Date('1999-01-01'), clubName: 'Arsenal' }, teams)).toBeNull();
  });
});

describe('Wikimedia: licença e crédito', () => {
  it('só licenças livres', () => {
    for (const ok of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain']) expect(FREE_LICENSE.test(ok)).toBe(true);
    for (const no of ['Fair use', 'All rights reserved', 'CC BY-NC 2.0', '']) expect(FREE_LICENSE.test(no)).toBe(false);
  });
  it('limpa HTML do autor', () => {
    expect(stripHtml('<a href="//commons.wikimedia.org/wiki/User:X">Fulano</a>&nbsp;')).toBe('Fulano');
  });
  it('fluxo completo com respostas simuladas', async () => {
    const calls: string[] = [];
    const fetcher = async (url: string, init: any) => {
      calls.push(url);
      expect(init.headers['User-Agent']).toMatch(/^EuroResenha\/1\.0/);
      const u = new URL(url);
      const action = u.searchParams.get('action');
      const body =
        action === 'wbsearchentities' ? { search: [{ id: 'Q1' }, { id: 'Q2' }] }
        : action === 'wbgetentities' && u.searchParams.get('ids')!.includes('Q1') ? { entities: { Q1: saka, Q2: homonimo } }
        : action === 'wbgetentities' ? { entities: { QARS: { id: 'QARS', labels: { en: { value: 'Arsenal F.C.' } } } } }
        : { query: { pages: [{ imageinfo: [{ thumburl: 'https://upload.wikimedia.org/x/320px-Saka.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Saka.jpg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a>Fotógrafo</a>' } } }] }] } };
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const wm = new WikimediaPhotos(fetcher as any);
    const r = await wm.find({ name: 'B. Saka', fullName: 'Bukayo Saka', clubName: 'Arsenal' });
    expect(r).toMatchObject({ url: 'https://upload.wikimedia.org/x/320px-Saka.jpg', license: 'CC BY-SA 4.0', credit: 'Fotógrafo · CC BY-SA 4.0 · Wikimedia Commons', wikidataId: 'Q1' });
    expect(calls.some((c) => c.includes('commons.wikimedia.org'))).toBe(true);
  });
  it('foto sem licença livre é descartada', async () => {
    const fetcher = async () => new Response(JSON.stringify({ query: { pages: [{ imageinfo: [{ thumburl: 'https://x', descriptionurl: 'https://y', extmetadata: { LicenseShortName: { value: 'Fair use' } } }] }] } }), { status: 200 });
    expect(await new WikimediaPhotos(fetcher as any).fileInfo('X.jpg', 'Q1')).toBeNull();
  });
});

describe('Wikidata: lateral x zagueiro (P413)', () => {
  const labels = new Map([['QLB', ['left-back']], ['QCB', ['centre-back']], ['QDF', ['defender']], ['QWB', ['wing-back']]]);
  const ent = (...ids: [string, string?][]) => ({ id: 'Q9', claims: { P413: ids.map(([id, rank]) => ({ rank: rank ?? 'normal', mainsnak: { datavalue: { value: { id } } } })) } }) as any;
  it('lateral esquerdo vira LAT', () => expect(defenderRole(ent(['QLB']), labels)).toEqual({ position: 'LAT', label: 'left-back' }));
  it('zagueiro central vira ZAG', () => expect(defenderRole(ent(['QCB']), labels).position).toBe('ZAG'));
  it('"defender" genérico não decide; usa o próximo', () => expect(defenderRole(ent(['QDF'], ['QWB']), labels).position).toBe('LAT'));
  it('declaração preferida tem prioridade', () => expect(defenderRole(ent(['QLB'], ['QCB', 'preferred']), labels).position).toBe('ZAG'));
  it('sem P413 = null', () => expect(defenderRole({ id: 'Q1' } as any, labels).position).toBeNull());
  it('aceita jogador sem foto quando a foto não é exigida', () => {
    const semFoto = { ...saka, claims: { ...saka.claims, P18: [] } };
    expect(pickEntity([semFoto] as any, { name: 'Bukayo Saka', birthDate: new Date('2001-09-05') }, teams, false)?.id).toBe('Q1');
    expect(pickEntity([semFoto] as any, { name: 'Bukayo Saka', birthDate: new Date('2001-09-05') }, teams, true)).toBeNull();
  });
});
