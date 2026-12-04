/**
 * Fotos para PDF — no jeito dos scanners de celular (Adobe Scan, Microsoft Lens, Notas do iPhone):
 * antes de ter foto, um exemplo mostra o que acontece; tira-se a foto direto pela câmera (ou do álbum);
 * o papel é achado sozinho e cada foto nova abre para conferir o recorte (cantos e lados arrastáveis, lupa,
 * prévia); o resultado sai como de impressora (Escaneado, Cinza ou P&B). As páginas finais são preparadas
 * em segundo plano assim que a foto entra ou muda.
 */
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { acharPapel, desenharGirado, endireitar, paginaFinal, prepararFoto } from '../lib/fotos';
import { pdfLib } from '../lib/motores';
import urlExemplo from '../assets/exemplo.jpg';
import { cleanName, paginas, plural } from '../lib/nucleo';
import { FULL, isFull, order, rotCW, type Filtro, type Pt, type Quad } from '../lib/scan';
import { proporcaoDaFolha, type Grade } from '../lib/uvdoc';
import { Button, Segmented } from '../ui/Controls';
import { Ico } from '../ui/Ico';
import { spring } from '../ui/motion';
import { Progresso, ResultadoCartao, Secao, StatusLinha, TelaFerramenta, useFerramenta, usePedido } from '../ui/Tela';
import { CampoNome } from './Paginas';

