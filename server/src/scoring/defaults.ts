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
  enabled: boolean;
  note?: string;
}

export const DEFAULT_SCORING: ScoringRule[] = [
  { key: 'appearance', label: 'Participação (entrou em campo)', points: 1, enabled: true },
  { key: 'minutes60', label: 'Jogou 60 minutos ou mais (adicional)', points: 1, enabled: true },
  { key: 'goal', label: 'Gol', points: 4, byPosition: { GOL: 6, ZAG: 6, LAT: 6, MEI: 5, ATA: 4 }, enabled: true },
  { key: 'assist', label: 'Assistência', points: 3, enabled: true },
  { key: 'shotOnTarget', label: 'Finalização no alvo', points: 0, enabled: true, note: 'Sem equivalente no FPL: defina o valor.' },
  { key: 'shot', label: 'Finalização (total)', points: 0, enabled: true, note: 'Sem equivalente no FPL: defina o valor.' },
  {
    key: 'defensiveActions',
    label: 'Desarmes + interceptações (bônus ao atingir o mínimo)',
    points: 2,
    threshold: { ZAG: 10, LAT: 10, MEI: 12, ATA: 12 },
    enabled: true,
    note: 'FPL usa CBIT/CBIRT; a fonte só entrega desarmes e interceptações.',
  },
  { key: 'tackle', label: 'Desarme (por unidade)', points: 0, enabled: true, note: 'Sem equivalente no FPL: defina o valor.' },
  { key: 'interception', label: 'Interceptação (por unidade)', points: 0, enabled: true, note: 'Sem equivalente no FPL: defina o valor.' },
  { key: 'saves', label: 'Defesas do goleiro (a cada 3)', points: 1, per: 3, byPosition: { GOL: 1 }, enabled: true },
  { key: 'cleanSheet', label: 'Jogo sem sofrer gol (60+ min)', points: 0, byPosition: { GOL: 4, ZAG: 4, LAT: 4, MEI: 1 }, enabled: true },
  { key: 'goalsConceded', label: 'Gols sofridos (a cada 2)', points: 0, per: 2, byPosition: { GOL: -1, ZAG: -1, LAT: -1 }, enabled: true },
  { key: 'penaltySaved', label: 'Pênalti defendido', points: 5, enabled: true, note: 'Indisponível na Highlightly: fica sem pontuar até haver fonte.' },
  { key: 'penaltyMissed', label: 'Pênalti perdido', points: -2, enabled: true },
  { key: 'yellow', label: 'Cartão amarelo', points: -1, enabled: true },
  { key: 'red', label: 'Cartão vermelho', points: -3, enabled: true },
  { key: 'ownGoal', label: 'Gol contra', points: -2, enabled: true },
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
