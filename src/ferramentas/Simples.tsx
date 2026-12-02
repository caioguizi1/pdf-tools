/** Ferramentas de um arquivo só: Tirar senha, Colocar senha, Comprimir e PDF para Word. */
import { useState } from 'react';
import { abrirParaEditar, desbloquear, type PdfAberto } from '../lib/abrir';
import { abrirPdf, decryptPdf, encState, fflate, qpdfOp, rasterize, renderPage } from '../lib/motores';
import { baseName, docxFiles, fmtSize, imgParaXML, PAGE_BREAK, paginas, paragraphsFromItems, paragraphXML, sectXML, type Trecho } from '../lib/nucleo';
import { Button, LinhaSwitch, Segmented } from '../ui/Controls';
import { Ico } from '../ui/Ico';
import { ArquivoLinha, Escolher, Progresso, ResultadoCartao, Secao, StatusLinha, TelaFerramenta, useFerramenta, usePedido, type Ferr } from '../ui/Tela';

const infoDe = (o: PdfAberto) => `${paginas(o.pages)} · ${fmtSize(o.file.size)}`;

/** Abre o PDF escolhido para a ferramenta (pede senha se precisar). */
async function abrirNa(f: Ferr, file: File) {
  f.setRes(null); f.setStatus('Abrindo ' + file.name + '…');
  const o = await abrirParaEditar(file);
  f.setStatus(o ? '' : 'Cancelado.');
  return o;
}

