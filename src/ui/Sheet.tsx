import { animate, AnimatePresence, m, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { closeSheet, useUI } from '../store';
import { spring, springSheet } from './motion';

/** Janela que sobe de baixo, no padrão iOS (a mesma do Fluxo). */
export function SheetHost() {
  const sheet = useUI((s) => s.sheet);
  return (
    <AnimatePresence presenceAffectsLayout={false}>
      {sheet && <SheetFrame key={sheet.key}>{sheet.node}</SheetFrame>}
    </AnimatePresence>
  );
}

const CLOSE_DIST = 110, CLOSE_VEL = 700, FLICK_MIN = 48, START_DIST = 10;

/** Fecha arrastando pra baixo de qualquer ponto (quando o conteúdo está no topo), pela alça ou tocando fora. */
function SheetFrame({ children }: { children: ReactNode }) {
  const offset = useMotionValue(0);
  const veil = useTransform(offset, [0, 500], [1, 0.15]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const grabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('sheet-open');
    return () => document.documentElement.classList.remove('sheet-open');
  }, []);

  useEffect(() => {
    const body = bodyRef.current!, grab = grabRef.current!;
    let x0 = 0, y0 = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, active = false;
    const start = (y: number, x = 0) => { x0 = x; y0 = lastY = y; lastT = performance.now(); vel = 0; dragging = false; active = true; };
    const move = (y: number, canDrag: boolean, ev: Event, x = x0) => {
      if (!active) return;
      if (!dragging) {
        if (canDrag && y - y0 > START_DIST && y - y0 > Math.abs(x - x0)) { dragging = true; y0 = lastY = y; lastT = performance.now(); vel = 0; }
        return;
      }
      if (ev.cancelable) ev.preventDefault();
      const now = performance.now();
      vel = ((y - lastY) / Math.max(1, now - lastT)) * 1000; lastY = y; lastT = now;
      const dy = y - y0;
      offset.set(dy > 0 ? dy : dy * 0.15);
    };
    const end = () => {
      active = false;
      if (!dragging) return;
      dragging = false;
      const desceu = offset.get();
      if (desceu > CLOSE_DIST || (vel > CLOSE_VEL && desceu > FLICK_MIN)) return closeSheet();
      animate(offset, 0, spring);
    };
    const ts = (e: TouchEvent) => start(e.touches[0].clientY, e.touches[0].clientX);
    const tm = (e: TouchEvent) => move(e.touches[0].clientY, body.scrollTop <= 0, e, e.touches[0].clientX);
    body.addEventListener('touchstart', ts, { passive: true });
    body.addEventListener('touchmove', tm, { passive: false });
    body.addEventListener('touchend', end); body.addEventListener('touchcancel', end);
    const pd = (e: PointerEvent) => { grab.setPointerCapture(e.pointerId); start(e.clientY, e.clientX); };
    const pm = (e: PointerEvent) => move(e.clientY, true, e, e.clientX);
    grab.addEventListener('pointerdown', pd); grab.addEventListener('pointermove', pm);
    grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeSheet(); };
    addEventListener('keydown', esc);
    return () => {
      body.removeEventListener('touchstart', ts); body.removeEventListener('touchmove', tm);
      body.removeEventListener('touchend', end); body.removeEventListener('touchcancel', end);
      grab.removeEventListener('pointerdown', pd); grab.removeEventListener('pointermove', pm);
      grab.removeEventListener('pointerup', end); grab.removeEventListener('pointercancel', end);
      removeEventListener('keydown', esc);
    };
  }, [offset]);

  return (
    <m.div className="sheet-layer" initial="hidden" animate="shown" exit="hidden">
      <m.div className="veil-wrap" variants={{ hidden: { opacity: 0, transition: { duration: 0.2 } }, shown: { opacity: 1 } }} transition={{ duration: 0.18 }}>
        <m.div className="veil" id="sheet-ov" style={{ opacity: veil }} onClick={closeSheet} />
      </m.div>
      <m.div className="sheet-pos" variants={{ hidden: { y: '100%', transition: { duration: 0.26, ease: [0.32, 0, 0.67, 0] } }, shown: { y: 0 } }} transition={springSheet}>
        <m.div className="sheet" id="sheet" role="dialog" aria-modal="true" style={{ y: offset }}>
          <div className="grab-zone" ref={grabRef}><div className="grab" /></div>
          <div className="sheet-body" ref={bodyRef}>{children}</div>
        </m.div>
      </m.div>
    </m.div>
  );
}
