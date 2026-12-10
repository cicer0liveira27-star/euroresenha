/**
 * Teste com REQUISIÇÕES REAIS às duas fontes. Rode: `npm run test:providers`
 * Consome ~5 requisições da football-data (throttled) e ~8 da Highlightly.
 */
import { env, SEASON_LABEL } from '../config/env.js';
import { LEAGUES } from '../config/leagues.js';
import { connectDb, disconnectDb } from '../db/connect.js';
import { FootballDataProvider } from '../providers/footballData.js';
import { HighlightlyProvider } from '../providers/highlightly.js';

const ok = (m: string) => console.log(`  ✅ ${m}`);
const bad = (m: string) => console.log(`  ❌ ${m}`);
const info = (m: string) => console.log(`  ℹ️  ${m}`);

async function main() {
  console.log(`\nEuroResenha — teste das fontes de dados (temporada ${SEASON_LABEL}, season=${env.SEASON_YEAR})\n`);
  await connectDb();
  let failures = 0;

  console.log('▶ football-data.org');
  if (!env.FOOTBALL_DATA_API_KEY) {
    bad('FOOTBALL_DATA_API_KEY vazio no .env');
    failures++;
  } else {
    const fd = new FootballDataProvider();
    for (const lg of LEAGUES) {
      try {
        const clubs = await fd.fetchClubs(lg, env.SEASON_YEAR);
        ok(`${lg.name}: ${clubs.length} clubes (ex.: ${clubs.slice(0, 3).map((c) => c.name).join(', ')})`);
      } catch (e) {
        bad(`${lg.name}: ${(e as Error).message}`);
        failures++;
      }
    }
    try {
      const m = await fd.fetchMatches(LEAGUES[0], env.SEASON_YEAR);
      const done = m.filter((x) => x.status === 'encerrado').length;
      ok(`Premier League: ${m.length} partidas na temporada, ${done} encerradas`);
    } catch (e) {
      bad(`Partidas: ${(e as Error).message}`);
      failures++;
    }
  }

  console.log('\n▶ Highlightly');
  if (!env.HIGHLIGHTLY_API_KEY) {
    bad('HIGHLIGHTLY_API_KEY vazio no .env');
    failures++;
  } else {
    const hl = new HighlightlyProvider();
    try {
      const ids: Record<string, number | null> = {};
      for (const lg of LEAGUES) {
        ids[lg.key] = await hl.resolveLeagueId(lg, env.SEASON_YEAR);
        ids[lg.key] ? ok(`${lg.name}: leagueId ${ids[lg.key]}`) : (bad(`${lg.name}: liga não encontrada`), failures++);
      }
      if (ids.PL) {
        const matches = await hl.fetchMatchesByLeagueId(ids.PL, env.SEASON_YEAR);
        const finished = matches.filter((m) => m.status === 'encerrado').sort((a, b) => b.kickoff.getTime() - a.kickoff.getTime());
        ok(`Premier League: ${matches.length} partidas (${finished.length} encerradas)`);
        if (finished[0]) {
          const box = await hl.fetchBoxScore(finished[0].externalId);
          const players = box.teams.flatMap((t) => t.players);
          players.length
            ? ok(`Box-score ${finished[0].home.name} x ${finished[0].away.name}: ${players.length} jogadores com minutos, gols, assistências, cartões`)
            : (bad('Box-score veio vazio (o plano pode não incluir estatísticas por jogador)'), failures++);
          const sample = players.find((p) => p.minutes > 0);
          if (sample) info(`Exemplo: ${sample.name} — ${sample.minutes} min, ${sample.goals} gol(s), ${sample.assists} assist., desarmes=${sample.tackles ?? 'n/i'}, defesas=${sample.saves ?? 'n/i'}`);
          if (sample) {
            const prof = await hl.fetchPlayerProfile(sample.externalId);
            prof ? ok(`Perfil: ${prof.fullName ?? prof.name}, ${prof.nationality ?? 'nacionalidade n/i'}, clube atual: ${prof.currentClubName ?? 'n/i'}`) : bad('Perfil vazio');
          }
        } else info('Nenhuma partida encerrada ainda nesta temporada.');
      }
      if (hl.lastPlanMessage) info(`Aviso do plano: ${hl.lastPlanMessage}`);
      info(`Requisições Highlightly usadas neste teste: ${hl.requests}`);
    } catch (e) {
      bad((e as Error).message);
      failures++;
    }
  }

  await disconnectDb();
  console.log(failures ? `\n⚠️  ${failures} problema(s). Veja as mensagens acima.\n` : '\n🎉 As duas fontes responderam com dados reais. Pode rodar `npm run dev`.\n');
  process.exit(failures ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
