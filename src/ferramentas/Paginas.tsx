/** Juntar PDFs, Organizar páginas e Marca d'água. */
import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { abrirParaEditar, type PdfAberto } from '../lib/abrir';
import { abrirPdf, miniatura, pdfLib, rasterize } from '../lib/motores';
import { baseName, cleanName, fmtSize, paginas, wmLayout, wmTexto } from '../lib/nucleo';
import { Button, LinhaSwitch, Segmented } from '../ui/Controls';
import { Ico } from '../ui/Ico';
import { ArquivoLinha, Escolher, Progresso, ResultadoCartao, Secao, StatusLinha, TelaFerramenta, useFerramenta, usePedido } from '../ui/Tela';

/** Campo de nome do arquivo, com o ".pdf" fixo no fim. */
export function CampoNome({ id, valor, onChange, rotulo }: { id: string; valor: string; onChange: (v: string) => void; rotulo?: string }) {
  return (
    <label className="campo nome">
      {rotulo && <span>{rotulo}</span>}
      <span className="field com-sufixo"><Ico n="lapis" size={16} /><input type="text" id={id} value={valor} autoComplete="off" aria-label="Nome do arquivo" enterKeyHint="done" onChange={(e) => onChange(e.target.value)} /><em>.pdf</em></span>
    </label>
  );
}

