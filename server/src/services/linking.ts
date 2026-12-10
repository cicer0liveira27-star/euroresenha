import { Types } from 'mongoose';
import { leagueByKey } from '../config/leagues.js';
import { Club, Match, Player } from '../models/index.js';
import type { ProviderClub, ProviderMatch } from '../providers/types.js';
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

/** Jogador único por id da Highlightly; nunca cria duplicado. */
export async function upsertPlayerFromLine(
  line: { externalId: number; name: string; fullName?: string; photo?: string; shirtNumber?: number; position?: string },
  clubId: Types.ObjectId,
  leagueKey: string,
  seenAt: Date,
) {
  let player = await Player.findOne({ 'externalIds.highlightly': line.externalId });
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
  if (line.position && !player.positionDetail && !player.positionLocked) player.position = line.position as any;
  await player.save();
  return player;
}
