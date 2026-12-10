import { waitUntil } from '@vercel/functions';

/** Mantém tarefas rodando após a resposta (Vercel waitUntil); localmente é só "fire and forget". */
export function background(task: Promise<unknown>) {
  const p = task.catch((e) => console.error('[background]', e instanceof Error ? e.message : e));
  if (process.env.VERCEL) waitUntil(p);
}