/* ================= JUNTAR ================= */
type ItemJuntar = PdfAberto & { thumb: HTMLCanvasElement | null; k: number };
let seqJ = 0;
export function Juntar({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('merge');
  const [lista, setLista] = useState<ItemJuntar[]>([]);
  const [nome, setNome] = useState('documentos-unidos');
  const abrir = async (files: File[]) => {
    f.setRes(null);
    for (const file of files) {
      f.setStatus('Abrindo ' + file.name + '…');
      const o = await abrirParaEditar(file);
      if (!o) continue;
      let thumb: HTMLCanvasElement | null = null;
      try { const doc = await abrirPdf(o.bytes); thumb = await miniatura(doc, 1, 34); doc.destroy(); } catch { /* sem miniatura */ }
      setLista((l) => [...l, { ...o, thumb, k: ++seqJ }]);
    }
    f.setStatus('');
  };
  usePedido(f, abrir);
  const mexer = (i: number, a: 'up' | 'down' | 'rm') => {
    f.setRes(null);
    setLista((l) => {
      const n = l.slice();
      if (a === 'up' && i > 0) [n[i - 1], n[i]] = [n[i], n[i - 1]];
      if (a === 'down' && i < n.length - 1) [n[i + 1], n[i]] = [n[i], n[i + 1]];
      if (a === 'rm') n.splice(i, 1);
      return n;
    });
  };
  const total = lista.reduce((s, x) => s + x.pages, 0);
  const juntar = () => f.rodar(async () => {
    f.setRes(null); f.setStatus('Juntando…');
    const { PDFDocument } = await pdfLib();
    const out = await PDFDocument.create();
    for (const x of lista) { const src = await PDFDocument.load(x.bytes, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p)); }
    const bytes = await out.save();
    f.setStatus('');
    f.setRes({ nome: cleanName(nome, 'documentos-unidos') + '.pdf', bytes, meta: paginas(out.getPageCount()) });
  });
  return (
    <TelaFerramenta id="merge" ativa={ativa} barra={<Button id="go-merge" disabled={lista.length < 2 || f.ocupado} onClick={juntar}><Ico n="merge" />{lista.length >= 2 ? 'Juntar ' + paginas(total) : 'Juntar'}</Button>}>
      <Secao t="Arquivos, na ordem final">
        {lista.length > 0 && (
          <div className="list" id="l-merge">
            {lista.map((x, i) => (
              <ArquivoLinha key={x.k} nome={x.name} info={`${paginas(x.pages)} · ${fmtSize(x.file.size)}`} canvas={x.thumb}>
                <button type="button" className="mini" data-a="up" aria-label="Subir" disabled={i === 0} onClick={() => mexer(i, 'up')}><Ico n="subir" size={17} /></button>
                <button type="button" className="mini" data-a="down" aria-label="Descer" disabled={i === lista.length - 1} onClick={() => mexer(i, 'down')}><Ico n="descer" size={17} /></button>
                <button type="button" className="mini x" data-a="rm" aria-label="Remover" onClick={() => mexer(i, 'rm')}><Ico n="fechar" size={17} /></button>
              </ArquivoLinha>
            ))}
          </div>
        )}
        {lista.length < 2 && <p className="empty" id="e-merge">{lista.length === 1 ? 'Adicione pelo menos mais um.' : 'Adicione dois ou mais PDFs.'}</p>}
        <Escolher para="merge" varios pequeno icone="mais" titulo="Adicionar PDFs" onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      <Secao t="Nome do arquivo"><CampoNome id="name-merge" valor={nome} onChange={setNome} /></Secao>
      <StatusLinha f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

/* ================= ORGANIZAR ================= */
interface Pag { i: number; rot: number; base: number; k: number }
export function Organizar({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('organize');
  const [arq, setArq] = useState<PdfAberto | null>(null);
  const [pags, setPags] = useState<Pag[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set()); // por k
  const [thumbs, setThumbs] = useState<Record<number, HTMLCanvasElement>>({}); // por i (página original)
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const abrir = async (files: File[]) => {
    f.setRes(null);
    const o = await abrirParaEditar(files[0]);
    if (!o) { f.setStatus('Cancelado.'); return; }
    docRef.current?.destroy();
    const doc = await abrirPdf(o.bytes); docRef.current = doc;
    const { PDFDocument } = await pdfLib();
    const src = await PDFDocument.load(o.bytes, { ignoreEncryption: true });
    setArq(o); setSel(new Set()); setThumbs({});
    setPags(src.getPages().map((pg, i) => ({ i, rot: 0, base: pg.getRotation().angle || 0, k: i })));
    f.setStatus('');
    for (let i = 0; i < doc.numPages; i++) {
      if (docRef.current !== doc) return;
      const c = await miniatura(doc, i + 1, 110);
      if (c) setThumbs((t) => ({ ...t, [i]: c }));
    }
  };
  usePedido(f, abrir);
  useEffect(() => () => { docRef.current?.destroy(); }, []);
  const selecionadas = pags.filter((p) => sel.has(p.k));
  const um = selecionadas.length === 1 ? pags.indexOf(selecionadas[0]) : -1;
  const muda = (n: Pag[]) => { setPags(n); f.setRes(null); };
  const girar = () => muda(pags.map((p) => (sel.size === 0 || sel.has(p.k) ? { ...p, rot: p.rot + 90 } : p)));
  const excluir = () => { muda(pags.filter((p) => !sel.has(p.k))); setSel(new Set()); };
  const moverSel = (d: number) => { const j = um + d; if (um < 0 || j < 0 || j >= pags.length) return; const n = pags.slice(); [n[um], n[j]] = [n[j], n[um]]; muda(n); };
  const todas = sel.size === pags.length && pags.length > 0;
  const montar = async (lista: Pag[]) => {
    const { PDFDocument, degrees } = await pdfLib();
    const src = await PDFDocument.load(arq!.bytes, { ignoreEncryption: true }), out = await PDFDocument.create();
    (await out.copyPages(src, lista.map((p) => p.i))).forEach((pg, k) => { pg.setRotation(degrees((((lista[k].base + lista[k].rot) % 360) + 360) % 360)); out.addPage(pg); });
    return out.save();
  };
  const salvar = () => f.rodar(async () => { f.setStatus('Salvando…'); const b = await montar(pags); f.setStatus(''); f.setRes({ nome: baseName(arq!.name) + '-organizado.pdf', bytes: b, meta: paginas(pags.length) }); });
  const extrair = () => f.rodar(async () => { f.setStatus('Extraindo…'); const b = await montar(selecionadas); f.setStatus(''); f.setRes({ nome: baseName(arq!.name) + '-paginas.pdf', bytes: b, meta: paginas(selecionadas.length) }); });
  const outro = () => { docRef.current?.destroy(); docRef.current = null; setArq(null); setPags([]); setSel(new Set()); f.setRes(null); f.setStatus(''); };
  return (
    <TelaFerramenta id="organize" ativa={ativa} barra={arq ? <>
      <Button kind="ghost" id="go-extract" disabled={!sel.size || f.ocupado} onClick={extrair}>{sel.size ? 'Extrair ' + paginas(sel.size) : 'Extrair'}</Button>
      <Button id="go-org" disabled={f.ocupado} onClick={salvar}>Salvar PDF</Button>
    </> : undefined}>
      <h2 id="org-head">{arq ? paginas(pags.length) + (sel.size ? ` · ${sel.size} ${sel.size === 1 ? 'selecionada' : 'selecionadas'}` : '') : 'Arquivo'}</h2>
      {!arq ? (
        <Escolher para="organize" titulo="Escolher PDF" sub="Toque nas páginas para selecionar" onFiles={(fs) => f.rodar(() => abrir(fs))} />
      ) : (
        <div id="org-work">
          <div className="thumbs" id="org-grid">
            {pags.map((p, k) => {
              const r = ((p.rot % 360) + 360) % 360;
              return (
                <button type="button" key={p.k} className="th" aria-pressed={sel.has(p.k)} aria-label={`Página ${k + 1}`}
                  onClick={() => setSel((s) => { const n = new Set(s); if (n.has(p.k)) n.delete(p.k); else n.add(p.k); return n; })}>
                  <span className="pg"><Pagina c={thumbs[p.i]} r={r} /><span className="ck"><Ico n="ok" size={14} /></span></span>
                  <span className="num">{k + 1}</span>
                </button>
              );
            })}
          </div>
          <div className="tools">
            <button type="button" id="o-all" onClick={() => setSel(todas ? new Set() : new Set(pags.map((p) => p.k)))}><Ico n="todas" size={20} /><span id="o-all-t">{todas ? 'Nenhuma' : 'Todas'}</span></button>
            <button type="button" id="o-left" disabled={um <= 0} onClick={() => moverSel(-1)}><Ico n="antes" size={20} />Antes</button>
            <button type="button" id="o-right" disabled={um < 0 || um >= pags.length - 1} onClick={() => moverSel(1)}><Ico n="depois" size={20} />Depois</button>
            <button type="button" id="o-rot" onClick={girar}><Ico n="girar" size={20} />{sel.size ? 'Girar' : 'Girar todas'}</button>
            <button type="button" id="o-del" className="x" disabled={!sel.size || sel.size === pags.length} onClick={excluir}><Ico n="apagar" size={20} />Excluir</button>
          </div>
          <Button kind="link" id="org-reset" onClick={outro}>Escolher outro arquivo</Button>
        </div>
      )}
      <StatusLinha f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}
/** Miniatura de página (o mesmo canvas reaproveitado; gira por CSS). */
function Pagina({ c, r }: { c?: HTMLCanvasElement; r: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (!c) { el.replaceChildren(); return; }
    const copia = document.createElement('canvas'); copia.width = c.width; copia.height = c.height; copia.getContext('2d')!.drawImage(c, 0, 0);
    el.replaceChildren(copia);
  }, [c]);
  return <span className="pgc-i" ref={ref} style={{ transform: `rotate(${r}deg)${r % 180 ? ' scale(.75)' : ''}` }} />;
}

/* ================= MARCA D'ÁGUA ================= */
const COR_TELA = { gray: 'rgb(89,89,97)', red: 'rgb(204,26,26)', blue: 'rgb(26,64,191)' } as const;
const hoje = () => new Date().toLocaleDateString('pt-BR');
export function MarcaDagua({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('watermark');
  const [arq, setArq] = useState<PdfAberto | null>(null);
  const [base, setBase] = useState<{ c: HTMLCanvasElement; W: number; H: number } | null>(null);
  const [texto, setTexto] = useState('CÓPIA'), [comData, setComData] = useState(true), [travar, setTravar] = useState(true);
  const [pos, setPos] = useState<'tile' | 'center'>('tile'), [op, setOp] = useState<'0.14' | '0.24' | '0.38'>('0.24'), [cor, setCor] = useState<'gray' | 'red' | 'blue'>('gray');
  const final = wmTexto(texto, hoje(), comData);
  const abrir = async (files: File[]) => {
    f.setRes(null); f.setStatus('Abrindo ' + files[0].name + '…');
    const o = await abrirParaEditar(files[0]);
    if (!o) { f.setStatus('Cancelado.'); return; }
    f.setStatus('');
    setArq(o);
    try { const doc = await abrirPdf(o.bytes), pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1 }), c = await miniatura(doc, 1, 600); doc.destroy(); setBase(c ? { c, W: vp.width, H: vp.height } : null); }
    catch { setBase(null); }
  };
  usePedido(f, abrir);
  const prev = useRef<HTMLCanvasElement>(null);
  useEffect(() => { // prévia da 1ª página com a marca (acompanha cada opção)
    const c = prev.current; if (!c || !base) return;
    const { W, H } = base, dpr = Math.min(3, devicePixelRatio || 1), alt = 230, larg = Math.round((alt * W) / H), k = larg / W;
    c.width = larg * dpr; c.height = alt * dpr; c.style.width = larg + 'px'; c.style.height = alt + 'px';
    const ctx = c.getContext('2d')!; ctx.scale(dpr, dpr); ctx.drawImage(base.c, 0, 0, larg, alt);
    if (!final) return;
    const fonte = (sz: number) => `bold ${sz * k}px Helvetica, Arial, sans-serif`;
    const larguraEm = (sz: number) => { ctx.font = fonte(sz); return ctx.measureText(final).width / k; };
    ctx.fillStyle = COR_TELA[cor]; ctx.globalAlpha = +op;
    for (const p of wmLayout(W, H, 0, larguraEm, pos)) {
      ctx.save(); ctx.translate(p.x * k, (H - p.y) * k); ctx.rotate((-p.ang * Math.PI) / 180); ctx.font = fonte(p.size); ctx.fillText(final, 0, 0); ctx.restore();
    }
  }, [base, final, pos, op, cor]);
  const aplicar = () => f.rodar(async () => {
    if (!arq) return;
    f.setRes(null); f.setStatus('Aplicando…');
    const { PDFDocument, StandardFonts, rgb, degrees } = await pdfLib();
    const doc = await PDFDocument.load(arq.bytes, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const t = [...final].filter((ch) => { try { font.widthOfTextAtSize(ch, 10); return true; } catch { return false; } }).join('').trim() || 'CÓPIA';
    const col = { gray: rgb(0.35, 0.35, 0.38), red: rgb(0.8, 0.1, 0.1), blue: rgb(0.1, 0.25, 0.75) }[cor];
    for (const page of doc.getPages()) {
      const { width: W, height: H } = page.getSize();
      for (const p of wmLayout(W, H, page.getRotation().angle || 0, (sz) => font.widthOfTextAtSize(t, sz), pos))
        page.drawText(t, { x: p.x, y: p.y, size: p.size, font, color: col, opacity: +op, rotate: degrees(p.ang) });
    }
    let bytes = await doc.save();
    if (travar) {
      const pd = await abrirPdf(bytes);
      bytes = await rasterize(pd, 2, 0.85, (n, tt) => { f.setStatus(`Protegendo página ${n} de ${tt}…`); f.setProg((n - 1) / tt); });
      pd.destroy(); f.setProg(null);
    }
    f.setStatus('');
    f.setRes({ nome: baseName(arq.name) + '-marca-dagua.pdf', bytes, meta: travar ? 'protegido contra remoção' : paginas(arq.pages) });
  });
  return (
    <TelaFerramenta id="watermark" ativa={ativa} barra={<Button id="go-watermark" disabled={!arq || !final || f.ocupado} onClick={aplicar}><Ico n="watermark" />Aplicar marca d'água</Button>}>
      <Secao t="Arquivo">
        {arq && <div className="list" id="l-watermark"><ArquivoLinha nome={arq.name} info={`${paginas(arq.pages)} · ${fmtSize(arq.file.size)}`} bytes={arq.bytes} /></div>}
        <Escolher para="watermark" pequeno={!!arq} titulo={arq ? 'Trocar arquivo' : 'Escolher PDF'} sub={arq ? undefined : 'RG, comprovante, holerite…'} onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      {base && <div className="prevbox fixa" id="wm-prev"><canvas ref={prev} aria-label="Prévia da marca d'água" /><small>Prévia da 1ª página</small></div>}
      <Secao t="Texto" dica={'Dica: diga pra quem é e pra quê. Ex.: "Somente para Imobiliária X – aluguel".'}>
        <div className="list">
          <div className="item campo-item"><span className="field com-sufixo"><Ico n="lapis" size={16} /><input type="text" id="wm-text" value={texto} maxLength={80} autoComplete="off" aria-label="Texto da marca d'água" placeholder="Ex.: Somente para…" onChange={(e) => setTexto(e.target.value)} /></span></div>
          <LinhaSwitch id="wm-usedate" t="Incluir data de hoje" s={<span id="wm-date">{hoje()}</span>} checked={comData} onChange={setComData} />
        </div>
      </Secao>
      <Secao t="Aparência">
        <div className="opts">
          <div className="lab">Posição</div>
          <Segmented label="Posição" data={{ opt: 'wpos' }} value={pos} onChange={setPos} options={[{ v: 'tile', label: 'Repetida' }, { v: 'center', label: 'No centro' }]} />
          <div className="lab">Intensidade</div>
          <Segmented label="Intensidade" data={{ opt: 'wop' }} value={op} onChange={setOp} options={[{ v: '0.14', label: 'Leve' }, { v: '0.24', label: 'Média' }, { v: '0.38', label: 'Forte' }]} />
          <div className="lab">Cor</div>
          <Segmented label="Cor" data={{ opt: 'wcol' }} value={cor} onChange={setCor} options={[{ v: 'gray', label: <><i className="dot" style={{ background: COR_TELA.gray }} />Cinza</> }, { v: 'red', label: <><i className="dot" style={{ background: COR_TELA.red }} />Vermelho</> }, { v: 'blue', label: <><i className="dot" style={{ background: COR_TELA.blue }} />Azul</> }]} />
        </div>
      </Secao>
      <Secao t="Segurança">
        <div className="list"><LinhaSwitch id="wm-flat" t="Dificultar remoção" s="As páginas viram imagem, então a marca não sai com um editor de PDF. O texto deixa de ser selecionável." checked={travar} onChange={setTravar} /></div>
      </Secao>
      <StatusLinha f={f} />
      <Progresso f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

