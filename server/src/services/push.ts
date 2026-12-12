import webpush from 'web-push';
import { Types } from 'mongoose';
import { FantasyTeam, LineupSnapshot, Match, NotifyLog, Player, PlayerMatchStat, PushSubscription, Rodada } from '../models/index.js';

const PUBLIC = process.env.VAPID_PUBLIC_KEY;
const PRIVATE = process.env.VAPID_PRIVATE_KEY;
let ready = false;
function setup() {
  if (ready) return true;
  if (!PUBLIC || !PRIVATE) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@euroresenha.app', PUBLIC, PRIVATE);
  ready = true;
  return true;
}
export const pushPublicKey = () => PUBLIC ?? null;

/** Manda uma notificação para todos os aparelhos de um usuário; remove inscrições que expiraram. */
export async function sendToUser(userId: Types.ObjectId | string, payload: { title: string; body: string; url?: string; tag?: string; kind?: 'gol' | 'cartao' }) {
  if (!setup()) return 0;
  const subs = await PushSubscription.find({ user: userId }).lean();
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys?.p256dh ?? '', auth: s.keys?.auth ?? '' } }, JSON.stringify(payload), { TTL: 6 * 3600 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
    }
  }
  return sent;
}

/** Texto do alerta: "⚽ Gol de Raphinha (Barça)", com assistência e cartões. */
export function eventLines(name: string, s: { goals?: number | null; assists?: number | null; yellow?: number | null; red?: number | null; secondYellow?: number | null }) {
  const out: string[] = [];
  const n = (v?: number | null) => v ?? 0;
  if (n(s.goals)) out.push(n(s.goals) > 1 ? `⚽ ${n(s.goals)} gols de ${name}` : `⚽ Gol de ${name}`);
  if (n(s.assists)) out.push(n(s.assists) > 1 ? `🅰️ ${n(s.assists)} assistências de ${name}` : `🅰️ Assistência de ${name}`);
  if (n(s.red) || n(s.secondYellow)) out.push(`🟥 Cartão vermelho para ${name}`);
  else if (n(s.yellow)) out.push(`🟨 Cartão amarelo para ${name}`);
  return out;
}

/**
 * Depois que as estatísticas de um jogo são lidas: avisa cada dono de time que tem o jogador na
 * escalação da rodada (titular ou reserva) sobre gol, assistência e cartões. Cada alerta sai uma vez.
 */
export async function notifyMatchEvents(matchId: Types.ObjectId) {
  if (!setup()) return { sent: 0, reason: 'sem chaves VAPID' };
  const match = await Match.findById(matchId).select('kickoff home away score').populate('home away', 'shortName name').lean();
  if (!match?.kickoff) return { sent: 0 };
  const rodada = await Rodada.findOne({ start: { $lte: match.kickoff }, end: { $gte: match.kickoff }, status: { $in: ['fechada', 'pontuada'] } }).lean();
  if (!rodada) return { sent: 0 };
  const rows = await PlayerMatchStat.find({ match: matchId, $or: [{ goals: { $gt: 0 } }, { assists: { $gt: 0 } }, { yellow: { $gt: 0 } }, { red: { $gt: 0 } }] }).lean();
  if (!rows.length) return { sent: 0 };
  const snaps = await LineupSnapshot.find({ rodada: rodada._id }).select('team starters bench').lean();
  const players = new Map((await Player.find({ _id: { $in: rows.map((r) => r.player) } }).select('name').lean()).map((p) => [String(p._id), p.name]));
  const home: any = match.home;
  const away: any = match.away;
  const score = match.score ? `${home?.shortName ?? home?.name} ${match.score.home ?? '-'} x ${match.score.away ?? '-'} ${away?.shortName ?? away?.name}` : '';
  let sent = 0;
  for (const snap of snaps) {
    const s: any = snap;
    const inTeam = new Set([...snap.starters.map(String), ...Object.values(s.bench ?? {}).filter(Boolean).map(String)]);
    // cada lance vira uma chave (jogo + time + jogador + tipo + quantidade): a leitura parcial avisa o
    // que já aconteceu e a leitura final avisa só o que for novo
    const fresh: string[] = [];
    let good = false; // gol ou assistência = torcida vibrando; só cartão = torcida desanimada
    for (const r of rows.filter((x) => inTeam.has(String(x.player)))) {
      const name = players.get(String(r.player)) ?? 'jogador';
      const red = (r.red ?? 0) > 0 || ((r as any).secondYellow ?? 0) > 0;
      const evs: [string, number, string][] = [
        ['gol', r.goals ?? 0, (r.goals ?? 0) > 1 ? `⚽ ${r.goals} gols de ${name}` : `⚽ Gol de ${name}`],
        ['assist', r.assists ?? 0, (r.assists ?? 0) > 1 ? `🅰️ ${r.assists} assistências de ${name}` : `🅰️ Assistência de ${name}`],
        ['vermelho', red ? 1 : 0, `🟥 Cartão vermelho para ${name}`],
        ['amarelo', !red && (r.yellow ?? 0) > 0 ? 1 : 0, `🟨 Cartão amarelo para ${name}`],
      ];
      for (const [type, count, text] of evs) {
        if (!count) continue;
        try {
          await NotifyLog.create({ key: `${matchId}:${snap.team}:${r.player}:${type}:${count}` });
          fresh.push(text);
          if (type === 'gol' || type === 'assist') good = true;
        } catch {
          /* já avisado */
        }
      }
    }
    if (!fresh.length) continue;
    const team = await FantasyTeam.findById(snap.team).select('owner').lean();
    if (!team?.owner) continue;
    sent += await sendToUser(team.owner, { title: fresh.length === 1 ? fresh[0] : `${fresh.length} lances do seu time`, body: [fresh.length > 1 ? fresh.join('\n') : '', score].filter(Boolean).join('\n'), url: '/meu-time', tag: `jogo-${matchId}-${Date.now()}`, kind: good ? 'gol' : 'cartao' });
  }
  return { sent };
}
