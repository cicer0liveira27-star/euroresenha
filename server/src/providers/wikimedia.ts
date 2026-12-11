import { nameSimilarity, normalizeName, stripAccents } from '../utils/names.js';

/**
 * Fotos de jogadores com licença livre: Wikidata (quem é o jogador + imagem P18) e
 * Wikimedia Commons (arquivo, autor e licença). Só aceita CC0, CC BY, CC BY-SA e domínio público,
 * e guarda o crédito exigido pela licença.
 * APIs públicas: https://www.wikidata.org/w/api.php e https://commons.wikimedia.org/w/api.php
 */
const WD = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const FOOTBALLER = 'Q937857'; // association football player
// A Wikimedia pede um User-Agent que identifique o app (política de uso da API).
const UA = `EuroResenha/1.0 (https://euroresenha.vercel.app; ${process.env.CONTACT_EMAIL || process.env.ADMIN_EMAILS?.split(',')[0] || 'fantasy'})`;

export interface PhotoQuery { name: string; fullName?: string | null; birthDate?: Date | null; clubName?: string | null }
export interface FoundPhoto { url: string; credit: string; license: string; sourceUrl: string; wikidataId: string }

type Fetcher = typeof fetch;
type Claim = { mainsnak?: { datavalue?: { value?: any } }; qualifiers?: Record<string, { datavalue?: { value?: any } }[]>; rank?: string };
interface WdEntity { id: string; labels?: Record<string, { value: string }>; aliases?: Record<string, { value: string }[]>; claims?: Record<string, Claim[]> }

export const FREE_LICENSE = /^(cc0|cc[- ]by([- ]sa)?([- ]\d|$)|public domain|pd\b)/i;