interface Foto {
  k: number; file: File; prev: HTMLCanvasElement | null; rot: number; quad: Quad; giro: number; grade: Grade | null; prop: number | null; auto: boolean; edited: boolean;
  thumb: HTMLCanvasElement | null; job: { chave: string; p: Promise<{ jpg: Uint8Array; w: number; h: number }>; pronto: boolean } | null;
}
const DESC_FILTRO: Record<Filtro, string> = {
  original: 'Só recorta e endireita: as cores ficam como na foto.',
  cor: 'Como saído da impressora: papel branco, sem sombra, texto escuro e nítido. Carimbos e fotos continuam coloridos.',
  cinza: 'Como o Escaneado, em tons de cinza. Bom para documentos com fotos.',
  pb: 'Preto e branco puro, como fax ou cópia. O arquivo fica bem leve.',
};
const FILTROS: { v: Filtro; label: string; aria?: string }[] = [{ v: 'original', label: 'Original' }, { v: 'cor', label: 'Escaneado' }, { v: 'cinza', label: 'Cinza' }, { v: 'pb', label: 'P&B', aria: 'Preto e branco' }];
const A4: [number, number] = [595.28, 841.89];
type Amostrada = { prev: HTMLCanvasElement | null; quad: Quad; giro: number; prop?: number | null; thumb: HTMLCanvasElement | null };
/** O exemplo (folha fictícia numa mesa): o mesmo motor roda nele, então o que aparece é o que o app faz. */
let exemploP: Promise<Amostrada | null> | null = null;
function carregarExemplo() {
  if (!exemploP) exemploP = (async () => {
    const img = new Image(); img.src = urlExemplo; await img.decode();
    const prev = desenharGirado(img, 0, 1100), r = await acharPapel(prev), quad = r.quad ?? FULL();
    return { prev, quad, giro: r.giro, thumb: endireitar(prev, quad, 300, 'cor', r.giro) };
  })().catch(() => null);
  return exemploP;
}
function useExemplo() {
  const [ex, setEx] = useState<Amostrada | null>(null);
  useEffect(() => { let vivo = true; carregarExemplo().then((e) => vivo && setEx(e)); return () => { vivo = false; }; }, []);
  return ex;
}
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
  const [arquivos, setArquivosS] = useState<'um' | 'varios'>('um');
  const setArquivos = (v: 'um' | 'varios') => { setArquivosS(v); f.setRes(null); };
  const [nome, setNome] = useState('documento');
  // fotos para conferir o recorte, em ordem (cada foto nova entra aqui; tocar numa página também)
  const [fila, setFila] = useState<number[]>([]);
  const exemplo = useExemplo();

  const chave = (it: Foto) => it.rot + '|' + it.giro + '|' + (it.grade ? 'g' : '') + '|' + it.quad.map((p) => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';') + '|' + filtroRef.current;
  const preparar = useCallback((it: Foto) => {
    if (!it.prev) return null;
    const k = chave(it);
    if (it.job && it.job.chave === k) return it.job.p;
    const job = { chave: k, p: paginaFinal(it.file, it.rot, it.quad, filtroRef.current, it.giro, it.grade, it.prop), pronto: false };
    it.job = job;
    job.p.then(() => { job.pronto = true; redesenhar(); }, () => {});
    redesenhar();
    return job.p;
  }, []);
  const miniatura = (it: Foto) => { it.thumb = it.prev ? endireitar(it.prev, it.quad, 300, filtroRef.current, it.giro, it.prop) : null; };

  const abrir = async (files: File[]) => {
    f.setRes(null);
    const novos: Foto[] = files.map((file) => ({ k: ++seqF, file, prev: null, rot: 0, quad: FULL(), giro: 0, grade: null, prop: null, auto: false, edited: false, thumb: null, job: null }));
    lista.current.push(...novos); redesenhar();
    f.setStatus(plural(files.length, 'foto', 'fotos') + ': endireitando a folha…');
    let ruins = 0, achou = 0, ok = 0, semAplanar = '';
    for (const it of novos) {
      try {
        const r = await prepararFoto(it.file);
        it.prev = r.prev; it.grade = r.grade; it.prop = r.prop;
        if (!r.grade && r.motivo) semAplanar = r.motivo;
        if (r.quad) { it.quad = r.quad; it.giro = r.giro; it.auto = true; achou++; }
        miniatura(it); ok++; redesenhar();
      } catch (e) { console.error(e); ruins++; lista.current.splice(lista.current.indexOf(it), 1); redesenhar(); }
    }
    const msg: string[] = [];
    if (ok) msg.push(achou === ok ? (ok === 1 ? 'Papel detectado.' : `Papel detectado nas ${ok} fotos.`) : achou ? `Papel detectado em ${achou} de ${ok} fotos. Use Recortar nas outras.` : 'Não encontrei as bordas do papel. Marque os cantos da folha.');
    if (ruins) msg.push(plural(ruins, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos') + '.');
    // sem desentortar, o resultado fica pior: diz por quê (e onde testar), em vez de seguir calado
    if (semAplanar) msg.push(`Não deu para desentortar a folha (${semAplanar}). Veja Ajustes › Testar o scanner.`);
    f.setStatus(msg.join(' '), ruins ? 'bad' : undefined);
    novos.forEach((it) => { if (it.prev) preparar(it); }); // miniaturas primeiro; as páginas finais vêm depois, em segundo plano
    setFila(novos.filter((x) => x.prev).map((x) => x.k)); // como os scanners: cada foto nova abre para conferir o recorte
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
  const amostra = primeira ?? exemplo; // antes da 1ª foto, as prévias usam o exemplo
  const iEd = fila.length ? itens.findIndex((x) => x.k === fila[0]) : -1, editando = iEd >= 0 ? itens[iEd] : null;
  const prontas = itens.filter((it) => it.job?.pronto && it.job.chave === chave(it)).length;
  const info = !n ? '' : prontas < n ? `Preparando ${Math.min(n, prontas + 1)} de ${n}…` : plural(n, 'página pronta', 'páginas prontas');

  const criar = () => f.rodar(async () => {
    f.setRes(null);
    try {
      const { PDFDocument } = await pdfLib();
      const mg = +margem, base = cleanName(nome, 'documento');
      // uma página (foto já preparada) num documento: A4 ou do tamanho do recorte, a imagem inteira na página
      const porPagina = async (doc: Awaited<ReturnType<typeof PDFDocument.create>>, it: Foto, i: number) => {
        if (!(it.job?.pronto && it.job.chave === chave(it))) { f.setStatus(`Preparando a página ${i + 1} de ${itens.length}…`); f.setProg(i / itens.length); }
        const { jpg, w: W, h: H } = (await preparar(it))!;
        const img = await doc.embedJpg(jpg);
        let pw: number, ph: number;
        if (tam === 'a4') [pw, ph] = W > H ? [A4[1], A4[0]] : A4;
        else { const k = 842 / Math.max(W, H); pw = W * k + 2 * mg; ph = H * k + 2 * mg; }
        const aw = pw - 2 * mg, ah = ph - 2 * mg, s = Math.min(aw / W, ah / H), dw = W * s, dh = H * s;
        doc.addPage([pw, ph]).drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      };
      if (arquivos === 'varios' && itens.length > 1) {
        // um PDF por foto (lote): nome-1.pdf, nome-2.pdf…
        const varios: { nome: string; bytes: Uint8Array }[] = [];
        for (let i = 0; i < itens.length; i++) {
          const doc = await PDFDocument.create();
          await porPagina(doc, itens[i], i);
          varios.push({ nome: `${base}-${i + 1}.pdf`, bytes: await doc.save() });
        }
        f.setStatus('');
        f.setRes({ nome: `${base}-1.pdf`, bytes: varios[0].bytes, meta: plural(varios.length, 'arquivo', 'arquivos'), varios });
        return;
      }
      const out = await PDFDocument.create();
      for (let i = 0; i < itens.length; i++) await porPagina(out, itens[i], i);
      const bytes = await out.save();
      f.setStatus('');
      f.setRes({ nome: base + '.pdf', bytes, meta: paginas(itens.length) });
    } finally { f.setProg(null); }
  });

  return (
    <TelaFerramenta id="images" ativa={ativa} barra={<><span className="ainfo" id="a-images">{info}</span><Button id="go-images" disabled={!n || !itens.every((x) => x.prev) || f.ocupado} onClick={criar}><Ico n="images" />{arquivos === 'varios' && n > 1 ? `Criar ${n} PDFs` : 'Criar PDF'}</Button></>}>
      {!n && <ComoFunciona ex={exemplo} filtro={filtro} onFotos={(fs) => f.rodar(() => abrir(fs))} />}
      {n > 0 && <>
        <Grade itens={itens} onAbrir={(i) => setFila([itens[i].k])} onRemover={remover} onMover={mover} onFotos={(fs) => f.rodar(() => abrir(fs))} />
        <p className="dica" id="h-images">Toque numa página para conferir o recorte. Segure e arraste para mudar a ordem.</p>
      </>}
      <Secao t="Aparência" dica={<span id="ifilter-d">{DESC_FILTRO[filtro]}</span>}>
        <div className="swatches" data-opt="ifilter" role="group" aria-label="Aparência">
          {FILTROS.map((o) => (
            <m.button type="button" whileTap={{ scale: 0.96 }} key={o.v} className="swt" data-v={o.v} aria-pressed={filtro === o.v} aria-label={o.aria} onClick={() => setFiltro(o.v)}>
              <Amostra foto={amostra} filtro={o.v} />{o.label}
            </m.button>
          ))}
        </div>
      </Secao>
      <Secao t="Página">
        <PreviaPagina foto={amostra} tam={tam} margem={+margem} exemplo={!primeira} />
        <div className="opts">
          <div className="lab">Tamanho</div>
          <Segmented label="Tamanho" data={{ opt: 'isize' }} value={tam} onChange={setTam} options={[{ v: 'a4', label: 'A4' }, { v: 'foto', label: 'Igual ao recorte' }]} />
          <div className="lab">Margem</div>
          <Segmented label="Margem" data={{ opt: 'imargin' }} value={margem} onChange={setMargem} options={[{ v: '0', label: 'Sem' }, { v: '20', label: 'Pequena' }, { v: '48', label: 'Normal' }]} />
          <div className="lab">Arquivo</div>
          <Segmented label="Arquivo" data={{ opt: 'ifiles' }} value={arquivos} onChange={setArquivos} options={[{ v: 'um', label: 'Um PDF com tudo' }, { v: 'varios', label: 'Um PDF por foto' }]} />
          <div className="lab">Nome</div>
          <CampoNome id="name-images" valor={nome} onChange={setNome} />
        </div>
      </Secao>
      <StatusLinha f={f} />
      <Progresso f={f} />
      <ResultadoCartao f={f} />
      <AnimatePresence>
        {editando?.prev && (
          <Recorte key="crop" foto={editando} filtro={filtro} onFiltro={setFiltro} onFechar={() => setFila([])}
            passo={{ i: 0, resta: fila.length - 1 }}
            onOk={(r) => {
              const it = editando, mexeu = r.rot !== it.rot || r.giro !== it.giro || r.quad.some((p, j) => Math.abs(p[0] - it.quad[j][0]) + Math.abs(p[1] - it.quad[j][1]) > 1e-4);
              if (mexeu) { Object.assign(it, r, { edited: true, prop: it.grade ? proporcaoDaFolha(r.quad, r.rot, it.grade) : null }); miniatura(it); f.setRes(null); preparar(it); }
              setFila((x) => x.slice(1)); redesenhar();
            }} />
        )}
      </AnimatePresence>
    </TelaFerramenta>
  );
}

/**
 * Antes da 1ª foto: o exemplo de verdade (foto torta numa mesa → página escaneada) e os dois jeitos de começar.
 * A seta e o contorno mostram o que o app faz sozinho; a página ao lado já sai na aparência escolhida.
 */
function ComoFunciona({ ex, filtro, onFotos }: { ex: Amostrada | null; filtro: Filtro; onFotos: (f: File[]) => void }) {
  const foto = useRef<HTMLCanvasElement>(null);
  useEffect(() => { // a foto do exemplo com o contorno do papel que o app achou
    const c = foto.current; if (!c || !ex?.prev) return;
    const w = ex.prev.width, h = ex.prev.height;
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!; ctx.drawImage(ex.prev, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.rect(0, 0, w, h);
    ex.quad.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h))); ctx.closePath(); ctx.fill('evenodd');
    ctx.strokeStyle = '#5b7cff'; ctx.lineWidth = Math.max(3, w / 140); ctx.lineJoin = 'round';
    ctx.beginPath(); ex.quad.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h))); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff'; for (const [x, y] of ex.quad) { ctx.beginPath(); ctx.arc(x * w, y * h, w / 60, 0, 7); ctx.fill(); ctx.stroke(); }
  }, [ex]);
  const entrar = (e: React.ChangeEvent<HTMLInputElement>) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFotos(fs); };
  return (
    <div className="como intro">
      <div className="como-ex" aria-label="Exemplo do que acontece com a foto">
        <figure><canvas ref={foto} /><figcaption>Sua foto</figcaption></figure>
        <span className="como-seta"><Ico n="depois" size={20} /></span>
        <figure><Amostra foto={ex} filtro={filtro} /><figcaption>Vira isto</figcaption></figure>
      </div>
      <p className="como-t">O papel é achado e endireitado sozinho, e sai como de impressora. Você confere o recorte de cada foto.</p>
      <div className="como-b">
        <label className="btn primary" data-for="images-cam"><Ico n="camera" />Tirar foto<input type="file" accept="image/*" capture="environment" onChange={entrar} /></label>
        <label className="btn ghost pick-lbl" data-for="images"><Ico n="addFoto" />Escolher do álbum<input type="file" accept="image/*" multiple onChange={entrar} /></label>
      </div>
      <p className="dica">Dica: folha numa mesa, de preferência escura, e o celular de cima.</p>
    </div>
  );
}

