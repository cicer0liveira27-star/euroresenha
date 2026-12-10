#!/usr/bin/env node
/**
 * EuroResenha — configuração guiada.  Rode:  npm run setup
 * Pede as chaves, testa cada uma com 1 requisição real e grava o arquivo .env.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');
const examplePath = path.join(root, '.env.example');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
const queue = [];
const waiters = [];
let closed = false;
rl.on('line', (l) => (waiters.length ? waiters.shift()(l) : queue.push(l)));
rl.on('close', () => { closed = true; while (waiters.length) waiters.shift()(''); });
const question = (q) => {
  process.stdout.write(q);
  if (queue.length) { const l = queue.shift(); if (!process.stdin.isTTY) process.stdout.write(`${l}\n`); return Promise.resolve(l); }
  if (closed) { process.stdout.write('\n'); return Promise.resolve(''); }
  return new Promise((res) => waiters.push(res));
};

const current = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) current[m[1]] = m[2];
  }
}
const mask = (v) => (v ? `${v.slice(0, 4)}…${v.slice(-4)}` : 'vazio');
async function ask(q, key, def = '') {
  const prev = current[key] || def;
  const a = (await question(`${q}${prev ? ` [Enter = ${key.includes('KEY') ? mask(prev) : prev}]` : ''}: `)).trim();
  return a || prev;
}

async function testFootballData(key) {
  try {
    const r = await fetch('https://api.football-data.org/v4/competitions/PL', { headers: { 'X-Auth-Token': key } });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, msg: `ok — ${j.name ?? 'Premier League'} encontrada` };
    return { ok: false, msg: `HTTP ${r.status}: ${j.message ?? r.statusText}` };
  } catch (e) {
    return { ok: false, msg: `sem conexão (${e.message})` };
  }
}

const HL_BASES = [
  { url: 'https://sports.highlightly.net/football', label: 'Highlightly — All Sports API' },
  { url: 'https://soccer.highlightly.net', label: 'Highlightly — Football API' },
  { url: 'https://sport-highlights-api.p.rapidapi.com/football', label: 'RapidAPI — All Sports' },
  { url: 'https://football-highlights-api.p.rapidapi.com', label: 'RapidAPI — Football' },
];
async function detectHighlightly(key) {
  for (const b of HL_BASES) {
    try {
      const headers = { 'x-rapidapi-key': key };
      if (b.url.includes('rapidapi.com')) headers['x-rapidapi-host'] = new URL(b.url).host;
      const r = await fetch(`${b.url}/leagues?leagueName=Premier%20League&countryName=England&limit=1`, { headers });
      if (r.ok) {
        const j = await r.json().catch(() => ({}));
        return { ok: true, base: b.url, msg: `ok — ${b.label}${j?.plan?.tier ? ` (plano ${j.plan.tier})` : ''}` };
      }
    } catch {
      /* tenta a próxima */
    }
  }
  return { ok: false, msg: 'a chave não funcionou em nenhum endereço da Highlightly (confira se copiou inteira)' };
}

console.log('\n⚽  EuroResenha — configuração (temporada 2026/2027)\n');
console.log('Cole as chaves e aperte Enter. Elas ficam só no arquivo .env do seu computador.\n');

const fdKey = await ask('1) Chave da football-data.org', 'FOOTBALL_DATA_API_KEY');
if (fdKey) {
  const t = await testFootballData(fdKey);
  console.log(`   ${t.ok ? '✅' : '❌'} football-data.org: ${t.msg}`);
}
const hlKey = await ask('2) Chave da Highlightly', 'HIGHLIGHTLY_API_KEY');
let hlBase = current.HIGHLIGHTLY_BASE_URL || 'https://sports.highlightly.net/football';
if (hlKey) {
  const t = await detectHighlightly(hlKey);
  console.log(`   ${t.ok ? '✅' : '❌'} Highlightly: ${t.msg}`);
  if (t.ok) hlBase = t.base;
}
const hlLimit = await ask('3) Limite diário de requisições do seu plano Highlightly', 'HIGHLIGHTLY_DAILY_LIMIT', '100');
const admin = await ask('4) Seu e-mail (vira administrador ao se cadastrar no site)', 'ADMIN_EMAILS');
const mongo = await ask('5) MongoDB (Enter = banco embutido, recomendado)', 'MONGODB_URI', '');
rl.close();

const values = {
  ...current,
  FOOTBALL_DATA_API_KEY: fdKey,
  HIGHLIGHTLY_API_KEY: hlKey,
  HIGHLIGHTLY_BASE_URL: hlBase,
  HIGHLIGHTLY_DAILY_LIMIT: hlLimit || '100',
  ADMIN_EMAILS: admin,
  MONGODB_URI: mongo,
  JWT_SECRET: current.JWT_SECRET || crypto.randomBytes(48).toString('hex'),
};
const template = fs.readFileSync(examplePath, 'utf8');
const out = template.replace(/^([A-Z0-9_]+)=(.*)$/gm, (_, k, v) => `${k}=${values[k] ?? v}`);
fs.writeFileSync(envPath, out, { mode: 0o600 });
console.log(`\n✅ Arquivo .env salvo.`);
console.log('\nPróximos passos:');
console.log('   npm run test:providers   → confirma os dados reais das 5 ligas');
console.log('   npm run dev              → abre o site em http://localhost:5173\n');