export function stripHtml(s?: string) {
  return (s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

const claimIds = (e: WdEntity, p: string) => (e.claims?.[p] ?? []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean) as string[];
const sameDay = (a: string | undefined, b: Date) => !!a && a.slice(1, 11) === b.toISOString().slice(0, 10);

/** Escolhe a entidade certa: precisa ser jogador de futebol e bater a data de nascimento ou o clube. */
export function pickEntity(cands: WdEntity[], q: PhotoQuery, teamLabels: Map<string, string[]>, requireImage = true): WdEntity | null {
  const club = normalizeName(q.clubName ?? '');
  const names = [q.name, q.fullName].filter(Boolean).map((n) => normalizeName(stripAccents(n!)));
  let best: { e: WdEntity; s: number } | null = null;
  for (const e of cands) {
    if (!claimIds(e, 'P106').includes(FOOTBALLER)) continue;
    if (requireImage && !e.claims?.P18?.length) continue;
    const born = e.claims?.P569?.[0]?.mainsnak?.datavalue?.value?.time as string | undefined;
    const birthOk = q.birthDate ? sameDay(born, q.birthDate) : false;
    if (q.birthDate && born && !birthOk) continue; // data diferente = outra pessoa
    const clubOk = !!club && claimIds(e, 'P54').some((t) => (teamLabels.get(t) ?? []).some((l) => nameSimilarity(normalizeName(l), club) >= 0.8));
    const labels = [e.labels?.en?.value, e.labels?.pt?.value, ...(e.aliases?.en ?? []).map((a) => a.value)].filter(Boolean) as string[];
    const nameScore = Math.max(0, ...labels.flatMap((l) => names.map((n) => nameSimilarity(normalizeName(stripAccents(l)), n))));
    if (!birthOk && !clubOk) continue;
    const s = (birthOk ? 2 : 0) + (clubOk ? 1 : 0) + nameScore;
    if (!best || s > best.s) best = { e, s };
  }
  return best?.e ?? null;
}

export class WikimediaPhotos {
  public requests = 0;
  constructor(private fetcher: Fetcher = fetch) {}

  private async get<T>(base: string, params: Record<string, string>): Promise<T> {
    const url = `${base}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`;
    this.requests++;
    const r = await this.fetcher(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`[wikimedia] HTTP ${r.status}`);
    return (await r.json()) as T;
  }

  private async entities(ids: string[], props: string) {
    if (!ids.length) return [] as WdEntity[];
    const r = await this.get<{ entities: Record<string, WdEntity> }>(WD, { action: 'wbgetentities', ids: ids.slice(0, 50).join('|'), props, languages: 'en|pt' });
    return Object.values(r.entities ?? {}).filter((e) => e && e.id);
  }

  /** Acha o item do Wikidata do jogador (só com data de nascimento ou clube batendo). */
  async findEntity(q: PhotoQuery, requireImage = true): Promise<{ entity: WdEntity; labels: Map<string, string[]> } | null> {
    const terms = [...new Set([q.fullName, q.name].filter(Boolean) as string[])];
    const ids = new Set<string>();
    for (const t of terms) {
      const s = await this.get<{ search?: { id: string }[] }>(WD, { action: 'wbsearchentities', search: t, language: 'en', type: 'item', limit: '7' });
      (s.search ?? []).forEach((x) => ids.add(x.id));
      if (ids.size >= 3) break;
    }
    if (!ids.size) return null;
    const cands = await this.entities([...ids], 'labels|aliases|claims');
    const footballers = cands.filter((e) => claimIds(e, 'P106').includes(FOOTBALLER));
    // rótulos dos clubes (P54) e das posições (P413) numa chamada só
    const refIds = [...new Set(footballers.flatMap((e) => [...claimIds(e, 'P54'), ...claimIds(e, 'P413')]))];
    const refs = await this.entities(refIds, 'labels|aliases');
    const labels = new Map(refs.map((t) => [t.id, [t.labels?.en?.value, t.labels?.pt?.value, ...(t.aliases?.en ?? []).map((a) => a.value)].filter(Boolean) as string[]]));
    const entity = pickEntity(cands, q, labels, requireImage);
    return entity ? { entity, labels } : null;
  }

  async find(q: PhotoQuery): Promise<FoundPhoto | null> {
    const hit = await this.findEntity(q, true);
    if (!hit) return null;
    const file = hit.entity.claims!.P18![0]!.mainsnak?.datavalue?.value as string;
    if (!file) return null;
    return this.fileInfo(file, hit.entity.id);
  }

  /** Posição em campo (P413) do jogador. Com o id do Wikidata já conhecido, pula a busca por nome. */
  async findPosition(q: PhotoQuery, wikidataId?: string | null): Promise<{ position: 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA' | null; label?: string; wikidataId?: string } | null> {
    let entity: WdEntity | undefined;
    let labels = new Map<string, string[]>();
    if (wikidataId) {
      entity = (await this.entities([wikidataId], 'labels|claims'))[0];
      if (entity) {
        const refs = await this.entities(claimIds(entity, 'P413'), 'labels');
        labels = new Map(refs.map((t) => [t.id, [t.labels?.en?.value, t.labels?.pt?.value].filter(Boolean) as string[]]));
      }
    }
    if (!entity) {
      const hit = await this.findEntity(q, false);
      if (!hit) return null;
      entity = hit.entity;
      labels = hit.labels;
    }
    return { ...wikidataPosition(entity, labels), wikidataId: entity.id };
  }

  async fileInfo(file: string, wikidataId: string): Promise<FoundPhoto | null> {
    const r = await this.get<{ query?: { pages?: { imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }[] } }>(COMMONS, {
      action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '320',
    });
    const info = r.query?.pages?.[0]?.imageinfo?.[0];
    if (!info) return null;
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value);
    if (!FREE_LICENSE.test(license)) return null;
    const artist = stripHtml(info.extmetadata?.Artist?.value) || 'Autor não informado';
    const url = info.thumburl || info.url;
    if (!url || !info.descriptionurl) return null;
    return { url, license, credit: `${artist} · ${license} · Wikimedia Commons`, sourceUrl: info.descriptionurl, wikidataId };
  }
}

/**
 * Lateral ou zagueiro a partir da "posição em campo" (P413). Usa a declaração preferida;
 * se não houver, a primeira. Rótulos genéricos ("defender") não decidem nada.
 */
export function defenderRole(e: WdEntity, labels: Map<string, string[]>): { position: 'LAT' | 'ZAG' | null; label?: string } {
  const claims = e.claims?.P413 ?? [];
  const ordered = [...claims.filter((c) => c.rank === 'preferred'), ...claims.filter((c) => c.rank !== 'preferred')];
  for (const c of ordered) {
    const id = c.mainsnak?.datavalue?.value?.id as string | undefined;
    const label = id ? labels.get(id)?.[0] : undefined;
    if (!label) continue;
    const l = label.toLowerCase();
    if (/(left|right|full|wing)[\s-]*back|lateral/.test(l)) return { position: 'LAT', label };
    if (/(cent(re|er)|central)[\s-]*(back|defender)|sweeper|libero|stopper/.test(l)) return { position: 'ZAG', label };
  }
  return { position: null };
}

/**
 * Posição do jogador a partir da "posição em campo" (P413) do Wikidata — a mesma base do Wikipédia,
 * de onde vem o quadro do Google. Usa a declaração preferida; se não houver, a primeira com
 * posição específica; "defender"/"midfielder" genéricos só valem se não houver nada melhor.
 */
export function wikidataPosition(e: WdEntity, labels: Map<string, string[]>): { position: 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA' | null; label?: string } {
  const claims = e.claims?.P413 ?? [];
  const ordered = [...claims.filter((c) => c.rank === 'preferred'), ...claims.filter((c) => c.rank !== 'preferred' && c.rank !== 'deprecated')];
  let generic: { position: 'ZAG' | 'MEI' | 'ATA' | 'GOL'; label: string } | null = null;
  for (const c of ordered) {
    const id = c.mainsnak?.datavalue?.value?.id as string | undefined;
    const label = id ? labels.get(id)?.[0] : undefined;
    if (!label) continue;
    const m = mapWikidataPositionLabel(label);
    if (!m) continue;
    if (m.specific) return { position: m.position, label };
    generic ??= { position: m.position as any, label };
  }
  return generic ?? { position: null };
}

export function mapWikidataPositionLabel(label: string): { position: 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA'; specific: boolean } | null {
  const l = label.toLowerCase().trim();
  if (/goal\s*keeper|goalie/.test(l)) return { position: 'GOL', specific: true };
  if (/(left|right|full|wing)[\s-]*back|lateral/.test(l)) return { position: 'LAT', specific: true };
  if (/(cent(re|er)|central)[\s-]*(back|defender)|sweeper|libero|stopper/.test(l)) return { position: 'ZAG', specific: true };
  if (/midfield/.test(l)) return { position: 'MEI', specific: l !== 'midfielder' };
  if (/wing(er)?$|winger|forward|striker|attacker/.test(l)) return { position: 'ATA', specific: true };
  if (/^defender$/.test(l)) return { position: 'ZAG', specific: false };
  return null;
}
