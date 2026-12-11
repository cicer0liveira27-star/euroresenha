import { Types } from 'mongoose';
import { leagueByKey } from '../config/leagues.js';
import { Club, Match, Player } from '../models/index.js';
import type { ProviderClub, ProviderMatch, ProviderSquadPlayer } from '../providers/types.js';
import { isSpecificFdPosition } from '../providers/footballData.js';
import { applyPosition } from './positions.js';
import { nameSimilarity, normalizeName } from '../utils/names.js';

type ProviderKey = 'footballData' | 'highlightly';
export const providerKey = (name: string): ProviderKey => (name === 'football-data' ? 'footballData' : 'highlightly');

/**
 * Encontra o clube pelo id do fornecedor; se não houver, vincula a um clube já existente da
 * mesma liga pelo nome normalizado (evita duplicar o mesmo clube vindo de duas fontes).
 */
export async function upsertClub(leagueKey: string, provider: string, pc: ProviderClub) {
  const pk = providerKey(provider);
  const norm = normalizeName(pc.shortName || pc.name);
  const normFull = normalizeName(pc.name);
  let club = await Club.findOne({ [`externalIds.${pk}`]: pc.externalId });
  if (!club) {
    const candidates = await Club.find({ leagueKey, [`externalIds.${pk}`]: { $exists: false } });
    let best: { c: (typeof candidates)[number]; s: number } | null = null;
    for (const c of candidates) {
      const s = Math.max(
        nameSimilarity(norm, c.normName ?? ''),
        nameSimilarity(normFull, c.normName ?? ''),
        nameSimilarity(normFull, normalizeName(c.name)),
        pc.tla && c.tla && pc.tla === c.tla ? 0.85 : 0,
      );
      if (!best || s > best.s) best = { c, s };
    }
    if (best && best.s >= 0.8) club = best.c;
  }
  if (!club) {
    // liga já completa: um clube "novo" provavelmente é o mesmo clube com outro nome na outra fonte
    const others = await Club.countDocuments({ leagueKey, active: true });
    club = new Club({ leagueKey, name: pc.name, normName: norm, needsReview: others >= (leagueByKey(leagueKey)?.clubs ?? 18) });
  }
  club.set(`externalIds.${pk}`, pc.externalId);
  // football-data tem nomes/escudos mais padronizados: prioriza quando disponível
  if (!club.name || provider === 'football-data') club.name = pc.name;
  if (pc.shortName) club.shortName = pc.shortName;
  if (pc.tla) club.tla = pc.tla;
  if (pc.crest && (!club.crest || provider === 'football-data')) club.crest = pc.crest;
  if (!club.normName) club.normName = norm;
  club.leagueKey = leagueKey;
  club.active = true;
  await club.save();
  return club;
}

export async function upsertMatch(leagueKey: string, season: number, provider: string, pm: ProviderMatch, home: Types.ObjectId, away: Types.ObjectId) {
  const pk = providerKey(provider);
  let match = await Match.findOne({ [`externalIds.${pk}`]: pm.externalId });
  if (!match) {
    // mesma partida vinda da outra fonte: mesmos clubes, data próxima (±3 dias cobre adiamentos curtos)
    const window = 3 * 24 * 3600 * 1000;
    const cands = await Match.find({
      leagueKey,
      home,
      away,
      [`externalIds.${pk}`]: { $exists: false },
      kickoff: { $gte: new Date(pm.kickoff.getTime() - window), $lte: new Date(pm.kickoff.getTime() + window) },
    });
    cands.sort((a, b) => Math.abs(a.kickoff!.getTime() - pm.kickoff.getTime()) - Math.abs(b.kickoff!.getTime() - pm.kickoff.getTime()));
    match = cands[0] ?? new Match({ leagueKey, season, home, away });
  }
  match.set(`externalIds.${pk}`, pm.externalId);
  match.kickoff = pm.kickoff;
  match.status = pm.status;
  if (pm.matchday) match.matchday = pm.matchday;
  if (pm.score && pm.score.home !== null && pm.score.away !== null) match.score = { home: pm.score.home!, away: pm.score.away! };
  match.season = season;
  await match.save();
  return match;
}

/**
 * É a mesma pessoa? Data de nascimento diferente = não. Nome: igual/contido, ou mesmo sobrenome
 * com a mesma inicial ("A. Gordon" = "Anthony Gordon"), ou sobrenome igual + mesma data.
 */