/* ================= TIRAR SENHA ================= */
export function TirarSenha({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('unlock');
  const abrir = async (files: File[]) => {
    const file = files[0];
    f.setRes(null); f.setStatus('Verificando ' + file.name + '…');
    const raw = new Uint8Array(await file.arrayBuffer()), st = await encState(raw);
    if (st === 'none') { f.setStatus('Esse PDF não tem senha nem bloqueio. Já dá pra compartilhar como está.', 'ok'); return; }
    const r = st === 'owner' ? await decryptPdf(raw, '') : await desbloquear(file.name, raw);
    if (!r) { f.setStatus('Cancelado.'); return; }
    f.setStatus('');
    f.setRes({ nome: baseName(file.name) + '-sem-senha.pdf', bytes: r.bytes, meta: r.raster ? 'páginas como imagem' : 'senha removida' });
  };
  usePedido(f, abrir);
  return (
    <TelaFerramenta id="unlock" ativa={ativa}>
      <Secao t="Arquivo" dica="Em faturas, a senha costuma ser parte do CPF.">
        <Escolher para="unlock" titulo="Escolher PDF" sub="A senha é pedida em seguida" onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      <StatusLinha f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

/* ================= COLOCAR SENHA ================= */
export function ColocarSenha({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('protect');
  const [arq, setArq] = useState<PdfAberto | null>(null);
  const [pw1, setPw1] = useState(''), [pw2, setPw2] = useState(''), [restringir, setRestringir] = useState(false);
  const abrir = async (files: File[]) => {
    const o = await abrirNa(f, files[0]); if (!o) return;
    setArq(o);
    if (o.unlocked) f.setStatus('A senha antiga foi removida. A nova vai substituí-la.');
    setTimeout(() => document.getElementById('pw1')?.focus(), 60);
  };
  usePedido(f, abrir);
  const proteger = () => f.rodar(async () => {
    if (!arq) return;
    if (pw1 !== pw2) { f.setStatus('As senhas não são iguais.', 'bad'); return; }
    f.setRes(null); f.setStatus('Protegendo…');
    const dono = Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => x.toString(36).padStart(2, '0')).join('');
    const extra = restringir ? ['--modify=none', '--extract=n', '--annotate=n'] : [];
    const r = await qpdfOp(arq.bytes, ['--encrypt', pw1, dono, '256', ...extra, '--', 'in', 'out']);
    if (!r.out) throw new Error('Não consegui proteger este arquivo.');
    f.setStatus('');
    f.setRes({ nome: baseName(arq.name) + '-protegido.pdf', bytes: r.out, meta: 'criptografia AES-256' });
  });
  return (
    <TelaFerramenta id="protect" ativa={ativa} barra={<Button id="go-protect" disabled={!arq || !pw1 || f.ocupado} onClick={proteger}><Ico n="protect" />Proteger PDF</Button>}>
      <Secao t="Arquivo">
        {arq && <div className="list" id="l-protect"><ArquivoLinha nome={arq.name} info={infoDe(arq)} bytes={arq.bytes} /></div>}
        <Escolher para="protect" pequeno={!!arq} titulo={arq ? 'Trocar arquivo' : 'Escolher PDF'} sub={arq ? undefined : 'ou arraste o arquivo aqui'} onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      <Secao t="Senha para abrir">
        <div className="campos">
          <label className="campo"><span>Senha</span><input type="password" id="pw1" className="field" autoComplete="new-password" placeholder="Obrigatória" value={pw1} onChange={(e) => setPw1(e.target.value)} /></label>
          <label className="campo"><span>Confirmar</span><input type="password" id="pw2" className="field" autoComplete="new-password" placeholder="Repita a senha" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        </div>
      </Secao>
      <Secao t="Restrições">
        <div className="list"><LinhaSwitch id="restrict" t="Bloquear edição e cópia" s="Quem abrir não consegue alterar nem copiar o texto." checked={restringir} onChange={setRestringir} /></div>
      </Secao>
      <StatusLinha f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

/* ================= COMPRIMIR ================= */
const DESC_COMP = { leve: 'Reorganiza o arquivo sem perder qualidade. O texto continua selecionável.', forte: 'Reduz bastante, mas cada página vira imagem: o texto deixa de ser selecionável.' };
export function Comprimir({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('compress');
  const [arq, setArq] = useState<PdfAberto | null>(null);
  const [modo, setModo] = useState<'leve' | 'forte'>('leve');
  const abrir = async (files: File[]) => { const o = await abrirNa(f, files[0]); if (o) setArq(o); };
  usePedido(f, abrir);
  const comprimir = () => f.rodar(async () => {
    if (!arq) return;
    f.setRes(null);
    const antes = arq.file.size;
    let out: Uint8Array;
    if (modo === 'leve') {
      f.setStatus('Comprimindo…');
      const r = await qpdfOp(arq.bytes, ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', 'in', 'out']);
      if (!r.out) throw new Error('Não consegui comprimir este arquivo.');
      out = r.out;
    } else {
      const doc = await abrirPdf(arq.bytes);
      out = await rasterize(doc, 1.5, 0.6, (n, t) => { f.setStatus(`Página ${n} de ${t}…`); f.setProg((n - 1) / t); });
      doc.destroy(); f.setProg(null);
    }
    if (out.length >= antes * 0.97) { f.setStatus(modo === 'leve' ? 'Esse arquivo já está otimizado. Tente o nível Forte.' : 'Não deu pra reduzir mais esse arquivo.', 'bad'); return; }
    f.setStatus('');
    f.setRes({ nome: baseName(arq.name) + '-comprimido.pdf', bytes: out, meta: `antes ${fmtSize(antes)}, ${Math.round((1 - out.length / antes) * 100)}% menor` });
  });
  return (
    <TelaFerramenta id="compress" ativa={ativa} barra={<Button id="go-compress" disabled={!arq || f.ocupado} onClick={comprimir}><Ico n="compress" />Comprimir</Button>}>
      <Secao t="Arquivo">
        {arq && <div className="list" id="l-compress"><ArquivoLinha nome={arq.name} info={infoDe(arq)} bytes={arq.bytes} /></div>}
        <Escolher para="compress" pequeno={!!arq} titulo={arq ? 'Trocar arquivo' : 'Escolher PDF'} sub={arq ? undefined : 'ou arraste o arquivo aqui'} onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      <Secao t="Nível" dica={<span id="cmode-d">{DESC_COMP[modo]}</span>}>
        <Segmented label="Nível" data={{ opt: 'cmode' }} value={modo} onChange={setModo} options={[{ v: 'leve', label: 'Leve' }, { v: 'forte', label: 'Forte' }]} />
      </Secao>
      <StatusLinha f={f} />
      <Progresso f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

/* ================= PDF PARA WORD ================= */
const DESC_WORD = { text: 'Dá pra editar e copiar. A formatação fica simples e tabelas viram linhas de texto.', image: 'Cada página entra como imagem no Word. Fica igual ao original, mas não dá pra editar.' };
type PaginaPdf = Awaited<ReturnType<Awaited<ReturnType<typeof abrirPdf>>['getPage']>>;
async function paragrafosDa(page: PaginaPdf) {
  await page.getOperatorList().catch(() => {});
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 }), cache: Record<string, boolean> = {};
  const negrito = (fn: string) => {
    if (fn in cache) return cache[fn];
    let b = false;
    try { const fo = page.commonObjs.get(fn) as { name?: string; loadedName?: string } | undefined; b = /bold|black|heavy|semibold|demi/i.test(fo?.name || fo?.loadedName || ''); } catch { /* fonte sem nome */ }
    const st = tc.styles[fn];
    if (!b && st && /bold/i.test(st.fontFamily || '')) b = true;
    return (cache[fn] = b);
  };
  const itens: Trecho[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str) continue;
    itens.push({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, size: Math.hypot(it.transform[2], it.transform[3]) || 10, bold: negrito(it.fontName) });
  }
  return paragraphsFromItems(itens, vp.width);
}
export function ParaWord({ ativa }: { ativa: boolean }) {
  const f = useFerramenta('word');
  const [arq, setArq] = useState<PdfAberto | null>(null);
  const [modo, setModo] = useState<'text' | 'image'>('text');
  const abrir = async (files: File[]) => { const o = await abrirNa(f, files[0]); if (o) setArq(o); };
  usePedido(f, abrir);
  const converter = () => f.rodar(async () => {
    if (!arq) return;
    f.setRes(null);
    const doc = await abrirPdf(arq.bytes);
    let body = '', chars = 0, primeira: { width: number; height: number } | null = null;
    const imagens: Uint8Array[] = [];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        f.setStatus(`Página ${n} de ${doc.numPages}…`); f.setProg((n - 1) / doc.numPages);
        const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 });
        if (!primeira) primeira = vp;
        if (modo === 'image') {
          const r = await renderPage(doc, n, 2);
          imagens.push(r.jpg);
          const k = Math.min(primeira.width / r.w, primeira.height / r.h);
          body += imgParaXML(n - 1, r.w * k - 1, r.h * k - 1, n > 1);
        } else {
          if (n > 1) body += PAGE_BREAK;
          for (const p of await paragrafosDa(page)) { chars += p.runs.reduce((s, r) => s + r.t.trim().length, 0); body += paragraphXML(p); }
        }
      }
      const { zipSync } = await fflate();
      const bytes = zipSync(docxFiles(body || '<w:p/>', sectXML(primeira!.width, primeira!.height, modo === 'image' ? 0 : 1000), imagens), { level: 6 });
      const escaneado = modo === 'text' && chars < 10;
      f.setStatus(escaneado ? 'Esse PDF parece ser escaneado (sem texto). Use o formato "Visual idêntico".' : '', escaneado ? 'bad' : undefined);
      f.setRes({ nome: baseName(arq.name) + '.docx', bytes, meta: modo === 'image' ? 'visual idêntico' : 'texto editável' });
    } finally { doc.destroy(); f.setProg(null); }
  });
  return (
    <TelaFerramenta id="word" ativa={ativa} barra={<Button id="go-word" disabled={!arq || f.ocupado} onClick={converter}><Ico n="word" />Converter</Button>}>
      <Secao t="Arquivo">
        {arq && <div className="list" id="l-word"><ArquivoLinha nome={arq.name} info={infoDe(arq)} bytes={arq.bytes} /></div>}
        <Escolher para="word" pequeno={!!arq} titulo={arq ? 'Trocar arquivo' : 'Escolher PDF'} sub={arq ? undefined : 'ou arraste o arquivo aqui'} onFiles={(fs) => f.rodar(() => abrir(fs))} />
      </Secao>
      <Secao t="Formato" dica={<span id="wmode-d">{DESC_WORD[modo]}</span>}>
        <Segmented label="Formato" data={{ opt: 'wmode' }} value={modo} onChange={setModo} options={[{ v: 'text', label: 'Texto editável' }, { v: 'image', label: 'Visual idêntico' }]} />
      </Secao>
      <StatusLinha f={f} />
      <Progresso f={f} />
      <ResultadoCartao f={f} />
    </TelaFerramenta>
  );
}

