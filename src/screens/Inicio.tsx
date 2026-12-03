/** Início (ferramentas), Editar início, Ajustes e a janela do + (escolher o arquivo primeiro). */
import { m } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { contarPaginas, encState, miniaturaDe } from '../lib/motores';
import { acoesPara, ferramenta, fmtSize, paginas, plural, type IdFerramenta, type PrefInicio } from '../lib/nucleo';
import { getInicio, icones, inicioPadrao, salvarInicio, tema, useInicio } from '../lib/prefs';
import { closeSheet, ir, irCom, openSheet, toast, voltar } from '../store';
import { procurarAtualizacao } from '../lib/atualizar';
import { Button, Segmented } from '../ui/Controls';
import { FerramentaIco, Ico } from '../ui/Ico';

/* ================= Início ================= */
export function Inicio() {
  // a tela já abre pronta, sem cascata de entrada (app de verdade não "monta" a lista na frente do usuário)
  const s = useInicio();
  return (
    <>
      <div className="top">
        <h1 className="marca">Papelada</h1>
        <button type="button" className="pill-btn" id="edit-home" onClick={() => ir('edit')}>Editar</button>
      </div>
      {s.cartoes.length > 0 && (
        <div className="feat" id="h-feat">
          {s.cartoes.map((id, i) => <Destaque key={id} id={id} largo={s.cartoes.length % 2 === 1 && i === 0} n={i} />)}
        </div>
      )}
      <h2 id="h-list-t" hidden={!s.lista.length}>{s.cartoes.length ? 'Todas as ferramentas' : 'Ferramentas'}</h2>
      {s.lista.length > 0 && (
        <div className="list" id="h-list">
          {s.lista.map((id, i) => {
            const f = ferramenta(id);
            return (
              <m.button type="button" whileTap={{ scale: 0.985 }} key={id} className="item tool" data-id={id} style={{ ['--n' as string]: i + s.cartoes.length }} onClick={() => ir(id)}>
                <FerramentaIco id={id} />
                <div className="m"><div className="t tn">{f.nome}</div><div className="s">{f.curta}</div></div>
                <span className="dim"><Ico n="avancar" size={18} /></span>
              </m.button>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Ferramenta em destaque: cartão maior, com o brilho da cor dela. */
function Destaque({ id, largo, n }: { id: IdFerramenta; largo: boolean; n: number }) {
  const f = ferramenta(id);
  return (
    <m.button type="button" whileTap={{ scale: 0.98 }} className={`card tool${largo ? ' wide' : ''}`} data-id={id} style={{ ['--c' as string]: f.cor, ['--n' as string]: n }} onClick={() => ir(id)}>
      <FerramentaIco id={id} grande />
      <div className="m"><div className="tn">{f.nome}</div><div className="td">{largo ? f.desc : f.curta}</div></div>
      <span className="go"><Ico n="avancar" size={18} /></span>
    </m.button>
  );
}

/* ================= Editar início ================= */
export function EditarInicio({ ativa }: { ativa: boolean }) {
  const [s, setS] = useState<PrefInicio>(() => getInicio());
  useEffect(() => { if (ativa) setS(getInicio()); }, [ativa]);
  const guardar = (n: PrefInicio) => { salvarInicio(n); setS(getInicio()); };
  const lista = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: IdFerramenta; y0: number; el: HTMLElement; ordem: IdFerramenta[] } | null>(null);
  const [arrastando, setArrastando] = useState<IdFerramenta | null>(null);
  const [dy, setDy] = useState(0);

  const mover = (ordem: IdFerramenta[], de: number, para: number) => { const o = ordem.slice(); const [x] = o.splice(de, 1); o.splice(para, 0, x); return o; };
  const alternar = (id: IdFerramenta, a: 'star' | 'eye') => {
    let { destaque, oculto } = s;
    if (a === 'star') destaque = destaque.includes(id) ? destaque.filter((x) => x !== id) : [...destaque, id];
    else if (oculto.includes(id)) oculto = oculto.filter((x) => x !== id);
    else { oculto = [...oculto, id]; destaque = destaque.filter((x) => x !== id); }
    guardar({ ...s, destaque, oculto });
  };
  // arrastar pela alça: troca quantas posições o dedo passar (dedo rápido também)
  const onDown = (e: React.PointerEvent, id: IdFerramenta) => {
    e.preventDefault();
    const el = (e.target as HTMLElement).closest<HTMLElement>('.erow')!;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, y0: e.clientY, el, ordem: s.ordem.slice() };
    setArrastando(id); setDy(0);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    e.preventDefault();
    const h = d.el.offsetHeight;
    let ordem = d.ordem;
    for (let k = 0; k < 10; k++) {
      const i = ordem.indexOf(d.id), off = e.clientY - d.y0;
      if (off > h * 0.55 && i < ordem.length - 1) { ordem = mover(ordem, i, i + 1); d.y0 += h; }
      else if (off < -h * 0.55 && i > 0) { ordem = mover(ordem, i, i - 1); d.y0 -= h; }
      else break;
    }
    if (ordem !== d.ordem) { d.ordem = ordem; setS((x) => ({ ...x, ordem })); }
    setDy(e.clientY - d.y0);
  };
  const onUp = () => { const d = drag.current; if (!d) return; drag.current = null; setArrastando(null); setDy(0); guardar({ ...s, ordem: d.ordem }); };
  const teclado = (e: React.KeyboardEvent, id: IdFerramenta) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const i = s.ordem.indexOf(id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= s.ordem.length) return;
    guardar({ ...s, ordem: mover(s.ordem, i, j) });
    requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>(`.erow[data-id="${id}"] .grip`)?.focus());
  };
  return (
    <>
      <div className="top">
        <h1>Editar início</h1>
        <button type="button" className="pill-btn forte" id="edit-ok" onClick={voltar}>OK</button>
      </div>
      <p className="dica" style={{ marginTop: -6 }}>Arraste pela alça para mudar a ordem. A estrela põe em destaque; o olho mostra ou esconde.</p>
      <h2>Ferramentas</h2>
      <div className="list" id="e-list" ref={lista}>
        {s.ordem.map((id) => {
          const f = ferramenta(id), on = !s.oculto.includes(id), st = s.destaque.includes(id);
          return (
            <div key={id} className={`item erow${on ? '' : ' off'}${arrastando === id ? ' drag' : ''}`} data-id={id} style={arrastando === id ? { transform: `translateY(${dy}px) scale(1.02)` } : undefined}>
              <button type="button" className="grip" aria-label={`Mover ${f.nome} (setas para cima e para baixo)`}
                onPointerDown={(e) => onDown(e, id)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={(e) => teclado(e, id)}><Ico n="alca" size={20} /></button>
              <FerramentaIco id={id} />
              <div className="m"><div className="t">{f.nome}</div></div>
              <button type="button" className="tg star" data-a="star" aria-pressed={st} disabled={!on} aria-label={`Destaque: ${f.nome}`} onClick={() => alternar(id, 'star')}><Ico n="estrela" size={19} /></button>
              <button type="button" className="tg" data-a="eye" aria-pressed={on} aria-label={`Mostrar no início: ${f.nome}`} onClick={() => alternar(id, 'eye')}><Ico n={on ? 'olho' : 'olhoFechado'} size={19} /></button>
            </div>
          );
        })}
      </div>
      <Button kind="ghost" id="edit-reset" style={{ marginTop: 12 }} onClick={() => { inicioPadrao(); setS(getInicio()); }}><Ico n="padrao" />Voltar ao padrão</Button>
    </>
  );
}

/* ================= Ajustes ================= */
export function Ajustes() {
  const [teste, setTeste] = useState<string | null>(null), [testando, setTestando] = useState(false), [testeFoto, setTesteFoto] = useState<string | null>(null);
  const t = tema.use(), ic = icones.use();
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Ajustes</h1>
      <h2>Aparência</h2>
      <Segmented label="Tema" data={{ set: 'pdf.tema' }} value={t} onChange={tema.set}
        options={[{ v: 'auto', label: <><Ico n="temaAuto" size={16} />Auto</> }, { v: 'claro', label: <><Ico n="sol" size={16} />Claro</> }, { v: 'escuro', label: <><Ico n="lua" size={16} />Escuro</> }]} />
      <p className="dica">Auto segue o modo do iPhone.</p>
      <div className="lab">Figuras das ferramentas</div>
      <Segmented label="Ícones" data={{ set: 'pdf.icones' }} value={ic} onChange={icones.set}
        options={[{ v: 'pro', label: <><Ico n="figuras" size={16} />Ícones</> }, { v: 'emoji', label: <><span className="emo">🖼️</span>Emoji</> }]} />
      <h2>Início</h2>
      <div className="list">
        <m.button type="button" className="item" onClick={() => ir('edit')} data-href="#edit">
          <span className="ico"><Ico n="ferramentas" size={20} /></span>
          <div className="m"><div className="t">Editar início</div><div className="s">Ordem e destaques</div></div>
          <span className="dim"><Ico n="avancar" size={18} /></span>
        </m.button>
      </div>
      <h2>Privacidade</h2>
      <div className="list">
        <div className="item">
          <span className="ico"><Ico n="privado" size={20} /></span>
          <div className="m"><div className="t">Tudo no aparelho</div><div className="s s2">Os arquivos são abertos e gerados no próprio iPhone. Nada é enviado nem fica guardado.</div></div>
        </div>
      </div>
      <h2>Scanner de fotos</h2>
      <div className="list">
        <button type="button" className="item" id="testar-scanner" disabled={testando} onClick={async () => {
          setTestando(true); setTeste('Testando… (na primeira vez baixa uns 20 MB)');
          try { const { testarScanner } = await import('../lib/fotos'); setTeste((await testarScanner()).join('\n')); }
          catch (e) { setTeste('Erro: ' + String((e as Error)?.message ?? e)); }
          finally { setTestando(false); }
        }}>
          <span className="ico"><Ico n="images" size={20} /></span>
          <div className="m"><div className="t">Testar o scanner</div><div className="s s2" id="teste-scanner" style={{ whiteSpace: 'pre-line' }}>{teste ?? 'Confere se as redes que acham e desentortam a folha rodam neste aparelho.'}</div></div>
          <span className="dim">{testando ? '' : 'Testar'}</span>
        </button>
        <label className="item" id="testar-foto">
          <input type="file" accept="image/*" hidden disabled={testando} onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
            setTestando(true); setTesteFoto('Testando a foto…');
            try { const { testarFoto } = await import('../lib/fotos'); setTesteFoto((await testarFoto(f)).join('\n')); }
            catch (er) { setTesteFoto('Erro: ' + String((er as Error)?.message ?? er)); }
            finally { setTestando(false); }
          }} />
          <span className="ico"><Ico n="images" size={20} /></span>
          <div className="m"><div className="t">Testar com uma foto</div><div className="s s2" id="teste-foto" style={{ whiteSpace: 'pre-line' }}>{testeFoto ?? 'Escolha a foto que saiu torta: mostra cada etapa do scanner nela.'}</div></div>
          <span className="dim">{testando ? '' : 'Escolher'}</span>
        </label>
      </div>
      <div className="footnote" id="ver">Papelada · v{__APP_VERSION__}</div>
      <Button kind="link" id="buscar-versao" onClick={async () => {
        const r = await procurarAtualizacao(await navigator.serviceWorker?.getRegistration?.(), toast);
        if (r === 'em-dia') toast('Você já está na versão mais nova');
      }}>Procurar atualização</Button>
    </>
  );
}

/* ================= + : abrir um arquivo e escolher o que fazer ================= */
export function abrirArquivos(files: File[]) {
  const a = acoesPara(files);
  if (a.tipo === 'fotos') { irCom('images', files); return; }
  openSheet(<AbrirSheet files={files} />);
}

function AbrirSheet({ files }: { files: File[] }) {
  const a = acoesPara(files);
  const [meta, setMeta] = useState(fmtSize(files.reduce((s, f) => s + f.size, 0)));
  const [senha, setSenha] = useState(false);
  const thumb = useRef<HTMLSpanElement>(null);
  const [temThumb, setTemThumb] = useState(false);
  useEffect(() => {
    if (a.tipo !== 'pdf') return;
    let vivo = true;
    (async () => { // detalhes: páginas, senha e miniatura (depois que os motores carregam)
      const raw = new Uint8Array(await files[0].arrayBuffer()), st = await encState(raw);
      let pags = 0;
      try { pags = await contarPaginas(raw); } catch { /* sem contagem */ }
      if (!vivo) return;
      setMeta([pags ? paginas(pags) : '', fmtSize(files[0].size), st === 'user' ? 'protegido por senha' : st === 'owner' ? 'com bloqueio' : ''].filter(Boolean).join(' · '));
      if (st !== 'none') setSenha(true);
      else { const c = await miniaturaDe(raw, 46); if (vivo && c && thumb.current) { thumb.current.replaceChildren(c); setTemThumb(true); } }
    })().catch(() => {});
    return () => { vivo = false; };
  }, [files, a.tipo]);
  const ids = senha ? ['unlock' as const, ...a.ferramentas.filter((x) => x !== 'unlock')] : a.ferramentas;
  const dica = a.tipo === 'misto' ? 'Escolha só PDFs ou só fotos.' : a.tipo === 'pdfs' ? 'Vários PDFs: dá pra juntar num só.'
    : senha ? 'Este PDF tem senha. As outras ferramentas pedem a senha na hora.' : 'O que você quer fazer com este arquivo?';
  return (
    <div className="abrir">
      <div className="sfile">
        <span className="thumb" id="sh-thumb">{!temThumb && <Ico n="arquivo" size={22} />}<span className="thumb-c" ref={thumb} /></span>
        <div className="m"><b id="sh-name">{files.length > 1 ? plural(files.length, 'arquivo', 'arquivos') : files[0].name}</b><small id="sh-meta">{meta}</small></div>
      </div>
      <p className="shint" id="sh-hint">{dica}</p>
      <div className="list sacts" id="sh-acts">
        {ids.map((id, i) => (
          <m.button type="button" key={id} className={`item sact${senha && id === 'unlock' ? ' rec' : ''}`} data-id={id} style={{ ['--n' as string]: i }}
            onClick={() => { closeSheet(); irCom(id, files); }}>
            <FerramentaIco id={id} />
            <div className="m"><div className="t">{ferramenta(id).nome}</div>{senha && id === 'unlock' && <div className="s">Recomendado</div>}</div>
            <span className="dim"><Ico n="avancar" size={18} /></span>
          </m.button>
        ))}
      </div>
      <Button kind="link" id="sh-cancel" onClick={closeSheet}>Cancelar</Button>
    </div>
  );
}