export function samePerson(a: { name: string; fullName?: string | null; birthDate?: Date | null }, b: { name: string; fullName?: string | null; birthDate?: Date | null }) {
  const da = a.birthDate?.toISOString().slice(0, 10);
  const db = b.birthDate?.toISOString().slice(0, 10);
  if (da && db && da !== db) return false;
  const na = [a.name, a.fullName].filter(Boolean).map((n) => normalizeName(n!));
  const nb = [b.name, b.fullName].filter(Boolean).map((n) => normalizeName(n!));
  for (const x of na) {
    for (const y of nb) {
      if (!x || !y) continue;
      if (nameSimilarity(x, y) >= 0.9) return true;
      const tx = x.split(' ');
      const ty = y.split(' ');
      const lastX = tx[tx.length - 1];
      const lastY = ty[ty.length - 1];
      const shared = tx.filter((t) => t.length > 2 && ty.includes(t));
      if (da && db && shared.length) return true; // mesma data + um nome em comum
      if (lastX === lastY && lastX.length > 2 && tx[0][0] === ty[0][0]) return true; // inicial + sobrenome
      if (tx.length === 1 && ty.includes(tx[0]) && tx[0].length > 3) return true; // apelido: "Pedri", "Gavi"
      if (ty.length === 1 && tx.includes(ty[0]) && ty[0].length > 3) return true;
    }
  }
  return false;
}

/**
 * Elenco oficial do clube (football-data.org): garante que todo jogador inscrito exista no
 * mercado, mesmo sem ter jogado ainda. Liga ao jogador já criado pela Highlightly quando é a mesma pessoa.
 */
export async function upsertSquadPlayer(sp: ProviderSquadPlayer, clubId: Types.ObjectId, leagueKey: string) {
  let player = await Player.findOne({ 'externalIds.footballData': sp.externalId });
  let created = false;
  if (!player) {
    const pool = await Player.find({ club: clubId, 'externalIds.footballData': { $exists: false } });
    player = pool.find((p) => samePerson(p, { name: sp.name, birthDate: sp.birthDate })) ?? null;
  }
  if (!player) {
    if (!sp.position) return { player: null, created: false };
    player = new Player({ name: sp.name, fullName: sp.name, status: 'nao_informado', active: true });
    created = true;
  }
  player.set('externalIds.footballData', sp.externalId);
  if (!player.fullName) player.fullName = sp.name;
  player.normName = normalizeName(player.fullName || player.name);
  if (sp.birthDate && !isNaN(sp.birthDate.getTime()) && !player.birthDate) player.birthDate = sp.birthDate;
  if (sp.nationality && !player.nationality) player.nationality = sp.nationality;
  // elenco atual: o clube daqui vale (transferências)
  player.club = clubId;
  player.leagueKey = leagueKey;
  player.active = true;
  if (player.status === 'indisponivel') player.status = 'nao_informado';
  if (sp.position) {
    // posição geral ("Defence") só preenche quem não tem; a detalhada entra com peso de elenco
    if (isSpecificFdPosition(sp.positionRaw)) applyPosition(player as any, sp.position, 'elenco', sp.positionRaw);
    else applyPosition(player as any, sp.position, 'sumula');
  }
  await player.save();
  return { player, created };
}

/** Jogador único por id da Highlightly; nunca cria duplicado. */
export async function upsertPlayerFromLine(
  line: { externalId: number; name: string; fullName?: string; photo?: string; shirtNumber?: number; position?: string },
  clubId: Types.ObjectId,
  leagueKey: string,
  seenAt: Date,
) {
  let player = await Player.findOne({ 'externalIds.highlightly': line.externalId });
  if (!player) {
    // pode já existir pelo elenco da football-data (sem id da Highlightly ainda)
    const pool = await Player.find({ club: clubId, 'externalIds.highlightly': { $exists: false } });
    player = pool.find((p) => samePerson(p, { name: line.name, fullName: line.fullName })) ?? null;
    if (player) player.set('externalIds.highlightly', line.externalId);
  }
  if (!player) player = new Player({ externalIds: { highlightly: line.externalId }, name: line.name, status: 'nao_informado' });
  player.name = line.name || player.name;
  if (line.fullName) player.fullName = line.fullName;
  player.normName = normalizeName(player.fullName || player.name);
  if (line.photo && player.photoSource !== 'manual') {
    player.photo = line.photo;
    player.photoSource = 'highlightly';
    player.photoCredit = undefined;
    player.photoSourceUrl = undefined;
  }
  // clube/nº da camisa só mudam se esta partida for a mais recente (transferências)
  if (!player.lastSeenAt || seenAt >= player.lastSeenAt) {
    player.club = clubId;
    player.leagueKey = leagueKey;
    player.lastSeenAt = seenAt;
    player.active = true;
    if (line.shirtNumber) player.shirtNumber = line.shirtNumber;
    if (player.status === 'indisponivel') player.status = 'nao_informado';
  }
  // posição detalhada do perfil (ZAG/LAT) tem prioridade sobre a genérica da partida
  // a posição em que ele atuou NESTE jogo não muda a posição do jogador (só preenche se não tiver)
  applyPosition(player as any, line.position, 'sumula');
  await player.save();
  return player;
}
