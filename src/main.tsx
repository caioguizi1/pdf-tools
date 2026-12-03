import { LazyMotion, MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { Component, type ReactNode } from 'react';
import { aplicarTema } from './lib/prefs';
import { preaquecer } from './lib/motores';
import { procurarAtualizacao } from './lib/atualizar';
import { toast } from './store';
import './styles.css';

aplicarTema();
// carregou bem: libera o recarregar automático (index.html) para a próxima vez e tira o ?r= do endereço
try { sessionStorage.removeItem('pdf.recarregou'); } catch { /* ok */ }
if (/[?&]r=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);

// Atualizações sem botão: o app procura versão nova ao abrir/voltar (igual ao Fluxo).
let registro: ServiceWorkerRegistration | undefined;
registerSW({ immediate: true, onRegisteredSW: (_url, r) => { registro = r; } });
// limpa o cache offline da v5 (antes do React), que o service worker novo não conhece
if ('caches' in window) caches.keys().then((ks) => ks.filter((k) => k.startsWith('pdf-v')).forEach((k) => caches.delete(k))).catch(() => {});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') procurarAtualizacao(registro, toast);
});
setTimeout(() => procurarAtualizacao(registro, toast), 1500); // ao abrir
try {
  const antes = localStorage.getItem('pdf.versao');
  localStorage.setItem('pdf.versao', __APP_VERSION__);
  if (antes && antes !== __APP_VERSION__) setTimeout(() => toast(`Atualizado para v${__APP_VERSION__}`), 900);
} catch { /* sem armazenamento */ }

// motores de PDF: chegam logo depois da 1ª tela
('requestIdleCallback' in window ? requestIdleCallback : (f: () => void) => setTimeout(f, 300))(() => preaquecer());

/** Erro de tela: em vez de sumir tudo, mostra o socorro (index.html) com o motivo. */
class Protecao extends Component<{ children: ReactNode }, { erro: boolean }> {
  state = { erro: false };
  static getDerivedStateFromError() { return { erro: true }; }
  componentDidCatch(e: Error) { (window as unknown as { __socorro?: (m: string) => void }).__socorro?.('tela: ' + (e?.message ?? e)); }
  render() { return this.state.erro ? null : this.props.children; }
}

const loadFeatures = () => import('./motion-features').then((r) => r.default);
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">
        <Protecao><App /></Protecao>
      </MotionConfig>
    </LazyMotion>
  </StrictMode>,
);
