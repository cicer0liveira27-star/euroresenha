import type { LeagueDef } from '../config/leagues.js';
import type { Position } from '../models/index.js';

export type MatchStatus = 'agendado' | 'ao_vivo' | 'encerrado' | 'adiado' | 'cancelado';

/** Jogador do elenco oficial do clube (football-data.org devolve junto com os clubes). */
export interface ProviderSquadPlayer { externalId: number; name: string; position?: "GOL" | "ZAG" | "LAT" | "MEI" | "ATA"; positionRaw?: string; birthDate?: Date; nationality?: string }
export interface ProviderCoach { externalId: number; name: string; nationality?: string; birthDate?: Date }
export interface ProviderClub { externalId: number; name: string; shortName?: string; tla?: string; crest?: string; squad?: ProviderSquadPlayer[]; coach?: ProviderCoach }

export interface ProviderMatch {
  externalId: number;
  kickoff: Date;
  status: MatchStatus;
  matchday?: number;
  home: ProviderClub;
  away: ProviderClub;
  score?: { home: number | null; away: number | null };
}

export interface ProviderPlayerLine {
  externalId: number;
  name: string;
  fullName?: string;
  photo?: string;
  shirtNumber?: number;
  position?: Position;
  minutes: number;
  started: boolean;
  goals: number;
  assists: number;
  shotsTotal: number | null;
  shotsOnTarget: number | null;
  shotsOffTarget?: number | null;
  foulsCommitted?: number | null;
  foulsSuffered?: number | null;
  offsides?: number | null;
  tackles: number | null;
  interceptions: number | null;
  saves: number | null;
  goalsConceded: number | null;
  yellow: number;
  red: number;
  secondYellow: number;
  penaltiesMissed: number | null;
  penaltiesSaved: number | null;
  ownGoals: number;
  rating: number | null;
}

export interface ProviderBoxScore {
  teams: { club: ProviderClub; players: ProviderPlayerLine[] }[];
}

export interface ProviderPlayerProfile {
  externalId: number;
  name: string;
  fullName?: string;
  photo?: string;
  birthDate?: Date;
  nationality?: string;
  foot?: string;
  height?: string;
  positionDetail?: string;
  position?: Position;
  currentClubName?: string;
  marketValue?: { value: number; currency?: string; recordedAt?: string };
  activeInjury?: { reason?: string; until?: string };
}

/** Fonte de calendário: clubes e partidas (ex.: football-data.org). */
export interface CalendarProvider {
  readonly name: string;
  fetchClubs(league: LeagueDef, season: number): Promise<ProviderClub[]>;
  fetchMatches(league: LeagueDef, season: number): Promise<ProviderMatch[]>;
}

/** Fonte de estatísticas: partidas com id próprio, box-score e perfis de jogadores (ex.: Highlightly). */
export interface StatsProvider {
  readonly name: string;
  resolveLeagueId(league: LeagueDef, season: number): Promise<number | null>;
  fetchMatches(league: LeagueDef, season: number): Promise<ProviderMatch[]>;
  fetchBoxScore(matchExternalId: number): Promise<ProviderBoxScore>;
  fetchOwnGoals?(matchExternalId: number): Promise<Map<number, number>>;
  fetchPlayerProfile(playerExternalId: number): Promise<ProviderPlayerProfile | null>;
}
