import { m } from 'motion/react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Fotos } from './ferramentas/Fotos';
import { Juntar, MarcaDagua, Organizar } from './ferramentas/Paginas';
import { ColocarSenha, Comprimir, ParaWord, TirarSenha } from './ferramentas/Simples';
import { curarTelaDoIos } from './lib/telaIos';
import { FERRAMENTAS, type IdFerramenta } from './lib/nucleo';
import { Ajustes, abrirArquivos, EditarInicio, Inicio } from './screens/Inicio';
import { ehAba, ir, useUI, type Aba, type Rota } from './store';
import { Ico } from './ui/Ico';
import { SenhaDialog, Visualizador } from './ui/Overlays';
import { SheetHost } from './ui/Sheet';
import { Toasts } from './ui/Toasts';

curarTelaDoIos();

const TELAS: Record<IdFerramenta, ComponentType<{ ativa: boolean }>> = {
  images: memo(Fotos), unlock: memo(TirarSenha), merge: memo(Juntar), organize: memo(Organizar),
  watermark: memo(MarcaDagua), protect: memo(ColocarSenha), compress: memo(Comprimir), word: memo(ParaWord),
};
const ABAS: { id: Aba; label: string; ic: 'ferramentas' | 'ajustes'; dom: string }[] = [
  { id: 'home', label: 'Ferramentas', ic: 'ferramentas', dom: 'tab-home' },
  { id: 'settings', label: 'Ajustes', ic: 'ajustes', dom: 'tab-set' },
];
const ORDEM: Record<string, number> = { home: 0, settings: 1, edit: 2 };
/** A troca de tela é "voltar" (desliza da esquerda) ou "ir" (da direita)? */
const ehVolta = (de: Rota | null, para: Rota) => de != null && (para === 'home' || (para in ORDEM && de in ORDEM ? ORDEM[para] < ORDEM[de] : para in ORDEM));

export default function App() {
  const rota = useUI((s) => s.rota), anterior = useUI((s) => s.anterior);
  // telas de ferramenta ficam montadas depois da 1ª visita: voltar não perde o que estava aberto
  const [visitadas, setVisitadas] = useState<Set<IdFerramenta>>(() => new Set(FERRAMENTAS.map((f) => f.id).filter((id) => id === rota)));
  useEffect(() => { if (!ehAba(rota) && rota !== 'edit') setVisitadas((v) => (v.has(rota) ? v : new Set(v).add(rota))); }, [rota]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [rota]);
  // Tela que acabou de aparecer chega pronta: sem transições de estado (pílula do segmentado, chaves, campos)
  // "andando" para o lugar no 1º quadro — no Safari elas disparavam e parecia que a lista estava carregando.
  const appRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = appRef.current!;
    el.dataset.quieto = '';
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => { delete el.dataset.quieto; }); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [rota]);
  // trocar de aba é instantâneo (como no iOS); deslizar é só para entrar e sair de uma tela
  const entreAbas = anterior != null && ehAba(anterior) && ehAba(rota);
  const dir = ehVolta(anterior, rota) ? 'dir-b' : 'dir-f';
  return (
    <div id="app" ref={appRef} className={`${dir}${anterior && !entreAbas ? ' trocou' : ''}`} data-rota={rota}>
      <main>
        <section className="view screen" id="v-home" hidden={rota !== 'home'}><Inicio /></section>
        <section className="view screen" id="v-settings" hidden={rota !== 'settings'}><Ajustes /></section>
        <section className="view screen" id="v-edit" hidden={rota !== 'edit'}><EditarInicio ativa={rota === 'edit'} /></section>
        {FERRAMENTAS.filter((f) => visitadas.has(f.id)).map(({ id }) => { const T = TELAS[id]; return <T key={id} ativa={rota === id} />; })}
      </main>
      <BarraDeAbas visivel={ehAba(rota)} aba={ehAba(rota) ? rota : 'home'} />
      <SheetHost />
      <Visualizador />
      <SenhaDialog />
      <Toasts />
    </div>
  );
}

