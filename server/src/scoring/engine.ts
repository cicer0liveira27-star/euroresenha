import type { Position } from '../models/index.js';
import type { ScoringRule } from './defaults.js';

export interface StatLine {
  position: Position;
  minutes: number;
  goals: number;
  assists: number;
  shotsTotal?: number | null;
  shotsOnTarget?: number | null;
  shotsOffTarget?: number | null;
  foulsCommitted?: number | null;
  foulsSuffered?: number | null;
  offsides?: number | null;
  tackles?: number | null;
  interceptions?: number | null;
  saves?: number | null;
  goalsConceded?: number | null;
  yellow: number;
  red: number;
  secondYellow?: number;
  penaltiesMissed?: number | null;
  penaltiesSaved?: number | null;
  penaltiesWon?: number | null;
  shotsPost?: number | null;
  penaltiesCommitted?: number | null;
  ownGoals?: number;
  cleanSheet?: boolean;
}

export interface BreakdownItem { rule: string; label: string; qty: number; points: number }

const value = (r: ScoringRule, pos: Position) => r.byPosition?.[pos] ?? r.points;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Calcula a pontuação de UM jogador em UMA partida a partir de eventos reais.
 * Campos `null` (a fonte não informou) não pontuam — nunca são simulados.
 */
export function scoreLine(s: StatLine, rules: ScoringRule[]): { points: number; breakdown: BreakdownItem[] } {
  const out: BreakdownItem[] = [];
  const add = (r: ScoringRule, qty: number, pts: number) => {
    if (qty > 0 && pts !== 0) out.push({ rule: r.key, label: r.label, qty, points: round1(pts) });
  };
  if (!s.minutes || s.minutes <= 0) return { points: 0, breakdown: [] };

  for (const r of rules) {
    if (!r.enabled) continue;
    const v = value(r, s.position);
    const per = r.per && r.per > 0 ? r.per : 1;
    switch (r.key) {
      case 'appearance': add(r, 1, v); break;
      case 'minutes60': if (s.minutes >= 60) add(r, 1, v); break;
      case 'goal': add(r, s.goals, s.goals * v); break;
      case 'assist': add(r, s.assists, s.assists * v); break;
      case 'shot': if (s.shotsTotal != null) add(r, s.shotsTotal, s.shotsTotal * v); break;
      case 'shotOnTarget': if (s.shotsOnTarget != null) add(r, s.shotsOnTarget, s.shotsOnTarget * v); break;
      case 'tackle': if (s.tackles != null) add(r, s.tackles, s.tackles * v); break;
      case 'interception': if (s.interceptions != null) add(r, s.interceptions, s.interceptions * v); break;
      case 'defensiveActions': {
        const min = r.threshold?.[s.position];
        if (!min || (s.tackles == null && s.interceptions == null)) break;
        const total = (s.tackles ?? 0) + (s.interceptions ?? 0);
        if (total >= min) add(r, total, v);
        break;
      }
      case 'saves': if (s.saves != null) { const q = Math.floor(s.saves / per); add(r, s.saves, q * v); } break;
      case 'cleanSheet': if (s.cleanSheet && s.minutes >= (r.minMinutes ?? 60)) add(r, 1, v); break;
      case 'shotSaved': if (s.shotsOnTarget != null) { const q = Math.max(0, s.shotsOnTarget - s.goals); add(r, q, q * v); } break;
      case 'shotOff': if (s.shotsOffTarget != null) add(r, s.shotsOffTarget, s.shotsOffTarget * v); break;
      case 'foulSuffered': if (s.foulsSuffered != null) add(r, s.foulsSuffered, s.foulsSuffered * v); break;
      case 'foulCommitted': if (s.foulsCommitted != null) add(r, s.foulsCommitted, s.foulsCommitted * v); break;
      case 'offside': if (s.offsides != null) add(r, s.offsides, s.offsides * v); break;
      case 'penaltyWon': if (s.penaltiesWon != null) add(r, s.penaltiesWon, s.penaltiesWon * v); break;
      case 'penaltyCommitted': if (s.penaltiesCommitted != null) add(r, s.penaltiesCommitted, s.penaltiesCommitted * v); break;
      case 'shotPost': if (s.shotsPost != null) add(r, s.shotsPost, s.shotsPost * v); break;
      case 'goalsConceded': if (s.goalsConceded != null) { const q = Math.floor(s.goalsConceded / per); add(r, s.goalsConceded, q * v); } break;
      case 'penaltySaved': if (s.penaltiesSaved != null) add(r, s.penaltiesSaved, s.penaltiesSaved * v); break;
      case 'penaltyMissed': if (s.penaltiesMissed != null) add(r, s.penaltiesMissed, s.penaltiesMissed * v); break;
      case 'yellow': {
        // segundo amarelo vira vermelho: conta só o vermelho
        const y = Math.max(0, s.yellow - (s.secondYellow ?? 0));
        add(r, y, y * v);
        break;
      }
      case 'red': { const q = s.red + (s.secondYellow ?? 0) > 0 ? 1 : 0; add(r, q, q * v); break; }
      case 'ownGoal': if (s.ownGoals) add(r, s.ownGoals, s.ownGoals * v); break;
    }
  }
  return { points: round1(out.reduce((a, b) => a + b.points, 0)), breakdown: out };
}

/** Preço inicial no mercado (moeda fictícia CR). */
export function initialPrice(pos: Position, avgPoints: number, pricing: { base: Record<Position, number>; perAvgPoint: number; min: number; max: number }) {
  const p = (pricing.base[pos] ?? 5) + Math.max(0, avgPoints) * pricing.perAvgPoint;
  return Math.round(Math.min(pricing.max, Math.max(pricing.min, p)) * 10) / 10;
}

/** Variação de preço após uma rodada pontuada. */
export function priceAfterRound(price: number, roundPoints: number, avgPoints: number, pricing: { min: number; max: number; maxChangePerRound: number; changePerPointAboveAvg: number }) {
  const delta = Math.max(-pricing.maxChangePerRound, Math.min(pricing.maxChangePerRound, (roundPoints - avgPoints) * pricing.changePerPointAboveAvg));
  return Math.round(Math.min(pricing.max, Math.max(pricing.min, price + delta)) * 10) / 10;
}
