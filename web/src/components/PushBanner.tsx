import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { enablePush, pushState } from '../lib/push';

/** Convite para ativar os alertas de gol, assistência e cartão do seu time. Some quando já está ativo. */
export function PushBanner() {
  const [state, setState] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState).catch(() => setState('sem-suporte')); }, []);
  if (!state || state === 'ativo' || state === 'sem-suporte') return msg ? <p className="mb-4 text-sm text-flood">{msg}</p> : null;
  const on = async () => {
    setBusy(true); setMsg(null);
    try { await enablePush(); setState('ativo'); setMsg('Alertas ativados neste aparelho! Mandamos uma notificação de teste.'); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="card mb-6 flex flex-wrap items-center gap-3 border-flood/30 p-4">
      <BellRing className="h-6 w-6 shrink-0 text-flood" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-semibold">Alertas do seu time</div>
        <div className="text-mute">
          {state === 'instalar' && 'No iPhone: toque em Compartilhar → "Adicionar à Tela de Início", abra o EuroResenha por lá e ative aqui.'}
          {state === 'bloqueado' && 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador e volte aqui.'}
          {state === 'desligado' && 'Receba gol, assistência e cartão dos seus jogadores assim que o jogo for apurado.'}
        </div>
        {msg && <div className="mt-1 text-coral">{msg}</div>}
      </div>
      {state === 'desligado' && <button className="btn-primary" disabled={busy} onClick={on}>{busy ? 'Ativando…' : 'Ativar alertas'}</button>}
    </div>
  );
}
