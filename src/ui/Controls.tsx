import { m, type HTMLMotionProps } from 'motion/react';
import { useRef } from 'react';
import type React from 'react';
import { springSnappy } from './motion';

type BtnKind = 'primary' | 'ghost' | 'link' | 'danger';
export function Button({ kind = 'primary', className = '', ...p }: HTMLMotionProps<'button'> & { kind?: BtnKind }) {
  return (
    <m.button type="button" whileTap={p.disabled ? undefined : { scale: 0.975 }} transition={springSnappy}
      className={`btn ${kind} ${className}`} data-primary={kind === 'primary' ? '' : undefined} {...p} />
  );
}

/**
 * Controle segmentado com a "pílula" deslizando entre as opções (CSS, no compositor).
 * Dá pra arrastar o dedo pela barra: a pílula acompanha e, ao soltar, escolhe a opção mais perto (como no iOS).
 * `data` vira atributos do grupo (data-opt, data-set) — os testes e a prévia acham a opção por eles.
 */
export function Segmented<T extends string>({ options, value, onChange, data, label, id }: {
  options: { v: T; label: React.ReactNode; aria?: string }[]; value: T; onChange: (v: T) => void;
  data?: Record<string, string>; label?: string; id?: string;
}) {
  const i = Math.max(0, options.findIndex((o) => o.v === value));
  const attrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  const pill = useRef<HTMLSpanElement>(null);
  const st = useRef<{ x0: number; y0: number; ativo: boolean; alvo: number } | null>(null);
  const ignorar = useRef(0);
  const solta = (e: React.PointerEvent<HTMLDivElement>, cancelou: boolean) => {
    const s = st.current; st.current = null;
    if (!s?.ativo) return;
    ignorar.current = performance.now();
    e.currentTarget.classList.remove('arrastando');
    if (pill.current) pill.current.style.transform = '';
    if (!cancelou && options[s.alvo] && s.alvo !== i) onChange(options[s.alvo].v);
  };
  return (
    <div className="seg" id={id} role="group" aria-label={label} style={{ ['--n' as string]: options.length, ['--i' as string]: i }} {...attrs}
      onPointerDown={(e) => { if (e.button > 0) return; st.current = { x0: e.clientX, y0: e.clientY, ativo: false, alvo: i }; }}
      onPointerMove={(e) => {
        const s = st.current, p = pill.current; if (!s || !p) return;
        if (!s.ativo) {
          if (Math.abs(e.clientY - s.y0) > 10) { st.current = null; return; } // é rolagem da tela
          if (Math.abs(e.clientX - s.x0) < 8) return;
          s.ativo = true; e.currentTarget.classList.add('arrastando');
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ok */ }
        }
        const r = e.currentTarget.getBoundingClientRect(), w = (r.width - 6) / options.length, x = e.clientX - r.left - 3;
        const pos = Math.max(0, Math.min(r.width - 6 - w, x - w / 2));
        p.style.transform = `translateX(${pos}px)`;
        s.alvo = Math.max(0, Math.min(options.length - 1, Math.floor(x / w)));
      }}
      onPointerUp={(e) => solta(e, false)} onPointerCancel={(e) => solta(e, true)}
      onClickCapture={(e) => { if (performance.now() - ignorar.current < 350) { e.stopPropagation(); e.preventDefault(); } }}>
      <span className="seg-pill" aria-hidden ref={pill} />
      {options.map((o) => (
        <button type="button" key={o.v} data-v={o.v} aria-pressed={value === o.v} aria-label={o.aria} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          <span className="seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Chave liga/desliga (input nativo por baixo: leitor de tela e teclado funcionam). */
export function Switch({ id, checked, onChange, label }: { id?: string; checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className={`fs-sw${checked ? ' on' : ''}`}>
      <input type="checkbox" role="switch" id={id} checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

/** Linha de lista com chave (título, explicação e a chave à direita). */
export function LinhaSwitch({ id, t, s, checked, onChange, ico }: { id?: string; t: string; s?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; ico?: React.ReactNode }) {
  return (
    <div className="item aj-sw">
      {ico}
      <div className="m"><div className="t">{t}</div>{s && <div className="s">{s}</div>}</div>
      <Switch id={id} checked={checked} onChange={onChange} label={t} />
    </div>
  );
}

/** Opção com rótulo em cima e o segmentado embaixo (dentro de uma lista). */
export function LinhaOpcao({ rotulo, children, dica }: { rotulo?: string; children: React.ReactNode; dica?: React.ReactNode }) {
  return (
    <div className="item opt">
      {rotulo && <div className="opt-l">{rotulo}</div>}
      {children}
      {dica && <div className="opt-d">{dica}</div>}
    </div>
  );
}
