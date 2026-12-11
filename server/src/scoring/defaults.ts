import type { Position } from '../models/index.js';

/**
 * Regras padrão de pontuação. Os valores seguem as regras públicas do Fantasy Premier League
 * (premierleague.com, "FPL basics explained: Scoring points"), a referência mais usada de fantasy
 * das ligas europeias. Regras sem equivalente no FPL (ex.: finalizações) começam em 0 para o
 * admin decidir. Tudo é editável em Admin → Pontuação, sem mexer no código.
 *
 * `byPosition` sobrepõe `points` para uma posição. `per` = a cada N ocorrências.
 */
export interface ScoringRule {
  key: string;
  label: string;
  points: number;
  byPosition?: Partial<Record<Position, number>>;
  per?: number;
  threshold?: Partial<Record<Position, number>>; // para regras "a partir de N"
  minMinutes?: number; // minutos mínimos em campo (jogo sem sofrer gol)
  enabled: boolean;
  note?: string;
}

/**
 * Tabela no padrão Cartola (definida pelo dono do jogo em 11/12/2026). Scouts que a fonte
 * (Highlightly) não informa ficam na tabela com nota e pontuam 0 até haver dado.
 */
export const DEFAULT_SCORING: ScoringRule[] = [
  // positivos
  { key: 'goal', label: 'Gol (G)', points: 8, enabled: true },
  { key: 'penaltySaved', label: 'Defesa de pênalti (DP)', points: 0, byPosition: { GOL: 7 }, enabled: true, note: 'A fonte não informa pênaltis defendidos: fica 0 até haver dado.' },
  { key: 'assist', label: 'Assistência (A)', points: 5, enabled: true },
  { key: 'cleanSheet', label: 'Jogo sem sofrer gols (SG)', points: 0, byPosition: { GOL: 5, ZAG: 5, LAT: 5 }, minMinutes: 1, enabled: true, note: 'Time sem levar gol no jogo, com o jogador em campo.' },
  { key: 'shotPost', label: 'Finalização na trave (FT)', points: 3, enabled: true, note: 'A fonte não informa bola na trave: fica 0 até haver dado.' },
  { key: 'tackle', label: 'Desarme (DS)', points: 1.5, enabled: true },
  { key: 'saves', label: 'Defesa (DE)', points: 0, per: 1, byPosition: { GOL: 1.3 }, enabled: true },
  { key: 'shotSaved', label: 'Finalização defendida (FD)', points: 1.2, enabled: true, note: 'Finalizações no alvo que não viraram gol.' },
  { key: 'penaltyWon', label: 'Pênalti sofrido (PS)', points: 1, enabled: true, note: 'A fonte não informa pênalti sofrido: fica 0 até haver dado.' },
  { key: 'shotOff', label: 'Finalização para fora (FF)', points: 0.8, enabled: true },
  { key: 'foulSuffered', label: 'Falta sofrida (FS)', points: 0.5, enabled: true },
  // negativos
  { key: 'penaltyMissed', label: 'Pênalti perdido (PP)', points: -3.2, enabled: true, note: 'A fonte não diferencia fora (-3,2), defesa do goleiro (-2,8) ou trave (-1,0): usa -3,2.' },
  { key: 'ownGoal', label: 'Gol contra (GC)', points: -3, enabled: true },
  { key: 'red', label: 'Cartão vermelho (CV)', points: -3, enabled: true },
  { key: 'yellow', label: 'Cartão amarelo (CA)', points: -1, enabled: true },
  { key: 'goalsConceded', label: 'Gol sofrido (GS)', points: 0, per: 1, byPosition: { GOL: -1, ZAG: -1, LAT: -1 }, enabled: true },
  { key: 'penaltyCommitted', label: 'Pênalti cometido (PC)', points: -1, enabled: true, note: 'A fonte não informa pênalti cometido: fica 0 até haver dado.' },
  { key: 'foulCommitted', label: 'Falta cometida (FC)', points: -0.3, enabled: true },
  { key: 'offside', label: 'Impedimento (I)', points: -0.1, enabled: true },
];

export const DEFAULT_GAME_CONFIG = {
  initialBudget: 100,
  captainMultiplier: 2,
  squad: {
    maxPlayers: 16, // 11 titulares + 5 reservas (1 por posição)
    maxPerClub: 3,
    limits: { GOL: 2, ZAG: 4, LAT: 3, MEI: 6, ATA: 4 } as Record<Position, number>,
  },
  // Formações: quantidade de titulares por posição (sempre 1 GOL + 10 de linha)
  formations: {
    '4-3-3': { GOL: 1, ZAG: 2, LAT: 2, MEI: 3, ATA: 3 },
    '4-4-2': { GOL: 1, ZAG: 2, LAT: 2, MEI: 4, ATA: 2 },
    '4-5-1': { GOL: 1, ZAG: 2, LAT: 2, MEI: 5, ATA: 1 },
    '3-4-3': { GOL: 1, ZAG: 3, LAT: 0, MEI: 4, ATA: 3 },
    '3-5-2': { GOL: 1, ZAG: 3, LAT: 0, MEI: 5, ATA: 2 },
    '5-3-2': { GOL: 1, ZAG: 3, LAT: 2, MEI: 3, ATA: 2 },
    '5-4-1': { GOL: 1, ZAG: 3, LAT: 2, MEI: 4, ATA: 1 },
  } as Record<string, Record<Position, number>>,
  pricing: {
    base: { GOL: 4.5, ZAG: 4.5, LAT: 4.5, MEI: 5.5, ATA: 6.5 } as Record<Position, number>,
    perAvgPoint: 0.5, // preço inicial = base + média de pontos × fator
    min: 2,
    max: 20,
    maxChangePerRound: 0.5, // variação máxima por rodada (CR)
    changePerPointAboveAvg: 0.1,
  },
};
