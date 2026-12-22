import { GameConfig, Migration } from '../models/index.js';
import { processRodadas, setRodadaLock } from './rodadas.js';
import { FantasyTeam, LineupSnapshot, Match, Player, Rodada, Transaction } from '../models/index.js';
import { countingMatches } from '../config/leagues.js';
import { DEFAULT_SCORING } from '../scoring/defaults.js';
import { rescoreAll } from './players.js';
import { background } from '../utils/background.js';
import { syncCalendar } from './sync.js';
import { recomputeBudgets } from './fantasy.js';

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
    run: () => Player.updateMany({ normName: /cucurella/ }, { $set: { position: 'LAT', positionLocked: true, positionSource: 'admin' } }),
  },
  {
    // Banco de reservas (1 por posição): elenco passa de 15 para 16 e o limite de MEI de 5 para 6
    // (4-5-1/3-5-2 com reserva de meio). Só muda se ainda estiver no valor padrão antigo.
    key: '2026-12-11-elenco-16-com-reservas',
    run: async () => {
      const a = await GameConfig.updateOne({ singleton: 'main', 'squad.maxPlayers': 15 }, { $set: { 'squad.maxPlayers': 16 } });
      const b = await GameConfig.updateOne({ singleton: 'main', 'squad.limits.MEI': 5 }, { $set: { 'squad.limits.MEI': 6 } });
      return { maxPlayers: a.modifiedCount, mei: b.modifiedCount };
    },
  },
  {
    // Tabela de pontuação no padrão Cartola, pedida pelo dono do jogo em 11/12. Recalcula as
    // estatísticas já salvas em segundo plano (rodadas já pontuadas ficam como estão).
    key: '2026-12-11-pontuacao-cartola',
    run: async () => {
      await GameConfig.updateOne({ singleton: 'main' }, { $set: { scoring: DEFAULT_SCORING } });
      background(rescoreAll().catch((e) => console.error('[rescore]', e)));
      return { rules: DEFAULT_SCORING.length };
    },
  },
  {
    // 12/12: gol sofrido (GS) só desconta do goleiro; zagueiro e lateral só perdem o SG no 1º gol.
    key: '2026-12-12-gs-so-goleiro',
    run: async () => {
      const gs = DEFAULT_SCORING.find((r) => r.key === 'goalsConceded')!;
      const sg = DEFAULT_SCORING.find((r) => r.key === 'cleanSheet')!;
      await GameConfig.updateOne(
        { singleton: 'main' },
        { $set: { 'scoring.$[gs].byPosition': gs.byPosition, 'scoring.$[gs].note': gs.note, 'scoring.$[sg].note': sg.note } },
        { arrayFilters: [{ 'gs.key': 'goalsConceded' }, { 'sg.key': 'cleanSheet' }] },
      );
      background(rescoreAll().catch((e) => console.error('[rescore]', e)));
      return { ok: true };
    },
  },
  {
    // Técnicos (11/12): vêm com os clubes da football-data. Busca agora em segundo plano.
    key: '2026-12-11-tecnicos',
    run: async () => {
      background(syncCalendar('automatico').catch((e) => console.error('[tecnicos]', e)));
      return { started: true };
    },
  },
  {
    // 11/12: posições passam a vir do Wikidata para todos (antes só lateral x zagueiro).
    // Reabre a conferência de quem não foi travado pelo admin.
    key: '2026-12-11-posicoes-wikidata-todos',
    run: () => Player.updateMany({ positionLocked: { $ne: true } }, { $unset: { positionCheckedAt: 1 } }),
  },
  {
    // 11/12: o orçamento inicial foi alterado no Admin e os saldos não acompanharam. Refaz pelo livro.
    key: '2026-12-11-saldos-orcamento-inicial',
    run: () => recomputeBudgets(),
  },
  {
    // 11/12: reservas não custam saldo nem ocupam vaga no elenco. Desfaz o elenco 16 / MEI 6 de ontem
    // (só se ainda estiver nesses valores).
    key: '2026-12-11-reserva-gratis-elenco-15',
    run: async () => {
      const a = await GameConfig.updateOne({ singleton: 'main', 'squad.maxPlayers': 16 }, { $set: { 'squad.maxPlayers': 15 } });
      const b = await GameConfig.updateOne({ singleton: 'main', 'squad.limits.MEI': 6 }, { $set: { 'squad.limits.MEI': 5 } });
      return { maxPlayers: a.modifiedCount, mei: b.modifiedCount };
    },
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
  {
    // 21/12 21:30: o fechamento do mercado da rodada 16 foi trocado para 22:00 de hoje, com a rodada
    // quase no fim. Isso reabriu a rodada, apagou as escalações dela e passou o início para 22:00
    // (nenhum jogo contava). Volta o início para terça 15/12 e o fechamento para o 1º jogo da semana;
    // as escalações são refeitas a partir dos times (o mercado esteve fechado a semana toda) e a
    // rodada é pontuada de novo com as estatísticas, que não foram apagadas.
    key: '2026-12-21-restaura-rodada16',
    run: async () => {
      const r = await Rodada.findOne({ number: 16 });
      if (!r || r.status !== 'aberta' || r.start < new Date('2026-12-20T00:00:00Z')) return { skipped: r?.status ?? 'sem rodada' };
      const start = new Date('2026-12-15T03:00:00.000Z');
      const first = await Match.findOne(countingMatches({ kickoff: { $gte: start, $lte: r.end }, status: { $nin: ['adiado', 'cancelado'] } })).sort({ kickoff: 1 }).select('kickoff').lean();
      r.start = start;
      r.lockAt = first?.kickoff ?? start;
      r.manual = true;
      await r.save();
      await processRodadas(); // congela as escalações atuais e pontua a parcial
      const after = await Rodada.findById(r._id).lean();
      return { lockAt: r.lockAt, status: after?.status };
    },
  },
  {
    // Rodada 16, continuação: entre 21:30 e 21:38 de 21/12 o mercado ficou aberto por engano e houve
    // time que vendeu jogadores (ex.: Realmatismo). Na restauração esses times ficaram sem escalação.
    // Refaz a escalação de cada um como estava às 21:30, desfazendo compras e vendas feitas depois.
    key: '2026-12-21-rodada16-escalacoes-faltando',
    run: async () => {
      const r = await Rodada.findOne({ number: 16 });
      if (!r || r.status !== 'fechada') return { skipped: r?.status ?? 'sem rodada' };
      const cutoff = new Date('2026-12-22T00:30:00.000Z');
      const r15 = await Rodada.findOne({ number: 15 }).select('_id').lean();
      const done = new Set((await LineupSnapshot.find({ rodada: r._id }).select('team').lean()).map((x) => String(x.team)));
      const out: { team: string; starters: number; vendasDesfeitas: number; comprasDesfeitas: number }[] = [];
      for (const t of await FantasyTeam.find()) {
        if (done.has(String(t._id))) continue;
        const txs = await Transaction.find({ team: t._id, createdAt: { $gte: cutoff } }).sort({ createdAt: -1 }).lean();
        const squad = new Set((t.squad ?? []).map(String));
        let sold: string[] = [];
        for (const x of txs) {
          const id = String(x.player);
          if (x.type === 'compra') squad.delete(id);
          else { squad.add(id); sold.push(id); }
        }
        sold = [...new Set(sold)];
        const prev = r15 ? await LineupSnapshot.findOne({ team: t._id, rodada: r15._id }).lean() : null;
        const prevStarters = new Set((prev?.starters ?? []).map(String));
        let starters = (t.starters ?? []).map(String).filter((id) => squad.has(id));
        const formation = String(t.formation ?? prev?.formation ?? '4-3-3');
        const [z, m, a] = formation.split('-').map(Number);
        const players = await Player.find({ _id: { $in: [...squad] } }).select('position price').lean();
        const pos = new Map(players.map((p) => [String(p._id), p.position as string]));
        const price = new Map(players.map((p) => [String(p._id), p.price ?? 0]));
        // vagas por posição: zagueiros e laterais dividem a linha de defesa (2 LAT quando a linha tem 4)
        const need: Record<string, number> = { GOL: 1, ZAG: z >= 4 ? z - 2 : z, LAT: z >= 4 ? 2 : 0, MEI: m, ATA: a };
        for (const id of starters) if (pos.get(id) && need[pos.get(id)!] > 0) need[pos.get(id)!]--;
        const cands = [...sold, ...[...squad].filter((id) => !sold.includes(id))]
          .filter((id) => !starters.includes(id))
          .sort((x, y) => Number(prevStarters.has(y)) - Number(prevStarters.has(x)) || (price.get(y) ?? 0) - (price.get(x) ?? 0));
        for (const id of cands) {
          const p = pos.get(id);
          if (p && need[p] > 0 && starters.length < 11) { starters.push(id); need[p]--; }
        }
        if (starters.length < 11) for (const id of cands) if (!starters.includes(id) && starters.length < 11) starters.push(id);
        if (!starters.length) continue;
        let captain = t.captain && starters.includes(String(t.captain)) ? String(t.captain) : prev?.captain && starters.includes(String(prev.captain)) ? String(prev.captain) : null;
        captain ??= [...starters].sort((x, y) => (price.get(y) ?? 0) - (price.get(x) ?? 0))[0];
        await LineupSnapshot.updateOne(
          { team: t._id, rodada: r._id },
          { $set: { rodadaNumber: 16, formation, starters, captain, bench: t.bench ?? {}, luxury: (t as any).luxury ?? null, coach: (t as any).coach ?? null } },
          { upsert: true },
        );
        out.push({ team: t.name, starters: starters.length, vendasDesfeitas: txs.filter((x) => x.type === 'venda').length, comprasDesfeitas: txs.filter((x) => x.type === 'compra').length });
      }
      await processRodadas();
      return { times: out };
    },
  },
  {
    // Rodada 16: escalação do RealMatismo informada pelo dono do jogo (print do app): 4-3-3,
    // capitão Nico Paz. Só grava se achar os 11 jogadores sem dúvida (nome + clube).
    key: '2026-12-21-rodada16-realmatismo-print',
    run: async () => {
      const r = await Rodada.findOne({ number: 16 });
      const t = await FantasyTeam.findOne({ name: /^\s*real\s*matismo\s*$/i });
      if (!r || !t) return { skipped: !r ? 'sem rodada' : 'time não encontrado' };
      const want: [RegExp, RegExp][] = [
        [/haaland/, /manchester city/i], [/esposito/, /inter/i], [/mbapp/, /real madrid/i],
        [/bruno fernandes/, /manchester united/i], [/\bpaz\b/, /como/i], [/wirtz/, /liverpool/i],
        [/cancelo/, /barcelona/i], [/gu[eé]hi|guehi/, /manchester city/i], [/struijk/, /brighton/i],
        [/robertson/, /tottenham/i], [/unai simon|simon/, /athletic/i],
      ];
      const ids: string[] = [];
      const faltando: string[] = [];
      for (const [n, c] of want) {
        const found = (await Player.find({ normName: n }).populate('club', 'name').select('name club').lean()).filter((p: any) => c.test(p.club?.name ?? ''));
        if (found.length !== 1) { faltando.push(`${n.source} (${found.length})`); continue; }
        ids.push(String(found[0]._id));
      }
      if (faltando.length) return { skipped: 'jogadores não encontrados', faltando };
      const antes = await LineupSnapshot.findOne({ team: t._id, rodada: r._id }).select('starters captain formation').lean();
      const igual = !!antes && antes.starters.map(String).sort().join() === [...ids].sort().join() && String(antes.captain) === ids[4];
      await LineupSnapshot.updateOne(
        { team: t._id, rodada: r._id },
        { $set: { rodadaNumber: 16, formation: '4-3-3', starters: ids, captain: ids[4] }, $setOnInsert: { bench: t.bench ?? {}, luxury: (t as any).luxury ?? null, coach: (t as any).coach ?? null } },
        { upsert: true },
      );
      await processRodadas();
      const depois = await LineupSnapshot.findOne({ team: t._id, rodada: r._id }).select('points').lean();
      return { jaEstavaIgual: igual, pontos: depois?.points };
    },
  },
  {
    // v2 (a 1ª tentativa não achou 3 jogadores). Rodada 16: escalação do RealMatismo informada pelo dono do jogo (print do app): 4-3-3,
    // capitão Nico Paz. Só grava se achar os 11 jogadores sem dúvida (nome + clube).
    key: '2026-12-21-rodada16-realmatismo-print-v2',
    run: async () => {
      const r = await Rodada.findOne({ number: 16 });
      const t = await FantasyTeam.findOne({ name: /^\s*real\s*matismo\s*$/i });
      if (!r || !t) return { skipped: !r ? 'sem rodada' : 'time não encontrado' };
      // Bruno Fernandes, Robertson e Unai Simón pelo id (há cadastro duplicado; vale o do preço do print)
      const want: [RegExp | string, RegExp][] = [
        [/haaland/, /manchester city/i], [/esposito/, /inter/i], [/mbapp/, /real madrid/i],
        ['6b1b3fbbfc0cfdc01259b569', /manchester united/i], [/\bpaz\b/, /como/i], [/wirtz/, /liverpool/i],
        [/cancelo/, /barcelona/i], [/gu[eé]hi|guehi/, /manchester city/i], [/struijk/, /brighton/i],
        ['6b1aeea0130154afa1122a28', /tottenham/i], ['6b1aee93130154afa112288c', /athletic/i],
      ];
      const ids: string[] = [];
      const faltando: string[] = [];
      for (const [n, c] of want) {
        const found = (await Player.find(typeof n === 'string' ? { _id: n } : { normName: n }).populate('club', 'name').select('name club').lean()).filter((p: any) => c.test(p.club?.name ?? ''));
        if (found.length !== 1) { faltando.push(`${typeof n === 'string' ? n : n.source} (${found.length})`); continue; }
        ids.push(String(found[0]._id));
      }
      if (faltando.length) return { skipped: 'jogadores não encontrados', faltando };
      const antes = await LineupSnapshot.findOne({ team: t._id, rodada: r._id }).select('starters captain formation').lean();
      const igual = !!antes && antes.starters.map(String).sort().join() === [...ids].sort().join() && String(antes.captain) === ids[4];
      await LineupSnapshot.updateOne(
        { team: t._id, rodada: r._id },
        { $set: { rodadaNumber: 16, formation: '4-3-3', starters: ids, captain: ids[4] }, $setOnInsert: { bench: t.bench ?? {}, luxury: (t as any).luxury ?? null, coach: (t as any).coach ?? null } },
        { upsert: true },
      );
      await processRodadas();
      const depois = await LineupSnapshot.findOne({ team: t._id, rodada: r._id }).select('points').lean();
      return { jaEstavaIgual: igual, pontos: depois?.points };
    },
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
