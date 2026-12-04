/**
 * Peças comuns das ferramentas: a tela (barra com voltar + título), a área "Escolher arquivo",
 * a linha do arquivo, o aviso de status, a barra de progresso, o resultado (ver, salvar, enviar)
 * e o hook que junta tudo (useFerramenta).
 */
import { m } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { mensagemDeErro } from '../lib/abrir';
import { baixar, compartilhar, compartilharVarios, miniaturaDe, podeCompartilhar, podeCompartilharVarios } from '../lib/motores';
import { ferramenta, fmtSize, type IdFerramenta } from '../lib/nucleo';
import { abrirVisualizador, useUI, voltar } from '../store';
import { FerramentaIco, Ico, type NomeIcone } from './Ico';

export interface Resultado { nome: string; bytes: Uint8Array; meta?: string; /** lote: vários arquivos (um por foto) */ varios?: { nome: string; bytes: Uint8Array }[] }
export type Status = { msg: string; tipo?: 'bad' | 'ok' };

/** Estado padrão de uma ferramenta: aviso, progresso, resultado e `rodar` (trata o erro). */
export function useFerramenta(id: IdFerramenta) {
  const [status, setStatusS] = useState<Status>({ msg: '' });
  const [prog, setProg] = useState<number | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const setStatus = useCallback((msg: string, tipo?: Status['tipo']) => setStatusS({ msg, tipo }), []);
  const rodar = useCallback(async (fn: () => Promise<void>) => {
    setOcupado(true);
    try { await fn(); }
    catch (e) { console.error(e); setProg(null); setStatusS({ msg: mensagemDeErro(e), tipo: 'bad' }); }
    finally { setOcupado(false); }
  }, []);
  // arquivos que chegaram pelo + (abrem assim que a tela aparece)
  const pedido = useUI((s) => (s.pedido?.id === id ? s.pedido : null));
  return { id, status, setStatus, prog, setProg, res, setRes, ocupado, rodar, pedido };
}
export type Ferr = ReturnType<typeof useFerramenta>;

/** Consome o pedido do + uma vez (quando chega para esta ferramenta). */
export function usePedido(f: Ferr, abrir: (files: File[]) => void) {
  const visto = useRef(0);
  const abrirRef = useRef(abrir); abrirRef.current = abrir;
  useEffect(() => {
    const p = f.pedido;
    if (!p || p.n === visto.current) return;
    visto.current = p.n;
    useUI.setState({ pedido: null });
    f.rodar(async () => abrirRef.current(p.files));
  }, [f]);
}

/** Tela de ferramenta: barra fixa com voltar e título, título grande e o conteúdo. */
export function TelaFerramenta({ id, ativa, children, barra }: { id: IdFerramenta; ativa: boolean; children: ReactNode; barra?: ReactNode }) {
  const f = ferramenta(id);
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    if (!ativa) return;
    const on = () => setRolou(scrollY > 44);
    on(); addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, [ativa]);
  return (
    <section className={`view tela-f${barra ? ' com-barra' : ''}`} id={`v-${id}`} hidden={!ativa} aria-label={f.nome}>
      <header className={`navbar${rolou ? ' rolou' : ''}`}>
        <button type="button" className="nav-back" id={ativa ? 'back' : undefined} onClick={voltar} aria-label="Voltar para o início"><Ico n="voltar" size={22} />Início</button>
        <b className="nav-t" id={ativa ? 'navtitle' : undefined}>{f.nome}</b>
        <span />
      </header>
      <div className="tool-head">
        <FerramentaIco id={id} grande />
        <div><h1>{f.nome}</h1><p className="mut">{f.desc}</p></div>
      </div>
      {children}
      {barra && <div className="actbar">{barra}</div>}
    </section>
  );
}

