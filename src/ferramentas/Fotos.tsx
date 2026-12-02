/**
 * Fotos para PDF: o papel é achado e endireitado sozinho; dá pra ajustar o recorte (com lupa e prévia),
 * mudar a ordem segurando e arrastando, e escolher a aparência (Original, Escaneado, P&B) vendo o efeito.
 * As páginas finais são preparadas em segundo plano assim que a foto entra ou muda.
 */
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { desenharGirado, detectar, endireitar, paginaFinal, prepararFoto } from '../lib/fotos';
import { pdfLib } from '../lib/motores';
import { cleanName, paginas, plural } from '../lib/nucleo';
import { FULL, isFull, order, rotCW, type Filtro, type Quad } from '../lib/scan';
import { Button, Segmented } from '../ui/Controls';
import { Ico } from '../ui/Ico';
import { spring } from '../ui/motion';
import { Progresso, ResultadoCartao, Secao, StatusLinha, TelaFerramenta, useFerramenta, usePedido } from '../ui/Tela';
import { CampoNome } from './Paginas';

interface Foto {
  k: number; file: File; prev: HTMLCanvasElement | null; rot: number; quad: Quad; auto: boolean; edited: boolean;
  thumb: HTMLCanvasElement | null; job: { chave: string; p: Promise<{ jpg: Uint8Array; w: number; h: number }>; pronto: boolean } | null;
}
const DESC_FILTRO: Record<Filtro, string> = { original: 'Mantém as cores da foto como estão.', cor: 'Clareia o fundo do papel e reforça o texto, como num scanner.', pb: 'Tons de cinza com bastante contraste. Ótimo para texto.' };
const FILTROS: { v: Filtro; label: string; aria?: string }[] = [{ v: 'original', label: 'Original' }, { v: 'cor', label: 'Escaneado' }, { v: 'pb', label: 'P&B', aria: 'Preto e branco' }];
const A4: [number, number] = [595.28, 841.89];
const rotulo = (it: Foto) => (isFull(it.quad) ? (it.auto || it.edited ? 'Foto inteira' : 'Sem papel') : it.edited ? 'Ajustado' : 'Automático');
let seqF = 0;

/** Põe um canvas dentro de um elemento (o mesmo canvas, sem copiar). */
function Canvas({ c, className }: { c: HTMLCanvasElement | null; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { const el = ref.current; if (!el) return; el.replaceChildren(); if (c) el.appendChild(c); }, [c]);
  return <span className={className} ref={ref} />;
}

