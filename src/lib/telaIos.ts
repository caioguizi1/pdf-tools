/**
 * iOS (app instalado na tela de início): depois que o teclado abre e fecha, o WebKit às vezes deixa a área do app
 * encolhida até o app ser fechado à força — faixa escura embaixo e a barra flutuando alta. Medir não basta: é preciso
 * esconder e mostrar de novo um elemento da altura da tela, com reflow síncrono no meio, para o WebKit recalcular.
 */
export function curarTelaDoIos() {
  let largura = innerWidth, maior = innerHeight;
  addEventListener('resize', () => { if (innerWidth !== largura) { largura = innerWidth; maior = innerHeight; } else maior = Math.max(maior, innerHeight); });
  const curar = () => {
    const a = document.activeElement;
    if (a && a.matches('input,textarea,[contenteditable]')) return; // teclado ainda aberto
    if (maior - innerHeight <= 4) return; // só quando ficou preso menor
    const y = scrollY, app = document.getElementById('app');
    if (app) { app.style.display = 'none'; void app.offsetHeight; app.style.display = ''; }
    document.body.style.display = 'none'; void document.body.offsetHeight; document.body.style.display = '';
    scrollTo(scrollX, y);
  };
  // o tamanho às vezes chega depois do blur: confere de novo quando a tela muda de tamanho sem campo em foco
  addEventListener('resize', () => setTimeout(curar, 140));
  document.addEventListener('blur', (e) => { if ((e.target as Element)?.matches?.('input,textarea')) setTimeout(curar, 140); }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(curar, 140); });
  addEventListener('pageshow', () => setTimeout(curar, 140));
}
