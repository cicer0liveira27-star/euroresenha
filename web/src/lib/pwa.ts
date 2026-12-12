import { useEffect, useState } from 'react';

// Evento do Chrome/Edge/Android que permite mostrar nosso próprio botão "Instalar app".
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function registerPwa() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; notify(); });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  // Em dev o Vite faz hot reload; o service worker só entra no build de produção.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => { /* sem SW, o site segue normal */ }));
  }
  // alerta chegou com o site aberto: torcida vibrando (gol/assistência) ou desanimada (cartão)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'alerta') playCrowd(e.data.kind === 'cartao' ? 'cartao' : 'gol');
    });
  }
  // navegadores só deixam tocar som depois de um toque na página: "destrava" o áudio no primeiro toque
  const unlock = () => { for (const a of Object.values(sounds())) { a.muted = true; a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => {}); } window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock, { once: true });
}

let cache: Record<'gol' | 'cartao', HTMLAudioElement> | null = null;
const sounds = () => (cache ??= { gol: new Audio('/sons/gol.mp3'), cartao: new Audio('/sons/cartao.mp3') });

/** Toca o som da torcida (sem som se o navegador bloquear). */
export function playCrowd(kind: 'gol' | 'cartao') {
  const a = sounds()[kind];
  a.currentTime = 0;
  a.volume = 0.9;
  a.play().catch(() => { /* sem permissão de áudio ainda */ });
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** `canInstall`: Android/desktop com prompt nativo. `iosHint`: iPhone no Safari, instala pelo menu Compartilhar. */
export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force((n) => n + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  const installed = isStandalone();
  return {
    canInstall: !installed && !!deferred,
    iosHint: !installed && !deferred && isIos(),
    install: async () => { if (!deferred) return; await deferred.prompt(); await deferred.userChoice; deferred = null; notify(); },
  };
}