export function Fotos({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('images');
  const lista = useRef<Foto[]>([]);
  const [, redesenhar] = useReducer((x: number) => x + 1, 0);
  const [filtro, setFiltroS] = useState<Filtro>('cor');
  const filtroRef = useRef(filtro); filtroRef.current = filtro;
  const [tam, setTam] = useState<'a4' | 'foto'>('a4');
  const [margem, setMargem] = useState<'0' | '20' | '48'>('0');
  const [nome, setNome] = useState('documento');
  const [editando, setEditando] = useState<number | null>(null);

  const chave = (it: Foto) => it.rot + '|' + it.quad.map((p) => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';') + '|' + filtroRef.current;
  const preparar = useCallback((it: Foto) => {
    if (!it.prev) return null;
    const k = chave(it);
    if (it.job && it.job.chave === k) return it.job.p;
    const job = { chave: k, p: paginaFinal(it.file, it.rot, it.quad, filtroRef.current), pronto: false };
    it.job = job;
    job.p.then(() => { job.pronto = true; redesenhar(); }, () => {});
    redesenhar();
    return job.p;
  }, []);
  const miniatura = (it: Foto) => { it.thumb = it.prev ? endireitar(it.prev, it.quad, 300, filtroRef.current) : null; };

  const abrir = async (files: File[]) => {
    f.setRes(null);
    const novos: Foto[] = files.map((file) => ({ k: ++seqF, file, prev: null, rot: 0, quad: FULL(), auto: false, edited: false, thumb: null, job: null }));
    lista.current.push(...novos); redesenhar();
    f.setStatus(plural(files.length, 'foto', 'fotos') + ': procurando o papel…');
    let ruins = 0, achou = 0, ok = 0;
    for (const it of novos) {
      try {
        const r = await prepararFoto(it.file);
        it.prev = r.prev;
        if (r.quad) { it.quad = r.quad; it.auto = true; achou++; }
        miniatura(it); ok++; redesenhar();
      } catch (e) { console.error(e); ruins++; lista.current.splice(lista.current.indexOf(it), 1); redesenhar(); }
    }
    const msg: string[] = [];
    if (ok) msg.push(achou === ok ? (ok === 1 ? 'Papel detectado.' : `Papel detectado nas ${ok} fotos.`) : achou ? `Papel detectado em ${achou} de ${ok} fotos. Use Recortar nas outras.` : 'Não encontrei as bordas do papel. Marque os cantos da folha.');
    if (ruins) msg.push(plural(ruins, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos') + '.');
    f.setStatus(msg.join(' '), ruins ? 'bad' : undefined);
    novos.forEach((it) => { if (it.prev) preparar(it); }); // miniaturas primeiro; as páginas finais vêm depois, em segundo plano
    const unica = novos.find((x) => x.prev);
    if (ok === 1 && !achou && unica) setEditando(lista.current.indexOf(unica)); // não achou o papel: já abre para marcar os cantos
  };
  usePedido(f, abrir);

  const setFiltro = (v: Filtro) => {
    setFiltroS(v); filtroRef.current = v;
    lista.current.forEach((it) => { if (it.prev) { miniatura(it); preparar(it); } });
    f.setRes(null); redesenhar();
  };
  const remover = (i: number) => { lista.current.splice(i, 1); f.setRes(null); redesenhar(); };
  const mover = (de: number, para: number) => { const [x] = lista.current.splice(de, 1); lista.current.splice(para, 0, x); f.setRes(null); redesenhar(); };

  const itens = lista.current, n = itens.length, primeira = itens.find((x) => x.prev) ?? null;
  const prontas = itens.filter((it) => it.job?.pronto && it.job.chave === chave(it)).length;
  const info = !n ? '' : prontas < n ? `Preparando ${Math.min(n, prontas + 1)} de ${n}…` : plural(n, 'página pronta', 'páginas prontas');

  const criar = () => f.rodar(async () => {
    f.setRes(null);
    try {
      const { PDFDocument } = await pdfLib();
      const out = await PDFDocument.create(), mg = +margem;
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i];
        if (!(it.job?.pronto && it.job.chave === chave(it))) { f.setStatus(`Preparando a página ${i + 1} de ${itens.length}…`); f.setProg(i / itens.length); }
        const { jpg, w: W, h: H } = (await preparar(it))!;
        const img = await out.embedJpg(jpg);
        let pw: number, ph: number;
        if (tam === 'a4') [pw, ph] = W > H ? [A4[1], A4[0]] : A4;
        else { const k = 842 / Math.max(W, H); pw = W * k + 2 * mg; ph = H * k + 2 * mg; }
        const aw = pw - 2 * mg, ah = ph - 2 * mg, s = Math.min(aw / W, ah / H), dw = W * s, dh = H * s;
        out.addPage([pw, ph]).drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      }
      const bytes = await out.save();
      f.setStatus('');
      f.setRes({ nome: cleanName(nome, 'documento') + '.pdf', bytes, meta: paginas(itens.length) });
    } finally { f.setProg(null); }
  });

  return (
    <TelaFerramenta id="images" ativa={ativa} barra={<><span className="ainfo" id="a-images">{info}</span><Button id="go-images" disabled={!n || !itens.every((x) => x.prev) || f.ocupado} onClick={criar}><Ico n="images" />Criar PDF</Button></>}>
      {!n && <p className="intro dica">Fotografe o documento sobre uma mesa ou fundo escuro. O papel é recortado e endireitado sozinho.</p>}
      <Grade itens={itens} onAbrir={(i) => setEditando(i)} onRemover={remover} onMover={mover} onFotos={(fs) => f.rodar(() => abrir(fs))} />
      {n > 0 && <p className="dica" id="h-images">Toque numa página para ajustar o recorte. Segure e arraste para mudar a ordem.</p>}
      <Secao t="Aparência" dica={<span id="ifilter-d">{DESC_FILTRO[filtro]}</span>}>
        <div className="swatches" data-opt="ifilter" role="group" aria-label="Aparência">
          {FILTROS.map((o) => (
            <m.button type="button" whileTap={{ scale: 0.96 }} key={o.v} className="swt" data-v={o.v} aria-pressed={filtro === o.v} aria-label={o.aria} onClick={() => setFiltro(o.v)}>
              <Amostra foto={primeira} filtro={o.v} />{o.label}
            </m.button>
          ))}
        </div>
      </Secao>
      <Secao t="Página">
        <PreviaPagina foto={primeira} tam={tam} margem={+margem} />
        <div className="opts">
          <div className="lab">Tamanho</div>
          <Segmented label="Tamanho" data={{ opt: 'isize' }} value={tam} onChange={setTam} options={[{ v: 'a4', label: 'A4' }, { v: 'foto', label: 'Igual ao recorte' }]} />
          <div className="lab">Margem</div>
          <Segmented label="Margem" data={{ opt: 'imargin' }} value={margem} onChange={setMargem} options={[{ v: '0', label: 'Sem' }, { v: '20', label: 'Pequena' }, { v: '48', label: 'Normal' }]} />
          <div className="lab">Nome</div>
          <CampoNome id="name-images" valor={nome} onChange={setNome} />
        </div>
      </Secao>
      <StatusLinha f={f} />
      <Progresso f={f} />
      <ResultadoCartao f={f} />
      <AnimatePresence>
        {editando != null && itens[editando]?.prev && (
          <Recorte key="crop" foto={itens[editando]} filtro={filtro} onFiltro={setFiltro} onFechar={() => setEditando(null)}
            onOk={(r) => { const it = itens[editando]; Object.assign(it, r, { edited: true }); miniatura(it); setEditando(null); f.setRes(null); redesenhar(); preparar(it); }} />
        )}
      </AnimatePresence>
    </TelaFerramenta>
  );
}

/** Amostra da aparência com a 1ª foto (ou um quadro vazio antes de ter foto). */
function Amostra({ foto, filtro }: { foto: Foto | null; filtro: Filtro }) {
  const [c, setC] = useState<HTMLCanvasElement | null>(null);
  const prev = foto?.prev, quad = foto?.quad;
  useEffect(() => { setC(prev && quad ? endireitar(prev, quad, 220, filtro) : null); }, [prev, quad, filtro]);
  return c ? <Canvas c={c} className="sw-c" /> : <span className="sph" />;
}

/** Prévia da página: tamanho e margem escolhidos, com a 1ª foto. */
function PreviaPagina({ foto, tam, margem }: { foto: Foto | null; tam: 'a4' | 'foto'; margem: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const src = foto?.thumb ?? null;
  useEffect(() => {
    const c = ref.current; if (!c || !src) return;
    const iw = src.width, ih = src.height;
    let pw: number, ph: number;
    if (tam === 'a4') [pw, ph] = iw > ih ? [841.89, 595.28] : [595.28, 841.89];
    else { const k = 842 / Math.max(iw, ih); pw = iw * k + 2 * margem; ph = ih * k + 2 * margem; }
    const dpr = Math.min(3, devicePixelRatio || 1), alt = 200, larg = Math.round((alt * pw) / ph), s = alt / ph;
    c.width = larg * dpr; c.height = alt * dpr; c.style.width = larg + 'px'; c.style.height = alt + 'px';
    const ctx = c.getContext('2d')!; ctx.scale(dpr, dpr); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, larg, alt);
    const aw = (pw - 2 * margem) * s, ah = (ph - 2 * margem) * s, k = Math.min(aw / iw, ah / ih), dw = iw * k, dh = ih * k;
    ctx.drawImage(src, (larg - dw) / 2, (alt - dh) / 2, dw, dh);
    if (margem) { ctx.strokeStyle = 'rgba(91,124,255,.6)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeRect(margem * s + 0.5, margem * s + 0.5, larg - 2 * margem * s - 1, alt - 2 * margem * s - 1); }
  }, [src, tam, margem]);
  if (!src) return null;
  return (
    <div className="prevbox" id="i-prev">
      <canvas ref={ref} aria-label="Prévia da página" />
      <small id="i-prev-t">{(tam === 'a4' ? 'A4' : 'Igual ao recorte') + ', ' + (margem === 0 ? 'sem margem' : margem === 20 ? 'margem pequena' : 'margem normal')} · página 1</small>
    </div>
  );
}

/** Grade das páginas: tocar abre o recorte; segurar e arrastar muda a ordem. */
function Grade({ itens, onAbrir, onRemover, onMover, onFotos }: { itens: Foto[]; onAbrir: (i: number) => void; onRemover: (i: number) => void; onMover: (de: number, para: number) => void; onFotos: (f: File[]) => void }) {
  const grade = useRef<HTMLDivElement>(null);
  const pd = useRef<{ i: number; el: HTMLElement; x: number; y: number; id: number; on: boolean; t: number; alvo: number | null } | null>(null);
  const semClique = useRef(0);
  useEffect(() => { // no iPhone, impede a página de rolar enquanto arrasta
    const g = grade.current!;
    const tm = (e: TouchEvent) => { if (pd.current?.on) e.preventDefault(); };
    g.addEventListener('touchmove', tm, { passive: false });
    return () => g.removeEventListener('touchmove', tm);
  }, []);
  const down = (e: React.PointerEvent, i: number) => {
    if ((e.target as HTMLElement).closest('.pgx,.pgcr') || e.button > 0) return;
    const el = e.currentTarget as HTMLElement;
    const s = { i, el, x: e.clientX, y: e.clientY, id: e.pointerId, on: false, alvo: null as number | null, t: 0 };
    s.t = window.setTimeout(() => { if (pd.current !== s) return; s.on = true; el.classList.add('lift'); try { el.setPointerCapture(s.id); } catch { /* ok */ } navigator.vibrate?.(8); }, 320);
    pd.current = s;
  };
  const move = (e: React.PointerEvent) => {
    const s = pd.current; if (!s) return;
    if (!s.on) { if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) { clearTimeout(s.t); pd.current = null; } return; }
    e.preventDefault();
    s.el.style.transform = `translate(${e.clientX - s.x}px,${e.clientY - s.y}px) scale(1.06)`;
    s.alvo = null;
    grade.current!.querySelectorAll<HTMLElement>('.pgc').forEach((x) => {
      x.classList.remove('alvo'); if (x === s.el) return;
      const r = x.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { x.classList.add('alvo'); s.alvo = +x.dataset.i!; }
    });
  };
  const up = () => {
    const s = pd.current; if (!s) return;
    clearTimeout(s.t); pd.current = null;
    if (!s.on) return;
    semClique.current = performance.now() + 250;
    s.el.classList.remove('lift'); s.el.style.transform = '';
    grade.current!.querySelectorAll('.alvo').forEach((x) => x.classList.remove('alvo'));
    if (s.alvo != null && s.alvo !== s.i) onMover(s.i, s.alvo);
  };
  const clique = (fn: () => void) => () => { if (performance.now() < semClique.current) return; fn(); };
  return (
    <div className={`pages${itens.length ? '' : ' vazio'}`} id="l-images" ref={grade}>
      {itens.map((it, i) => (
        <div key={it.k} className="pgc" data-i={i} onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <button type="button" className="pgimg" data-a="crop" aria-label={`Abrir a página ${i + 1}`} disabled={!it.prev} onClick={clique(() => onAbrir(i))}>
            {it.thumb ? <Canvas c={it.thumb} className="pg-c" /> : <span className="ld"><span className="spin" /></span>}
          </button>
          <button type="button" className="pgcr" data-a="crop" aria-label="Recortar" disabled={!it.prev} onClick={clique(() => onAbrir(i))}><Ico n="recortar" size={15} /></button>
          <button type="button" className="pgx" data-a="rm" aria-label={`Remover a página ${i + 1}`} disabled={!it.prev} onClick={clique(() => onRemover(i))}><Ico n="fechar" size={14} /></button>
          <span className="pgn"><b>{i + 1}</b> · <span className="badge">{it.prev ? rotulo(it) : 'Lendo…'}</span></span>
        </div>
      ))}
      <label className="pick addt" data-for="images">
        <span className="ab"><span className="pick-ic"><Ico n="addFoto" size={24} /></span><b>{itens.length ? 'Adicionar' : 'Adicionar fotos'}</b><span>Do álbum ou da câmera</span></span>
        <input type="file" accept="image/*" multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFotos(fs); }} />
      </label>
    </div>
  );
}