/** Amostra da aparência com a 1ª foto (ou um quadro vazio antes de ter foto). */
function Amostra({ foto, filtro }: { foto: Amostrada | null; filtro: Filtro }) {
  const [c, setC] = useState<HTMLCanvasElement | null>(null);
  const prev = foto?.prev, quad = foto?.quad, giro = foto?.giro ?? 0, prop = foto?.prop ?? null;
  useEffect(() => { setC(prev && quad ? endireitar(prev, quad, 220, filtro, giro, prop) : null); }, [prev, quad, filtro, giro, prop]);
  return c ? <Canvas c={c} className="sw-c" /> : <span className="sph" />;
}

/** Prévia da página: tamanho e margem escolhidos, com a 1ª foto. */
function PreviaPagina({ foto, tam, margem, exemplo }: { foto: Amostrada | null; tam: 'a4' | 'foto'; margem: number; exemplo?: boolean }) {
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
      <small id="i-prev-t">{(tam === 'a4' ? 'A4' : 'Igual ao recorte') + ', ' + (margem === 0 ? 'sem margem' : margem === 20 ? 'margem pequena' : 'margem normal')} · {exemplo ? 'exemplo' : 'página 1'}</small>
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
    <div className="pages" id="l-images" ref={grade}>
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
      <label className="pick addt cam" data-for="images-cam">
        <span className="ab"><span className="pick-ic"><Ico n="camera" size={24} /></span><b>Tirar foto</b></span>
        <input type="file" accept="image/*" capture="environment" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFotos(fs); }} />
      </label>
      <label className="pick addt" data-for="images">
        <span className="ab"><span className="pick-ic"><Ico n="addFoto" size={24} /></span><b>Do álbum</b></span>
        <input type="file" accept="image/*" multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFotos(fs); }} />
      </label>
    </div>
  );
}

