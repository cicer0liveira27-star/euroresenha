import { env } from '../config/env.js';
import { FootballDataProvider } from './footballData.js';
import { HighlightlyProvider } from './highlightly.js';
import type { CalendarProvider, StatsProvider } from './types.js';

/** Ponto único de escolha dos fornecedores. Trocar de fonte = novo adaptador + variável de ambiente. */
export function getCalendarProvider(): CalendarProvider & { requests: number } {
  return env.CALENDAR_PROVIDER === 'highlightly' ? new HighlightlyProvider() : new FootballDataProvider();
}

export function getStatsProvider(): HighlightlyProvider {
  return new HighlightlyProvider();
}

export type { CalendarProvider, StatsProvider };