/** Área "Escolher PDF" (toque ou arraste o arquivo). */
export function Escolher({ para, aceita = 'pdf', varios, titulo, sub, pequeno, onFiles, icone = 'novoArquivo' }: {
  para: IdFerramenta; aceita?: 'pdf' | 'imagem'; varios?: boolean; titulo: string; sub?: string; pequeno?: boolean; onFiles: (f: File[]) => void; icone?: NomeIcone;
}) {
  const [sobre, setSobre] = useState(false);
  const accept = aceita === 'pdf' ? 'application/pdf,.pdf' : 'image/*';
  const filtra = (fs: File[]) => fs.filter((x) => (aceita === 'imagem' ? /^image\//.test(x.type) : /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name)));
  return (
    <label className={`pick${pequeno ? ' small' : ''}${sobre ? ' over' : ''}`} data-for={para}
      onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
      onDrop={(e) => { e.preventDefault(); setSobre(false); let fs = filtra([...e.dataTransfer.files]); if (!varios) fs = fs.slice(0, 1); if (fs.length) onFiles(fs); }}>
      <span className="pick-ic"><Ico n={icone} size={pequeno ? 20 : 24} /></span>
      <span className="pick-t"><b>{titulo}</b>{sub && <span>{sub}</span>}</span>
      <input type="file" accept={accept} multiple={varios} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFiles(fs); }} />
    </label>
  );
}

/** Miniatura da 1ª página de um PDF (ou o ícone de arquivo enquanto desenha). */
export function Miniatura({ bytes, canvas, w = 34 }: { bytes?: Uint8Array; canvas?: HTMLCanvasElement | null; w?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [c, setC] = useState<HTMLCanvasElement | null>(canvas ?? null);
  useEffect(() => {
    if (canvas !== undefined) { setC(canvas); return; }
    let vivo = true;
    if (bytes) miniaturaDe(bytes, w).then((x) => vivo && setC(x));
    return () => { vivo = false; };
  }, [bytes, canvas, w]);
  useEffect(() => { const el = ref.current; if (!el) return; el.replaceChildren(); if (c) el.appendChild(c); }, [c]);
  // o canvas entra num filho só dele (o React não mexe ali; misturar os dois derruba a tela)
  return <span className="thumb">{!c && <Ico n="arquivo" size={18} />}<span className="thumb-c" ref={ref} /></span>;
}

/** Linha do arquivo escolhido: miniatura, nome, páginas e tamanho. */
export function ArquivoLinha({ nome, info, bytes, canvas, children }: { nome: string; info: string; bytes?: Uint8Array; canvas?: HTMLCanvasElement | null; children?: ReactNode }) {
  return (
    <div className="item file">
      <Miniatura bytes={bytes} canvas={canvas} />
      <div className="m"><div className="t">{nome}</div><div className="s">{info}</div></div>
      {children}
    </div>
  );
}

export function StatusLinha({ f }: { f: Ferr }) {
  return <div className={`status${f.status.tipo ? ' ' + f.status.tipo : ''}`} id={`s-${f.id}`} role="status">{f.status.msg}</div>;
}
export function Progresso({ f }: { f: Ferr }) {
  return <div className="prog" id={`p-${f.id}`} hidden={f.prog == null}><i style={{ width: `${Math.round((f.prog ?? 0) * 100)}%` }} /></div>;
}

const toque = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** Botões de salvar: no iPhone, "Salvar ou enviar" (folha de compartilhar) vem primeiro. */
export function BotoesSalvar({ nome, bytes, onErro }: { nome: string; bytes: Uint8Array; onErro?: (m: string) => void }) {
  const pode = podeCompartilhar(nome, bytes);
  const enviar = async () => { if (!(await compartilhar(nome, bytes))) onErro?.('Não deu pra compartilhar. Tente Baixar.'); };
  const b = (rot: string, ic: NomeIcone, fn: () => void, primeiro: boolean) => (
    <m.button type="button" key={rot} whileTap={{ scale: 0.97 }} className={`btn ${primeiro ? 'primary' : 'ghost'}`} onClick={fn}><Ico n={ic} />{rot}</m.button>
  );
  return (
    <div className="acts">
      {pode && toque
        ? [b('Salvar ou enviar', 'compartilhar', enviar, true), b('Baixar', 'baixar', () => baixar(nome, bytes), false)]
        : [b('Baixar', 'baixar', () => baixar(nome, bytes), true), ...(pode ? [b('Compartilhar', 'compartilhar', enviar, false)] : [])]}
    </div>
  );
}

/** Cartão do arquivo pronto: miniatura (abre o visualizador), nome, tamanho e os botões de salvar. */
export function ResultadoCartao({ f }: { f: Ferr }) {
  const ref = useRef<HTMLDivElement>(null);
  const r = f.res;
  useEffect(() => { if (r) setTimeout(() => ref.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }), 50); }, [r]);
  if (!r) return <div className="result" id={`r-${f.id}`} hidden />;
  if (r.varios?.length) return <ResultadoVarios id={f.id} varios={r.varios} onErro={(msg) => f.setStatus(msg, 'bad')} refDiv={ref} />;
  const pdf = /\.pdf$/i.test(r.nome);
  const ver = () => abrirVisualizador(r.nome, r.bytes);
  return (
    <m.div className="result" id={`r-${f.id}`} ref={ref} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="head">
        {pdf ? <button type="button" className="pv" aria-label="Ver o arquivo" onClick={ver}><Miniatura bytes={r.bytes} w={44} /><span className="okb"><Ico n="ok" size={12} /></span></button>
          : <span className="okc"><Ico n="ok" size={20} /></span>}
        <div className="m"><div className="nm">{r.nome}</div><div className="meta">{r.meta ? `${fmtSize(r.bytes.length)} · ${r.meta}` : fmtSize(r.bytes.length)}</div></div>
        {pdf && <button type="button" className="ver" onClick={ver}><Ico n="olho" size={16} />Ver</button>}
      </div>
      <BotoesSalvar nome={r.nome} bytes={r.bytes} onErro={(msg) => f.setStatus(msg, 'bad')} />
    </m.div>
  );
}