/* ================= editor de recorte ================= */
function Recorte({ foto, filtro, onFiltro, onFechar, onOk, passo }: {
  foto: Foto; filtro: Filtro; onFiltro: (f: Filtro) => void; onFechar: () => void; onOk: (r: { quad: Quad; prev: HTMLCanvasElement; rot: number; giro: number }) => void;
  passo?: { i: number; resta: number };
}) {
  const [modo, setModo] = useState<'edit' | 'prev'>('edit');
  const msgInicial = (x: Foto) => (x.auto || x.edited ? (x.grade ? 'Folha desentortada. ' : '') + 'Confira o contorno. Arraste os cantos ou os lados para ajustar.' : 'Não achei o papel sozinho. Arraste os cantos até as bordas da folha.');
  const [msg, setMsg] = useState(msgInicial(foto));
  // active: 0–3 = canto; 4–7 = lado (entre o canto k e o k+1), que move os dois cantos juntos
  const ed = useRef({ prev: foto.prev!, rot: foto.rot, giro: foto.giro, quad: foto.quad.map((p) => p.slice() as [number, number]) as Quad, active: -1, off: [0, 0] as [number, number], sc: 1,
    ini: null as Quad | null, p0: [0, 0] as [number, number] });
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
    const lados = P.map((p, i) => { const q = P[(i + 1) % 4], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, ang = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
      return `<g class="hd lado${i + 4 === e.active ? ' on' : ''}" transform="translate(${mx} ${my}) rotate(${ang})"><rect class="hit" x="${-r2}" y="${-r2 * 0.8}" width="${2 * r2}" height="${1.6 * r2}"/><rect class="bar" x="${-r1 * 1.4}" y="${-r1 * 0.42}" width="${r1 * 2.8}" height="${r1 * 0.84}" rx="${r1 * 0.42}"/></g>`; }).join('');
    g.innerHTML = lados + P.map((p, i) => `<g class="hd${i === e.active ? ' on' : ''}"><circle class="hit" cx="${p[0]}" cy="${p[1]}" r="${r2}"/><circle class="ring" cx="${p[0]}" cy="${p[1]}" r="${r1}"/></g>`).join('');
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
    const q = order(e.quad), o = endireitar(e.prev, q, Math.min(1600, Math.max(r.width, r.height) * dpr), filtro, e.giro, foto.grade ? proporcaoDaFolha(q, e.rot, foto.grade) : null);
    const sc = Math.min(r.width / o.width, r.height / o.height), w = o.width * sc, h = o.height * sc;
    c.width = o.width; c.height = o.height; c.getContext('2d')!.drawImage(o, 0, 0); o.width = o.height = 0;
    Object.assign(c.style, { left: (r.width - w) / 2 + 'px', top: (r.height - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
  }, [filtro, foto]);
  // conferência em sequência: a mesma tela troca de foto (sem fechar e abrir de novo)
  const vista = useRef(foto.k);
  useEffect(() => {
    if (vista.current === foto.k) return;
    vista.current = foto.k;
    Object.assign(ed.current, { prev: foto.prev!, rot: foto.rot, giro: foto.giro, quad: foto.quad.map((p) => p.slice() as Pt) as Quad, active: -1, ini: null });
    setMsg(msgInicial(foto)); setModo('edit');
    requestAnimationFrame(posicionar);
  }, [foto, posicionar]);
  useEffect(() => { requestAnimationFrame(posicionar); const rs = () => { posicionar(); if (modo === 'prev') previa(); }; addEventListener('resize', rs); return () => removeEventListener('resize', rs); }, [posicionar, previa, modo]);
  useEffect(() => { if (modo === 'prev') previa(); }, [modo, previa]);

  const paraImg = (e: React.PointerEvent): [number, number] => { const r = svg.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const desenharLupa = () => {
    const e = ed.current, i = e.active, l = lupa.current!;
    if (i < 0) { l.hidden = true; return; }
    const alvo = i < 4 ? e.quad[i] : [(e.quad[i - 4][0] + e.quad[(i - 3) % 4][0]) / 2, (e.quad[i - 4][1] + e.quad[(i - 3) % 4][1]) / 2];
    const pw = e.prev.width, ph = e.prev.height, [nx, ny] = alvo, x = nx * pw, y = ny * ph, span = 40 / e.sc, k = 240 / span, ctx = l.getContext('2d')!;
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
    if (bd > 44) { // não é canto: talvez um lado (pega pelo meio)
      s.quad.forEach(([x, y], i) => { const [x2, y2] = s.quad[(i + 1) % 4], d = Math.hypot(((x + x2) / 2 - nx) * pw * s.sc, ((y + y2) / 2 - ny) * ph * s.sc); if (d < bd) { bd = d; best = i + 4; } });
      if (bd > 40) return;
    }
    e.preventDefault(); s.active = best; s.p0 = [nx, ny]; s.ini = s.quad.map((p) => p.slice() as Pt) as Quad;
    if (best < 4) s.off = [s.quad[best][0] - nx, s.quad[best][1] - ny];
    stage.current!.setPointerCapture(e.pointerId); desenhar(); desenharLupa();
  };
  const move = (e: React.PointerEvent) => {
    const s = ed.current; if (s.active < 0) return;
    e.preventDefault();
    const [nx, ny] = paraImg(e), cl = (v: number) => Math.min(1, Math.max(0, v)), pw = s.prev.width, ph = s.prev.height;
    if (s.active < 4) s.quad[s.active] = [cl(nx + s.off[0]), cl(ny + s.off[1])];
    else { // lado: os dois cantos andam juntos, só na direção perpendicular ao lado (como no Adobe Scan)
      const a = s.active - 4, b = (a + 1) % 4, A = s.ini![a], B = s.ini![b];
      let ux = -(B[1] - A[1]) * ph, uy = (B[0] - A[0]) * pw; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
      const d = (nx - s.p0[0]) * pw * ux + (ny - s.p0[1]) * ph * uy;
      s.quad[a] = [cl(A[0] + (d * ux) / pw), cl(A[1] + (d * uy) / ph)]; s.quad[b] = [cl(B[0] + (d * ux) / pw), cl(B[1] + (d * uy) / ph)];
    }
    desenhar(); desenharLupa();
  };
  const up = () => { ed.current.active = -1; desenhar(); if (lupa.current) lupa.current.hidden = true; };
  const girar = () => { const e = ed.current; e.prev = desenharGirado(e.prev, 90, 4000); e.rot = (e.rot + 90) % 360; e.quad = rotCW(e.quad); posicionar(); if (modo === 'prev') previa(); };
  const automatico = async () => {
    setMsg('Procurando o papel…');
    const r = await acharPapel(ed.current.prev, !!foto.grade);
    if (r.quad) { ed.current.quad = r.quad; ed.current.giro = r.giro; setMsg('Papel detectado.'); } else setMsg('Não encontrei as bordas. Arraste os cantos manualmente.');
    desenhar(); if (modo === 'prev') previa();
  };
  const inteira = () => { ed.current.quad = FULL(); setMsg('Usando a foto inteira.'); desenhar(); };
  const prev = modo === 'prev';
  return (
    <m.div className="crop" id="crop" data-aplanada={foto.grade ? "1" : "0"} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={spring}>
      <div className="cbar"><button type="button" className="sh-btn" id="c-cancel" onClick={onFechar}>{passo?.resta ? 'Parar' : 'Cancelar'}</button>
        <span className="ct"><b>Conferir recorte</b>{passo && passo.resta > 0 && <small id="c-passo">faltam {passo.resta}</small>}</span>
        <button type="button" id="c-ok" className="sh-btn forte" onClick={() => onOk({ quad: order(ed.current.quad), prev: ed.current.prev, rot: ed.current.rot, giro: ed.current.giro })}>{passo?.resta ? 'Próxima' : 'OK'}</button></div>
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