/* ================= editor de recorte ================= */
function Recorte({ foto, filtro, onFiltro, onFechar, onOk }: {
  foto: Foto; filtro: Filtro; onFiltro: (f: Filtro) => void; onFechar: () => void; onOk: (r: { quad: Quad; prev: HTMLCanvasElement; rot: number }) => void;
}) {
  const [modo, setModo] = useState<'edit' | 'prev'>('edit');
  const [msg, setMsg] = useState(foto.auto || foto.edited ? 'Arraste os cantos para ajustar.' : 'Não achei o papel sozinho. Arraste os cantos até as bordas da folha.');
  const ed = useRef({ prev: foto.prev!, rot: foto.rot, quad: foto.quad.map((p) => p.slice() as [number, number]) as Quad, active: -1, off: [0, 0] as [number, number], sc: 1 });
  const stage = useRef<HTMLDivElement>(null), img = useRef<HTMLCanvasElement>(null), svg = useRef<SVGSVGElement>(null), out = useRef<HTMLCanvasElement>(null), lupa = useRef<HTMLCanvasElement>(null);
  const poly = useRef<SVGPolygonElement>(null), sombra = useRef<SVGPathElement>(null), alcas = useRef<SVGGElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('sheet-open');
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    addEventListener('keydown', esc);
    return () => { document.documentElement.classList.remove('sheet-open'); removeEventListener('keydown', esc); };
  }, [onFechar]);

  const desenhar = useCallback(() => {
    const e = ed.current, pw = e.prev.width, ph = e.prev.height, P = e.quad.map(([x, y]) => [x * pw, y * ph]);
    poly.current?.setAttribute('points', P.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '));
    sombra.current?.setAttribute('d', `M0 0H${pw}V${ph}H0Z M` + P.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + 'Z');
    const r1 = 12 / e.sc, r2 = 30 / e.sc, g = alcas.current; if (!g) return;
    g.innerHTML = P.map((p, i) => `<g class="hd${i === e.active ? ' on' : ''}"><circle class="hit" cx="${p[0]}" cy="${p[1]}" r="${r2}"/><circle class="ring" cx="${p[0]}" cy="${p[1]}" r="${r1}"/></g>`).join('');
  }, []);
  const posicionar = useCallback(() => {
    const e = ed.current, st = stage.current, c = img.current, s = svg.current; if (!st || !c || !s) return;
    const r = st.getBoundingClientRect(), pw = e.prev.width, ph = e.prev.height;
    const sc = Math.min(r.width / pw, r.height / ph), w = pw * sc, h = ph * sc, x = (r.width - w) / 2, y = (r.height - h) / 2;
    e.sc = sc;
    c.width = pw; c.height = ph; c.getContext('2d')!.drawImage(e.prev, 0, 0);
    for (const el of [c, s] as (HTMLElement | SVGElement)[]) Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    s.setAttribute('viewBox', `0 0 ${pw} ${ph}`); s.setAttribute('preserveAspectRatio', 'none');
    desenhar();
  }, [desenhar]);
  const previa = useCallback(() => {
    const e = ed.current, st = stage.current, c = out.current; if (!st || !c) return;
    const r = st.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const o = endireitar(e.prev, order(e.quad), Math.min(1600, Math.max(r.width, r.height) * dpr), filtro);
    const sc = Math.min(r.width / o.width, r.height / o.height), w = o.width * sc, h = o.height * sc;
    c.width = o.width; c.height = o.height; c.getContext('2d')!.drawImage(o, 0, 0); o.width = o.height = 0;
    Object.assign(c.style, { left: (r.width - w) / 2 + 'px', top: (r.height - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
  }, [filtro]);
  useEffect(() => { requestAnimationFrame(posicionar); const rs = () => { posicionar(); if (modo === 'prev') previa(); }; addEventListener('resize', rs); return () => removeEventListener('resize', rs); }, [posicionar, previa, modo]);
  useEffect(() => { if (modo === 'prev') previa(); }, [modo, previa]);

  const paraImg = (e: React.PointerEvent): [number, number] => { const r = svg.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const desenharLupa = () => {
    const e = ed.current, i = e.active, l = lupa.current!;
    if (i < 0) { l.hidden = true; return; }
    const pw = e.prev.width, ph = e.prev.height, [nx, ny] = e.quad[i], x = nx * pw, y = ny * ph, span = 40 / e.sc, k = 240 / span, ctx = l.getContext('2d')!;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 240);
    ctx.drawImage(e.prev, x - span / 2, y - span / 2, span, span, 0, 0, 240, 240);
    ctx.strokeStyle = '#5b7cff'; ctx.lineWidth = 3; ctx.beginPath();
    e.quad.forEach(([qx, qy], j) => { const X = (qx * pw - x) * k + 120, Y = (qy * ph - y) * k + 120; if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(120, 104); ctx.lineTo(120, 136); ctx.moveTo(104, 120); ctx.lineTo(136, 120); ctx.stroke();
    Object.assign(l.style, { left: (nx > 0.5 ? 0 : stage.current!.clientWidth - 120) + 'px', top: '0px' });
    l.hidden = false;
  };
  const down = (e: React.PointerEvent) => {
    if (modo !== 'edit') return;
    const s = ed.current, [nx, ny] = paraImg(e), pw = s.prev.width, ph = s.prev.height;
    let best = -1, bd = Infinity;
    s.quad.forEach(([x, y], i) => { const d = Math.hypot((x - nx) * pw * s.sc, (y - ny) * ph * s.sc); if (d < bd) { bd = d; best = i; } });
    if (bd > 48) return;
    e.preventDefault(); s.active = best; s.off = [s.quad[best][0] - nx, s.quad[best][1] - ny];
    stage.current!.setPointerCapture(e.pointerId); desenhar(); desenharLupa();
  };
  const move = (e: React.PointerEvent) => {
    const s = ed.current; if (s.active < 0) return;
    e.preventDefault();
    const [nx, ny] = paraImg(e);
    s.quad[s.active] = [Math.min(1, Math.max(0, nx + s.off[0])), Math.min(1, Math.max(0, ny + s.off[1]))];
    desenhar(); desenharLupa();
  };
  const up = () => { ed.current.active = -1; desenhar(); if (lupa.current) lupa.current.hidden = true; };
  const girar = () => { const e = ed.current; e.prev = desenharGirado(e.prev, 90, 4000); e.rot = (e.rot + 90) % 360; e.quad = rotCW(e.quad); posicionar(); if (modo === 'prev') previa(); };
  const automatico = () => { const q = detectar(ed.current.prev); if (q) { ed.current.quad = q; setMsg('Papel detectado.'); } else setMsg('Não encontrei as bordas. Arraste os cantos manualmente.'); desenhar(); };
  const inteira = () => { ed.current.quad = FULL(); setMsg('Usando a foto inteira.'); desenhar(); };
  const prev = modo === 'prev';
  return (
    <m.div className="crop" id="crop" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={spring}>
      <div className="cbar"><button type="button" className="sh-btn" id="c-cancel" onClick={onFechar}>Cancelar</button><b>Ajustar recorte</b>
        <button type="button" id="c-ok" className="sh-btn forte" onClick={() => onOk({ quad: order(ed.current.quad), prev: ed.current.prev, rot: ed.current.rot })}>OK</button></div>
      <div className="cmode"><Segmented label="Modo" id="c-mode" value={modo} onChange={setModo} options={[{ v: 'edit', label: 'Ajustar' }, { v: 'prev', label: 'Prévia' }]} /></div>
      <div className="cstage" id="c-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas id="c-out" ref={out} hidden={!prev} />
        <canvas id="c-img" ref={img} hidden={prev} />
        <svg id="c-svg" ref={svg} style={prev ? { display: 'none' } : undefined}><path id="c-shade" ref={sombra} fillRule="evenodd" /><polygon id="c-poly" ref={poly} /><g id="c-h" ref={alcas} /></svg>
        <canvas className="loupe" id="c-loupe" ref={lupa} width={240} height={240} hidden />
      </div>
      {!prev && <p className="cmsg" id="c-msg">{msg}</p>}
      {prev && <div className="cfilter" id="c-filter"><Segmented label="Aparência" value={filtro} onChange={onFiltro} options={FILTROS} /></div>}
      <div className="ctools">
        <button type="button" id="c-rot" onClick={girar}><Ico n="girar" size={22} />Girar</button>
        <button type="button" id="c-auto" disabled={prev} onClick={automatico}><Ico n="auto" size={22} />Automático</button>
        <button type="button" id="c-full" disabled={prev} onClick={inteira}><Ico n="inteira" size={22} />Foto inteira</button>
      </div>
    </m.div>
  );
}