/**
 * Barra de abas de vidro com o + no meio (o mesmo desenho do Fluxo). Arrastar o dedo pela barra leva a
 * bolha junto (como no iOS 26) e, ao soltar, abre a aba mais perto. Toque simples continua igual.
 */
function BarraDeAbas({ visivel, aba }: { visivel: boolean; aba: Aba }) {
  const pill = useRef<HTMLSpanElement>(null);
  const st = useRef<{ x0: number; ativo: boolean; base: number; tabs: { id: Aba; el: HTMLElement; l: number; w: number }[]; alvo?: Aba } | null>(null);
  const ignorar = useRef(0);
  const marcar = (alvo?: Aba) => st.current?.tabs.forEach((t) => t.el.classList.toggle('alvo', t.id === alvo));
  const fim = (e: React.PointerEvent<HTMLDivElement>, cancelou: boolean) => {
    const s = st.current; st.current = null;
    if (!s?.ativo) return;
    ignorar.current = performance.now();
    e.currentTarget.classList.remove('arrastando'); marcar(undefined);
    if (pill.current) pill.current.style.transform = ''; // a regra do CSS leva a bolha pro lugar com a mola
    if (!cancelou && s.alvo) ir(s.alvo);
  };
  return (
    <nav className="tabbar" id="tabbar" hidden={!visivel} aria-label="Menu">
      <div className="tabs" data-tab={aba}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('.fab') || e.button > 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          const els = [...e.currentTarget.querySelectorAll<HTMLElement>('.tab')];
          st.current = { x0: e.clientX, ativo: false, base: box.left, tabs: els.map((el, k) => { const r = el.getBoundingClientRect(); return { id: ABAS[k].id, el, l: r.left - box.left, w: r.width }; }) };
        }}
        onPointerMove={(e) => {
          const s = st.current, p = pill.current; if (!s || !p) return;
          if (!s.ativo) {
            if (Math.abs(e.clientX - s.x0) < 8) return;
            s.ativo = true; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('arrastando');
          }
          const x = e.clientX - s.base, w = s.tabs[0].w;
          const pos = Math.max(s.tabs[0].l, Math.min(s.tabs[s.tabs.length - 1].l, x - w / 2));
          p.style.transform = `translateX(${pos - 6}px)`; // 6px = padding da barra (left da bolha)
          let alvo = s.tabs[0], d = Infinity;
          for (const t of s.tabs) { const dd = Math.abs(t.l + t.w / 2 - x); if (dd < d) { d = dd; alvo = t; } }
          if (alvo.id !== s.alvo) { s.alvo = alvo.id; marcar(alvo.id); }
        }}
        onPointerUp={(e) => fim(e, false)} onPointerCancel={(e) => fim(e, true)}
        onClickCapture={(e) => { if (performance.now() - ignorar.current < 400) { e.stopPropagation(); e.preventDefault(); } }}>
        <span className="tab-pill lente" aria-hidden ref={pill} />
        <TabBtn {...ABAS[0]} on={aba === 'home'} />
        <label className="fab" id="tab-open" aria-label="Abrir arquivo">
          <Ico n="mais" size={28} />
          <input type="file" id="open-file" accept="application/pdf,.pdf,image/*" multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) abrirArquivos(fs); }} />
        </label>
        <TabBtn {...ABAS[1]} on={aba === 'settings'} />
      </div>
    </nav>
  );
}

function TabBtn({ id, label, ic, dom, on }: (typeof ABAS)[number] & { on: boolean }) {
  return (
    <m.button type="button" whileTap={{ scale: 0.9 }} id={dom} className={`tab ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => ir(id)}>
      <span className="tab-ic"><Ico n={ic} size={22} /></span>
      <span className="tab-l">{label}</span>
    </m.button>
  );
}
