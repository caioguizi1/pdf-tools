/**
 * Atualização rápida e garantida. O service worker sozinho é lento no iPhone (o iOS adia a troca e o
 * GitHub guarda a versão velha em cache por até 10 min). Então, ao abrir e ao voltar para o app, ele
 * pergunta à rede qual é a versão publicada (version.json, sem cache) e, se for outra, troca na hora:
 * pede a versão nova ao service worker e recarrega; se ele não trocar em alguns segundos, desinstala o
 * service worker, limpa o cache do app e recarrega — a próxima abertura já vem da rede.
 */
const BASE = import.meta.env.BASE_URL;
let checando = false;

export async function versaoPublicada(): Promise<string | null> {
  try {
    const r = await fetch(`${BASE}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    return ((await r.json()) as { versao?: string }).versao ?? null;
  } catch { return null; } // sem internet: segue com a atual
}

/** Compara "6.1.0" com "6.0.3" (maior = mais nova). */
const maior = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

export async function procurarAtualizacao(registro: ServiceWorkerRegistration | undefined, aviso: (m: string) => void) {
  if (checando) return 'checando';
  checando = true;
  try {
    const v = await versaoPublicada();
    if (!v || !maior(v, __APP_VERSION__)) return 'em-dia';
    // não fica em laço: tenta cada versão nova no máximo 2 vezes por sessão
    const chave = 'pdf.tentou-' + v, n = +(sessionStorage.getItem(chave) ?? 0);
    if (n >= 2) return 'em-dia';
    sessionStorage.setItem(chave, String(n + 1));
    aviso(`Atualizando para v${v}…`);
    try { await registro?.update(); } catch { /* segue para o plano B */ }
    const espera = registro?.installing ?? registro?.waiting;
    if (espera) {
      espera.postMessage({ type: 'SKIP_WAITING' });
      await new Promise((ok) => { navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 6000); });
    }
    // plano B (ou o service worker já trocou): limpa tudo do app e recarrega da rede
    if (!navigator.serviceWorker.controller || (await versaoNoCache()) !== v) {
      for (const r of (await navigator.serviceWorker?.getRegistrations?.()) ?? []) await r.unregister();
      for (const k of (await caches?.keys?.()) ?? []) await caches.delete(k);
    }
    // ?r= faz o cache do GitHub entregar o index.html novo (sem ele, pode vir o antigo por alguns minutos)
    location.replace(location.pathname + '?r=' + Date.now() + location.hash);
    return 'atualizando';
  } finally { checando = false; }
}
/** A versão que o service worker vai servir na próxima abertura (lida do index.html guardado). */
async function versaoNoCache() {
  try {
    const r = await caches.match(`${BASE}index.html`, { ignoreSearch: true });
    const html = r ? await r.text() : '';
    return /data-versao="([^"]+)"/.exec(html)?.[1] ?? null;
  } catch { return null; }
}
