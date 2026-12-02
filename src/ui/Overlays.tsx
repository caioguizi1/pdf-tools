/** Camadas por cima de tudo: o diálogo de senha e o visualizador do arquivo pronto. */
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { abrirPdf } from '../lib/motores';
import { paginas } from '../lib/nucleo';
import { useUI } from '../store';
import { BotoesSalvar } from './Tela';
import { spring } from './motion';

/** "Este PDF tem senha" — campo de senha com destaque e os botões Cancelar · Abrir. */
export function SenhaDialog() {
  const s = useUI((x) => x.senha);
  const [v, setV] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => { if (s) { setV(''); setTimeout(() => inp.current?.focus(), 40); } }, [s]);
  return (
    <AnimatePresence>
      {s && (
        <m.div className="ov" id="ov" key="ov" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <m.form className="dlg" id="dlg" initial={{ scale: 0.94, y: 10 }} animate={{ scale: 1, y: 0 }} transition={spring}
            onSubmit={(e) => { e.preventDefault(); s.responder(v); }}>
            <h3 id="dlg-t">{s.errada ? 'Senha incorreta' : 'Este PDF tem senha'}</h3>
            <p id="dlg-p" className={s.errada ? 'bad' : ''}>{s.errada ? 'Confira e tente de novo.' : s.nome}</p>
            <input ref={inp} type="password" id="dlg-pw" className="field" autoComplete="off" aria-label="Senha" placeholder="Senha" value={v} onChange={(e) => setV(e.target.value)} />
            <div className="db">
              <button type="button" className="btn ghost" id="dlg-cancel" onClick={() => s.responder(null)}>Cancelar</button>
              <button type="submit" className="btn primary">Abrir</button>
            </div>
          </m.form>
        </m.div>
      )}
    </AnimatePresence>
  );
}

/** Ver o PDF pronto, página por página (espaço reservado antes de desenhar: nada pula). */
export function Visualizador() {
  const ver = useUI((x) => x.ver);
  const fechar = () => useUI.setState({ ver: null });
  const [n, setN] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ver) return;
    document.documentElement.classList.add('sheet-open');
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    addEventListener('keydown', esc);
    let vivo = true, doc: PDFDocumentProxy | null = null;
    (async () => {
      const box = lista.current!;
      box.replaceChildren(); box.scrollTop = 0; setN(0);
      doc = await abrirPdf(ver.bytes);
      if (!vivo) { doc.destroy(); return; }
      setN(doc.numPages);
      const cssW = Math.min(640, box.clientWidth - 32), dpr = Math.min(2.5, devicePixelRatio || 1), caixas: HTMLDivElement[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 }), c = document.createElement('div');
        c.className = 'vpage'; c.style.aspectRatio = `${vp.width} / ${vp.height}`;
        const num = document.createElement('span'); num.className = 'vn'; num.textContent = String(i); c.appendChild(num);
        box.appendChild(c); caixas.push(c);
      }
      for (let i = 1; i <= doc.numPages; i++) {
        if (!vivo) return;
        const pg = await doc.getPage(i), vp1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: (cssW * dpr) / vp1.width });
        const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        await pg.render({ canvas: cv, viewport: vp }).promise;
        if (!vivo) return;
        caixas[i - 1].prepend(cv); caixas[i - 1].dataset.ok = '1';
      }
    })().catch((e) => console.error(e));
    return () => { vivo = false; doc?.destroy(); removeEventListener('keydown', esc); document.documentElement.classList.remove('sheet-open'); };
  }, [ver]);
  return (
    <AnimatePresence>
      {ver && (
        <m.div className="viewer" id="viewer" key="viewer" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={spring}>
          <div className="vbar"><button type="button" id="v-close" className="sh-btn" onClick={fechar}>Fechar</button><b id="v-title">{ver.nome}</b><span id="v-count" className="dim">{n ? paginas(n) : ''}</span></div>
          <div className="vpages" id="v-pages" ref={lista} />
          <div className="vacts" id="v-acts"><BotoesSalvar nome={ver.nome} bytes={ver.bytes} /></div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
