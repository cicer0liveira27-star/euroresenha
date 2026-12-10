import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { env, ROOT_DIR } from '../config/env.js';

let embedded: { stop: () => Promise<boolean> } | null = null;

/**
 * Conecta ao MongoDB. Sem MONGODB_URI, sobe um MongoDB embutido que guarda os
 * dados em ./data/db (persistem entre reinícios) — assim basta colar as chaves.
 */
export async function connectDb(uriOverride?: string) {
  if (mongoose.connection.readyState === 1) return;
  let uri = uriOverride ?? env.MONGODB_URI;
  if (!uri && process.env.VERCEL) throw new Error('MONGODB_URI não configurado nas variáveis de ambiente da Vercel.');
  if (!uri) {
    // se o servidor já estiver rodando com o banco embutido, reaproveita
    try {
      await mongoose.connect('mongodb://127.0.0.1:27027/euroresenha', { serverSelectionTimeoutMS: 1500 });
      console.log('[db] conectado ao MongoDB embutido já em execução');
      return;
    } catch {
      await mongoose.disconnect().catch(() => undefined);
    }
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.join(ROOT_DIR, 'data', 'db');
    fs.mkdirSync(dbPath, { recursive: true });
    const server = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: 'wiredTiger', port: 27027 },
    });
    embedded = server;
    uri = server.getUri('euroresenha');
    console.log(`[db] MongoDB embutido em ${dbPath}`);
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  console.log('[db] conectado');
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (embedded) await embedded.stop();
}
