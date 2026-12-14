/**
 * Testes de integração (API + MongoDB). Rodam no seu PC com `npm test`.
 * Usam o MongoDB embutido do mongodb-memory-server; se ele não puder ser baixado, são pulados.
 * Os registros criados aqui são FIXTURES DE TESTE, apagados ao fim — nunca vão para produção.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

let mongo: { getUri: () => string; stop: () => Promise<boolean> } | null = null;
try {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  mongo = await MongoMemoryServer.create();
} catch (e) {
  console.warn('[test] MongoDB embutido indisponível — testes de integração pulados:', (e as Error).message);
}

process.env.ADMIN_EMAILS = 'admin@teste.dev';
const { createApp } = await import('../src/app.js');
const M = await import('../src/models/index.js');
const { processRodadas } = await import('../src/services/rodadas.js');
const app = createApp();

describe.skipIf(!mongo)('API EuroResenha (integração)', () => {
  let token = '';
  let adminToken = '';
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await mongoose.connect(mongo!.getUri());
    const club = await M.Club.create({ name: 'Clube Teste A', leagueKey: 'PL', normName: 'teste a' });
    const club2 = await M.Club.create({ name: 'Clube Teste B', leagueKey: 'PL', normName: 'teste b' });
    const club3 = await M.Club.create({ name: 'Clube Teste C', leagueKey: 'SA', normName: 'teste c' });
    const club4 = await M.Club.create({ name: 'Clube Teste D', leagueKey: 'BL1', normName: 'teste d' });
    const club5 = await M.Club.create({ name: 'Clube Teste E', leagueKey: 'PD', normName: 'teste e' });
    const club6 = await M.Club.create({ name: 'Clube Teste F', leagueKey: 'FL1', normName: 'teste f' });
    // 6 clubes: a escalação de teste fica dentro do limite de 3 jogadores por clube
    const clubs = [club, club2, club3, club4, club5, club6];
    const mk = (name: string, position: string, i: number) =>
      M.Player.create({ name, position, club: clubs[i % clubs.length]._id, leagueKey: clubs[i % clubs.length].leagueKey, price: 5, active: true, status: 'ativo', priceSetAt: new Date() });
    const plan: [string, number][] = [['GOL', 2], ['ZAG', 4], ['LAT', 3], ['MEI', 5], ['ATA', 4]];
    let i = 0;
    for (const [pos, n] of plan) for (let k = 0; k < n; k++) ids[`${pos}${k}`] = String((await mk(`${pos} ${k}`, pos, i++))._id);
    ids.caro = String((await M.Player.create({ name: 'Caro', position: 'ATA', club: club._id, leagueKey: 'PL', price: 150, active: true, priceSetAt: new Date() }))._id);
    ids.club = String(club._id);
    // partida e rodada futura (mercado aberto)
    const kickoff = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    await M.Match.create({ leagueKey: 'PL', season: 2026, kickoff, home: club._id, away: club2._id, status: 'agendado' });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo?.stop();
  });

  it('cadastro valida dados e protege a senha', async () => {
    const bad = await request(app).post('/api/auth/register').send({ name: 'A', email: 'x', password: '1' });
    expect(bad.status).toBe(400);
    const ok = await request(app).post('/api/auth/register').send({ name: 'Cícero', email: 'cicero@teste.dev', password: 'senhaforte123' });
    expect(ok.status).toBe(201);
    token = ok.body.token;
    const raw = await M.User.findOne({ email: 'cicero@teste.dev' }).select('+passwordHash').lean();
    expect(raw!.passwordHash).not.toContain('senhaforte123');
    expect(raw!.passwordHash.startsWith('$2')).toBe(true);
    const adm = await request(app).post('/api/auth/register').send({ name: 'Admin', email: 'admin@teste.dev', password: 'senhaforte123' });
    adminToken = adm.body.token;
    expect(adm.body.user.role).toBe('admin');
  });

  it('login errado é recusado', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'cicero@teste.dev', password: 'errada000' });
    expect(r.status).toBe(401);
  });

  it('rotas protegidas exigem login e admin', async () => {
    expect((await request(app).get('/api/team')).status).toBe(401);
    expect((await request(app).get('/api/admin/status').set('Authorization', `Bearer ${token}`)).status).toBe(403);
    expect((await request(app).get('/api/admin/status').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  it('cria time com orçamento inicial', async () => {
    const r = await request(app).post('/api/team').set('Authorization', `Bearer ${token}`).send({ name: 'Resenha FC', crest: { shape: 'escudo', primary: '#0B3D2E', secondary: '#F2C94C', initials: 'RFC' } });
    expect(r.status).toBe(201);
    expect(r.body.team.budget).toBe(100);
    expect(r.body.team.kit.sponsor).toBeTruthy(); // camisa padrão já vem com patrocínio
  });

  it('camisa: salva modelo e patrocínio, recusa opção inexistente', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const kit = { pattern: 'xadrez', primary: '#111111', secondary: '#FFFFFF', tertiary: '#D9FF4A', collar: 'polo', sponsor: 'funeraria-deus-te-chama' };
    const ok = await request(app).patch('/api/team').set(auth).send({ kit });
    expect(ok.status).toBe(200);
    expect(ok.body.team.kit).toMatchObject(kit);
    const ruim = await request(app).patch('/api/team').set(auth).send({ kit: { ...kit, sponsor: 'patrocinio-de-verdade' } });
    expect(ruim.status).toBe(400);
  });

  it('mercado: filtros e compra/venda com créditos', async () => {
    const list = await request(app).get('/api/players?position=GOL').set('Authorization', `Bearer ${token}`);
    expect(list.body.items.every((p: any) => p.position === 'GOL')).toBe(true);
    const auth = { Authorization: `Bearer ${token}` };
    const caro = await request(app).post(`/api/team/buy/${ids.caro}`).set(auth);
    expect(caro.status).toBe(400);
    expect(caro.body.error).toMatch(/Créditos insuficientes/);
    const b = await request(app).post(`/api/team/buy/${ids.GOL0}`).set(auth);
    expect(b.body.team.budget).toBe(95);
    const dup = await request(app).post(`/api/team/buy/${ids.GOL0}`).set(auth);
    expect(dup.body.error).toMatch(/já está/);
    const s = await request(app).post(`/api/team/sell/${ids.GOL0}`).set(auth);
    expect(s.body.team.budget).toBe(100);
  });

  it('respeita limite por posição', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).post(`/api/team/buy/${ids.GOL0}`).set(auth);
    await request(app).post(`/api/team/buy/${ids.GOL1}`).set(auth);
    await M.Player.create({ name: 'GOL extra', position: 'GOL', club: ids.club, leagueKey: 'PL', price: 1, active: true }).then(async (p) => {
      const r = await request(app).post(`/api/team/buy/${p._id}`).set(auth);
      expect(r.body.error).toMatch(/Limite de 2/);
    });
  });

  it('escalação: valida formação, capitão e elenco', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    for (const k of ['ZAG0', 'ZAG1', 'LAT0', 'LAT1', 'MEI0', 'MEI1', 'MEI2', 'ATA0', 'ATA1', 'ATA2']) {
      const r = await request(app).post(`/api/team/buy/${ids[k]}`).set(auth);
      expect(r.status, `${k}: ${r.body.error}`).toBe(200);
    }
    const starters = ['GOL0', 'ZAG0', 'ZAG1', 'LAT0', 'LAT1', 'MEI0', 'MEI1', 'MEI2', 'ATA0', 'ATA1', 'ATA2'].map((k) => ids[k]);
    const semCap = await request(app).put('/api/team/lineup').set(auth).send({ formation: '4-3-3', starters });
    expect(semCap.body.validation.ok).toBe(false);
    const errada = await request(app).put('/api/team/lineup').set(auth).send({ formation: '4-4-2', starters, captain: ids.ATA0 });
    expect(errada.body.validation.errors.join(' ')).toMatch(/4-4-2 pede/);
    const ok = await request(app).put('/api/team/lineup').set(auth).send({ formation: '4-3-3', starters, captain: ids.ATA0 });
    expect(ok.body.validation).toEqual({ ok: true, errors: [] });
  });

  it('compras simultâneas não burlam o saldo', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const before = await M.FantasyTeam.findOne({ name: 'Resenha FC' }).lean();
    expect(before!.budget).toBe(40);
    const clubX = await M.Club.create({ name: 'Clube Teste X', leagueKey: 'FL1', normName: 'teste x' });
    const mk = (name: string) => M.Player.create({ name, position: 'ZAG', club: clubX._id, leagueKey: 'FL1', price: 25, active: true, status: 'ativo', priceSetAt: new Date() });
    const [a, b] = await Promise.all([mk('ZAG caro A'), mk('ZAG caro B')]);
    const rs = await Promise.all([a, b].map((p) => request(app).post(`/api/team/buy/${p._id}`).set(auth)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    const after = await M.FantasyTeam.findOne({ name: 'Resenha FC' }).lean();
    expect(after!.budget).toBe(15);
    expect(after!.squad).toHaveLength(before!.squad.length + 1);
  });

  it('ligas privadas por convite e ranking', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const l = await request(app).post('/api/leagues').set(auth).send({ name: 'Liga da Resenha', type: 'privada' });
    expect(l.status).toBe(201);
    expect(l.body.inviteCode).toHaveLength(8);
    const det = await request(app).get(`/api/leagues/${l.body._id}`).set(auth);
    expect(det.body.standings[0]).toMatchObject({ position: 1, name: 'Resenha FC' });
    const rk = await request(app).get('/api/rankings/geral').set(auth);
    expect(rk.body.length).toBe(1);
  });

  it('rodada: fecha no 1º jogo, congela escalação e pontua com estatísticas reais', async () => {
    const { rebuildRodadas } = await import('../src/services/rodadas.js');
    // move o jogo para o passado (rodada encerrada) e registra a estatística da partida
    const match = await M.Match.findOne();
    match!.kickoff = new Date(Date.now() - 9 * 24 * 3600 * 1000);
    match!.status = 'encerrado';
    match!.statsStatus = 'ok';
    await match!.save();
    await M.Rodada.deleteMany({});
    await rebuildRodadas();
    await M.PlayerMatchStat.create({ player: ids.ATA0, match: match!._id, kickoff: match!.kickoff, minutes: 90, goals: 1, points: 7 });
    await M.PlayerMatchStat.create({ player: ids.MEI0, match: match!._id, kickoff: match!.kickoff, minutes: 90, points: 2 });
    // a fonte reclassifica um titular depois da escalação salva: o time não pode zerar por isso
    await M.Player.updateOne({ _id: ids.MEI1 }, { $set: { position: 'ATA' } });
    // execuções simultâneas (cron + admin) não podem aplicar a valorização duas vezes
    await Promise.all([processRodadas(), processRodadas()]);
    await processRodadas();
    const rd = await M.Rodada.findOne({ number: 1 });
    expect(rd!.status).toBe('pontuada');
    const team = await M.FantasyTeam.findOne({ name: 'Resenha FC' });
    expect(team!.totalPoints).toBe(16); // capitão 7×2 + 2
    const ata0 = await M.Player.findById(ids.ATA0).lean();
    expect(ata0!.price).toBe(5.5); // +0,5 uma única vez
  });

  it('mercado fecha durante a rodada', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    await M.Rodada.create({ number: 99, start: new Date(Date.now() - 3600e3), end: new Date(Date.now() + 3600e3), lockAt: new Date(Date.now() - 60e3), status: 'fechada' });
    const r = await request(app).post(`/api/team/sell/${ids.ATA2}`).set(auth);
    expect(r.status).toBe(423);
  });

  it('admin reabre a rodada e define o horário de fechamento do mercado', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const start = new Date(Date.now() - 2 * 24 * 3600e3);
    const end = new Date(Date.now() + 4 * 24 * 3600e3);
    const rd = await M.Rodada.create({ number: 77, start, end, lockAt: new Date(Date.now() - 24 * 3600e3), status: 'fechada' });
    const team = await M.FantasyTeam.findOne({ name: 'Resenha FC' });
    await M.LineupSnapshot.create({ team: team!._id, rodada: rd._id, rodadaNumber: 77, points: 50, starters: [] });
    await M.Rodada.deleteOne({ number: 99 });
    const lockAt = new Date(Date.now() + 24 * 3600e3);
    const r = await request(app).put('/api/admin/rodadas/77/fechamento').set(auth).send({ lockAt: lockAt.toISOString() });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'aberta', reopened: true, snapshotsRemoved: 1 });
    const saved = await M.Rodada.findOne({ number: 77 });
    expect(saved!.manual).toBe(true);
    expect(saved!.start.getTime()).toBe(lockAt.getTime());
    expect((await M.FantasyTeam.findById(team!._id))!.totalPoints).toBe(16);
    const sell = await request(app).post(`/api/team/sell/${ids.ATA2}`).set({ Authorization: `Bearer ${token}` });
    expect(sell.status).toBe(200); // mercado aberto de novo
  });

  it('abertura do mercado: encerra a rodada, valoriza o elenco e coroa o campeão', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const userAuth = { Authorization: `Bearer ${token}` };
    await M.Rodada.deleteOne({ number: 77 });
    const team = await M.FantasyTeam.findOne({ name: 'Resenha FC' });
    const start = new Date(Date.now() - 2 * 24 * 3600e3);
    const rd = await M.Rodada.create({ number: 50, start, end: new Date(Date.now() + 2 * 24 * 3600e3), lockAt: start, status: 'fechada' });
    const m = await M.Match.create({ leagueKey: 'PL', season: 2026, kickoff: new Date(Date.now() - 24 * 3600e3), home: ids.club, away: ids.club, status: 'encerrado', statsStatus: 'ok' });
    await M.PlayerMatchStat.create({ player: ids.ATA1, match: m._id, kickoff: m.kickoff, minutes: 90, goals: 2, points: 12 });
    await M.LineupSnapshot.create({ team: team!._id, rodada: rd._id, rodadaNumber: 50, starters: [ids.ATA1], captain: ids.ATA1, formation: '4-3-3' });
    expect((await request(app).get('/api/meta')).body.marketOpen).toBe(false);
    // jogo da rodada depois do horário escolhido: o servidor pede confirmação
    const later = await M.Match.create({ leagueKey: 'PL', season: 2026, kickoff: new Date(Date.now() + 24 * 3600e3), home: ids.club, away: ids.club, status: 'agendado' });
    const conf = await request(app).put('/api/admin/rodadas/50/abertura').set(auth).send({ openAt: new Date().toISOString() });
    expect(conf.status).toBe(409);
    expect(conf.body.error).toMatch(/1 jogo/);
    expect((await M.Rodada.findOne({ number: 50 }))!.status).toBe('fechada');
    const ok = await request(app).put('/api/admin/rodadas/50/abertura').set(auth).send({ openAt: new Date(Date.now() - 1000).toISOString(), force: true });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('pontuada');
    expect(ok.body.champions).toMatchObject([{ name: 'Resenha FC', points: 24 }]);
    expect((await request(app).get('/api/meta')).body.marketOpen).toBe(true);
    await M.Match.deleteOne({ _id: later._id });
    // parabéns: aparece até ser visto
    const c1 = await request(app).get('/api/team/celebration').set(userAuth);
    expect(c1.body.celebration).toMatchObject({ rodada: 50, points: 24, team: 'Resenha FC' });
    await request(app).post('/api/team/celebration/50/seen').set(userAuth);
    expect((await request(app).get('/api/team/celebration').set(userAuth)).body.celebration).toBeNull();
    // valorizado/desvalorizado e quanto tem para gastar
    const mine = await request(app).get('/api/team').set(userAuth);
    expect(mine.body.money.rodada).toBe(50);
    expect(mine.body.money.valorizado).toBeGreaterThan(0);
    expect(mine.body.money.disponivel).toBeCloseTo(mine.body.money.saldo + mine.body.money.elenco + mine.body.money.tecnico, 5);
  });

  it('abertura agendada: o mercado só abre no horário escolhido', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    await M.Rodada.create({ number: 51, start: new Date(Date.now() - 3600e3), end: new Date(Date.now() + 3 * 3600e3), lockAt: new Date(Date.now() - 3600e3), status: 'fechada' });
    const openAt = new Date(Date.now() + 3600e3);
    const r = await request(app).put('/api/admin/rodadas/51/abertura').set(auth).send({ openAt: openAt.toISOString() });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('fechada');
    expect((await M.Rodada.findOne({ number: 51 }))!.end.getTime()).toBe(openAt.getTime());
    const meta = (await request(app).get('/api/meta')).body;
    expect(meta.marketOpen).toBe(false);
    expect(new Date(meta.marketOpensAt).getTime()).toBe(openAt.getTime());
    // o horário chega
    await M.Rodada.updateOne({ number: 51 }, { $set: { marketOpensAt: new Date(Date.now() - 1000), end: new Date(Date.now() - 1000) } });
    await processRodadas();
    expect((await M.Rodada.findOne({ number: 51 }))!.status).toBe('pontuada');
    expect((await request(app).get('/api/meta')).body.marketOpen).toBe(true);
  });

  it('admin altera regras de pontuação sem mexer no código', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const cfg = (await request(app).get('/api/admin/config').set(auth)).body;
    const scoring = cfg.scoring.map((r: any) => (r.key === 'goal' ? { ...r, points: 10, byPosition: undefined } : r));
    const put = await request(app).put('/api/admin/config').set(auth).send({ scoring });
    expect(put.status).toBe(200);
    expect(put.body.scoring.find((r: any) => r.key === 'goal').points).toBe(10);
    const bad = await request(app).put('/api/admin/config').set(auth).send({ formations: { '4-4-3': { GOL: 1, ZAG: 2, LAT: 2, MEI: 4, ATA: 3 } } });
    expect(bad.status).toBe(400);
  });
});
