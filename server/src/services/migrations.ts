import { Migration, Player } from '../models/index.js';
import { setRodadaLock } from './rodadas.js';

/** Cada ajuste roda uma única vez por banco; o resultado fica registrado na coleção migrations. */
const MIGRATIONS: { key: string; run: () => Promise<unknown> }[] = [
  {
    // Rodada 15 tinha fechado por causa de um jogo remarcado isolado (quarta 09/12).
    // Pedido do dono do jogo: mercado fecha sexta 11/12/2026 às 15:00 de Brasília (18:00 UTC).
    key: '2026-12-10-rodada15-fecha-11-12-15h',
    run: () => setRodadaLock(15, new Date('2026-12-11T18:00:00.000Z')),
  },
  {
    // Informado pelo dono do jogo: Marc Cucurella é lateral esquerdo (a súmula só dizia "Defender").
    key: '2026-12-10-cucurella-lateral',
    run: () => Player.updateMany({ normName: /cucurella/ }, { $set: { position: 'LAT', positionLocked: true } }),
  },
  {
    // Informado pelo dono do jogo em 10/12: lesionados (sem data de retorno informada)
    key: '2026-12-10-lesionados-barca',
    run: () =>
      Player.updateMany(
        { normName: { $in: ['xavi espart', 'pedro gonzalez lopez', 'lamine yamal'] } },
        { $set: { status: 'lesionado', statusLocked: true, statusNote: 'Lesionado (informado pelo admin)' }, $unset: { statusUntil: 1 } },
      ),
  },
];

let done: Promise<void> | null = null;

export function runMigrations() {
  done ??= (async () => {
    for (const m of MIGRATIONS) {
      if (await Migration.exists({ key: m.key })) continue;
      try {
        const result = await m.run();
        await Migration.create({ key: m.key, ranAt: new Date(), result });
        console.log(`[migration] ${m.key}`, result);
      } catch (e) {
        console.error(`[migration] ${m.key} falhou:`, e instanceof Error ? e.message : e);
      }
    }
  })();
  return done;
}