/** Vários arquivos prontos (lote): cada um com miniatura, Ver e Baixar; e salvar/enviar todos de uma vez. */
function ResultadoVarios({ id, varios, onErro, refDiv }: { id: string; varios: { nome: string; bytes: Uint8Array }[]; onErro: (m: string) => void; refDiv: React.RefObject<HTMLDivElement | null> }) {
  const total = varios.reduce((s, a) => s + a.bytes.length, 0), pode = podeCompartilharVarios(varios);
  const enviar = async () => { if (!(await compartilharVarios(varios))) onErro('Não deu pra compartilhar. Tente Baixar.'); };
  const todos = () => varios.forEach((a, i) => setTimeout(() => baixar(a.nome, a.bytes), i * 400));
  return (
    <m.div className="result" id={`r-${id}`} ref={refDiv} data-varios={varios.length} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="head">
        <span className="okc"><Ico n="ok" size={20} /></span>
        <div className="m"><div className="nm">{varios.length} PDFs prontos</div><div className="meta">{fmtSize(total)} · um por foto</div></div>
      </div>
      <div className="arqs">
        {varios.map((a) => (
          <div className="arq" key={a.nome}>
            <button type="button" className="pv" aria-label={`Ver ${a.nome}`} onClick={() => abrirVisualizador(a.nome, a.bytes)}><Miniatura bytes={a.bytes} w={36} /></button>
            <div className="m"><div className="nm">{a.nome}</div><div className="meta">{fmtSize(a.bytes.length)}</div></div>
            <button type="button" className="ver" onClick={() => abrirVisualizador(a.nome, a.bytes)}><Ico n="olho" size={16} />Ver</button>
          </div>
        ))}
      </div>
      <div className="acts">
        {pode && toque
          ? [<m.button type="button" key="e" whileTap={{ scale: 0.97 }} className="btn primary" onClick={enviar}><Ico n="compartilhar" />Salvar ou enviar todos</m.button>,
            <m.button type="button" key="b" whileTap={{ scale: 0.97 }} className="btn ghost" onClick={todos}><Ico n="baixar" />Baixar todos</m.button>]
          : [<m.button type="button" key="b" whileTap={{ scale: 0.97 }} className="btn primary" onClick={todos}><Ico n="baixar" />Baixar todos</m.button>,
            ...(pode ? [<m.button type="button" key="e" whileTap={{ scale: 0.97 }} className="btn ghost" onClick={enviar}><Ico n="compartilhar" />Compartilhar todos</m.button>] : [])]}
      </div>
    </m.div>
  );
}

/** Seção com título (h2) e, opcionalmente, uma dica embaixo — o mesmo ritmo das telas do Fluxo. */
export function Secao({ t, id, dica, children }: { t: string; id?: string; dica?: ReactNode; children: ReactNode }) {
  return (
    <>
      <h2 id={id}>{t}</h2>
      {children}
      {dica && <p className="dica">{dica}</p>}
    </>
  );
}
