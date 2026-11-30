'use strict';
{
const VERSAO = '4.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const enc = new TextEncoder();
const fmtSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
const baseName = n => n.replace(/\.pdf$/i, '').replace(/\.[a-z0-9]{2,5}$/i, '');
const cleanName = (v, def) => (v.trim() || def).replace(/[\\/:*?"<>|]/g, '-').replace(/\.pdf$/i, '');
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const icon = id => '<svg class="ic"><use href="#i-' + id + '"/></svg>';
const store = {
  get(k, d){ try{ return localStorage.getItem(k) || d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, v); }catch(e){} }
};

/* ================= aparência ================= */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyLook(){
  const t = store.get('pdf.tema', 'auto');
  const dark = t === 'escuro' || (t === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.icons = store.get('pdf.icones', 'pro');
  $('meta[name=theme-color]').content = dark ? '#000000' : '#f2f2f7';
  $$('[data-set]').forEach(seg => { const v = store.get(seg.dataset.set, seg.dataset.set === 'pdf.tema' ? 'auto' : 'pro');
    $$('button', seg).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); });
}
if (mq.addEventListener) mq.addEventListener('change', applyLook); else if (mq.addListener) mq.addListener(applyLook);
$$('[data-set]').forEach(seg => seg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; store.set(seg.dataset.set, b.dataset.v); applyLook(); }));
applyLook();
$('#ver').textContent = 'Versão ' + VERSAO;

/* opções segmentadas das ferramentas */
const opts = {};
const optDesc = {
  cmode: { leve: 'Reorganiza o arquivo sem perder qualidade. O texto continua selecionável.', forte: 'Reduz bastante, mas cada página vira imagem: o texto deixa de ser selecionável.' },
  wmode: { text: 'Dá pra editar e copiar. A formatação fica simples e tabelas viram linhas de texto.', image: 'Cada página entra como imagem no Word. Fica igual ao original, mas não dá pra editar.' }
};
$$('[data-opt]').forEach(seg => {
  const k = seg.dataset.opt; opts[k] = ($('[aria-pressed=true]', seg) || $('button', seg)).dataset.v;
  seg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; opts[k] = b.dataset.v;
    $$('button', seg).forEach(x => x.setAttribute('aria-pressed', x === b));
    if (optDesc[k]) $('#' + k + '-d').textContent = optDesc[k][b.dataset.v]; });
});

/* ================= navegação ================= */
const TITLES = { home: '', unlock: 'Tirar senha', protect: 'Colocar senha', merge: 'Juntar PDFs', organize: 'Organizar páginas', compress: 'Comprimir', word: 'PDF para Word', images: 'Fotos para PDF', watermark: 'Marca d\'água', settings: 'Ajustes' };
let navigated = false;
function route(){
  const h = location.hash.slice(1); const id = h in TITLES ? h : 'home';
  $$('.view').forEach(v => { v.hidden = v.id !== 'v-' + id; });
  $('#back').hidden = id === 'home'; $('#gear').hidden = id !== 'home';
  $('#navtitle').textContent = TITLES[id];
  window.scrollTo(0, 0); onScroll();
}
addEventListener('hashchange', route);
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a) navigated = true; });
$('#gear').addEventListener('click', () => { navigated = true; location.hash = 'settings'; });
$('#back').addEventListener('click', () => { if (navigated) history.back(); else { history.replaceState(null, '', location.pathname); route(); } });
const onScroll = () => $('#nav').classList.toggle('line', scrollY > 4);
addEventListener('scroll', onScroll, { passive: true });
route();

/* ================= status, progresso, resultado ================= */
const setStatus = (id, msg, cls) => { const el = $('#s-' + id); el.textContent = msg || ''; el.className = 'status' + (cls ? ' ' + cls : ''); };
function progress(id, frac){ const p = $('#p-' + id); if (!p) return; if (frac == null){ p.hidden = true; return; } p.hidden = false; $('i', p).style.width = Math.round(frac * 100) + '%'; }
const mimeOf = n => /\.pdf$/i.test(n) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const touch = matchMedia('(pointer: coarse)').matches;
function canShare(name, bytes){ try{ return !!(navigator.canShare && navigator.canShare({ files: [new File([bytes], name, { type: mimeOf(name) })] })); }catch(e){ return false; } }
async function share(name, bytes, id){
  try{ await navigator.share({ files: [new File([bytes], name, { type: mimeOf(name) })] }); }
  catch(e){ if (e && e.name !== 'AbortError') setStatus(id, 'Não deu pra compartilhar. Tente Baixar.', 'bad'); }
}
function download(name, bytes){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mimeOf(name) })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function showResult(id, name, bytes, meta){
  const r = $('#r-' + id), sh = canShare(name, bytes);
  r.innerHTML = '<div class="head"><span class="okc">' + icon('check') + '</span><span class="tx"><div class="nm"></div><div class="meta"></div></span></div><div class="acts"></div>';
  $('.nm', r).textContent = name; $('.meta', r).textContent = meta ? fmtSize(bytes.length) + ' · ' + meta : fmtSize(bytes.length);
  const acts = $('.acts', r);
  const add = (label, ic, fn) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = icon(ic); b.append(label); b.addEventListener('click', fn); acts.appendChild(b); };
  if (sh && touch){ add('Salvar ou enviar', 'share', () => share(name, bytes, id)); add('Baixar', 'download', () => download(name, bytes)); }
  else { add('Baixar', 'download', () => download(name, bytes)); if (sh) add('Compartilhar', 'share', () => share(name, bytes, id)); }
  r.hidden = false;
  setTimeout(() => r.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }), 50);
}
const hideResult = id => { $('#r-' + id).hidden = true; };

/* ================= diálogo de senha ================= */
function askPassword(fileName, wrong){
  return new Promise(res => {
    $('#dlg-t').textContent = wrong ? 'Senha incorreta' : 'Este PDF tem senha';
    const p = $('#dlg-p'); p.textContent = wrong ? 'Confira e tente de novo.' : fileName; p.className = wrong ? 'bad' : '';
    const pw = $('#dlg-pw'); pw.value = ''; $('#ov').hidden = false; setTimeout(() => pw.focus(), 40);
    const done = v => { $('#ov').hidden = true; $('#dlg').onsubmit = null; $('#dlg-cancel').onclick = null; res(v); };
    $('#dlg').onsubmit = e => { e.preventDefault(); done(pw.value); };
    $('#dlg-cancel').onclick = () => done(null);
  });
}

/* ================= motores ================= */
let pdfjsOK = false;
try{ pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; pdfjsOK = true; }catch(e){}
const openPdfJs = (bytes, password) => pdfjsLib.getDocument({ data: bytes.slice(0), password: password || undefined, isEvalSupported: false }).promise;

/* qpdf (WebAssembly): escreve erros no console; capturamos para entender o que houve */
let qpdfPromise = null, qErr = '', qcap = false;
{ const ce = console.error.bind(console), cw = console.warn.bind(console);
  console.error = (...a) => { if (qcap) qErr += a.join(' ') + '\n'; else ce(...a); };
  console.warn = (...a) => { if (qcap) qErr += a.join(' ') + '\n'; else cw(...a); }; }
function getQpdf(){
  if (!qpdfPromise){
    if (typeof Module !== 'function') return Promise.reject(new Error('qpdf indisponível'));
    qpdfPromise = Module({ locateFile: () => 'vendor/qpdf.wasm', print(){}, printErr(){} });
    qpdfPromise.catch(() => { qpdfPromise = null; });
  }
  return qpdfPromise;
}
function qrun(q, args){ qErr = ''; qcap = true;
  try{ return q.callMain(args); }catch(e){ return typeof e === 'number' ? e : (e && e.status != null ? e.status : 2); } finally{ qcap = false; } }
const qrm = (q, ...f) => f.forEach(p => { try{ q.FS.unlink(p); }catch(e){} });
async function qpdfOp(bytes, args){
  const q = await getQpdf(); q.FS.writeFile('/i.pdf', bytes);
  const rc = qrun(q, [...args.slice(0, -2), '/i.pdf', '/o.pdf']);
  let out = null; if (rc === 0 || rc === 3){ try{ out = q.FS.readFile('/o.pdf'); }catch(e){} }
  qrm(q, '/i.pdf', '/o.pdf'); return { rc, out, err: qErr };
}

/* 'none' | 'owner' (só restrições) | 'user' (pede senha) */
async function encState(bytes){
  try{
    const q = await getQpdf(); q.FS.writeFile('/c.pdf', bytes);
    const rc = qrun(q, ['--requires-password', '/c.pdf']); qrm(q, '/c.pdf');
    if (rc === 0 || /password/i.test(qErr)) return 'user';
    return rc === 3 ? 'owner' : 'none';
  }catch(e){
    try{ await PDFLib.PDFDocument.load(bytes); return 'none'; }catch(err){ return 'user'; }
  }
}
async function decryptPdf(bytes, password){
  let q = null; try{ q = await getQpdf(); }catch(e){}
  if (q){
    const r = await qpdfOp(bytes, ['--password=' + password, '--decrypt', 'in', 'out']);
    if (r.out) return { bytes: r.out, raster: false };
    if (/password/i.test(r.err)){ const e = new Error('senha'); e.badPassword = true; throw e; }
    throw new Error('Não consegui abrir este PDF.');
  }
  let doc; try{ doc = await openPdfJs(bytes, password); }
  catch(e){ if (e && e.name === 'PasswordException'){ const er = new Error('senha'); er.badPassword = true; throw er; } throw e; }
  return { bytes: await rasterize(doc, 2, 0.88), raster: true };
}
async function renderPage(doc, n, scale, quality){
  const page = await doc.getPage(n);
  const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality || 0.88));
  c.width = c.height = 0;
  return { jpg: new Uint8Array(await blob.arrayBuffer()), w: vp1.width, h: vp1.height };
}
async function rasterize(doc, scale, quality, onPage){
  const out = await PDFLib.PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++){
    if (onPage) onPage(i, doc.numPages);
    const r = await renderPage(doc, i, scale, quality);
    const img = await out.embedJpg(r.jpg); out.addPage([r.w, r.h]).drawImage(img, { x: 0, y: 0, width: r.w, height: r.h });
  }
  return out.save();
}
async function thumbInto(el, doc, n, cssW){
  try{
    const page = await doc.getPage(n); const vp1 = page.getViewport({ scale: 1 });
    const dpr = Math.min(2, devicePixelRatio || 1), vp = page.getViewport({ scale: cssW * dpr / vp1.width });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    el.innerHTML = ''; el.appendChild(c); return c;
  }catch(e){ return null; }
}

function pickDone(id){ const p = $('.pick[data-for=' + id + ']'); if (!p || p.classList.contains('small')) return; p.classList.add('small'); $('b', p).textContent = 'Trocar arquivo'; $('use', p).setAttribute('href', '#i-file'); p.style.marginTop = '10px'; }
/* abre um PDF pronto para editar: pede a senha se precisar e devolve sem criptografia */
async function openForEdit(file, id){
  setStatus(id, 'Abrindo ' + file.name + '…');
  const raw = new Uint8Array(await file.arrayBuffer());
  const st = await encState(raw);
  let bytes = raw, unlocked = false;
  if (st === 'owner'){ bytes = (await decryptPdf(raw, '')).bytes; unlocked = true; }
  if (st === 'user'){
    let wrong = false;
    for (;;){
      const pw = await askPassword(file.name, wrong);
      if (pw === null){ setStatus(id, 'Cancelado.'); return null; }
      try{ bytes = (await decryptPdf(raw, pw)).bytes; unlocked = true; break; }
      catch(e){ if (e.badPassword){ wrong = true; continue; } throw e; }
    }
  }
  let pages = 0; try{ pages = (await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount(); }catch(e){ throw new Error('Este arquivo não parece ser um PDF válido.'); }
  setStatus(id, '');
  return { file, name: file.name, bytes, pages, st, unlocked };
}

/* escolher / arrastar arquivo */
const handlers = {};
$$('.pick').forEach(p => {
  const id = p.dataset.for, inp = $('input', p);
  inp.addEventListener('change', () => { const f = [...inp.files]; inp.value = ''; if (f.length) run(id, () => handlers[id](f)); });
  p.addEventListener('dragover', e => { e.preventDefault(); p.classList.add('over'); });
  p.addEventListener('dragleave', () => p.classList.remove('over'));
  p.addEventListener('drop', e => { e.preventDefault(); p.classList.remove('over');
    const img = inp.accept.startsWith('image');
    let f = [...e.dataTransfer.files].filter(x => img ? /^image\//.test(x.type) : (/pdf$/i.test(x.type) || /\.pdf$/i.test(x.name)));
    if (!inp.multiple) f = f.slice(0, 1); if (f.length) run(id, () => handlers[id](f)); });
});
async function run(id, fn){
  try{ await fn(); }
  catch(e){ console.error(e); progress(id, null); setStatus(id, e && e.message && !/^[A-Z][a-zA-Z]+Error/.test(e.message) ? e.message : 'Algo deu errado com este arquivo.', 'bad'); }
}
function fileRow(name, info, thumbHTML, buttons){
  const d = document.createElement('div'); d.className = 'row plain file';
  d.innerHTML = '<span class="thumb">' + (thumbHTML || icon('file')) + '</span><span class="tx"><div class="tt"></div><div class="ds"></div></span>' + (buttons || '');
  $('.tt', d).textContent = name; $('.ds', d).textContent = info; return d;
}
async function firstThumb(row, bytes){ if (!pdfjsOK) return; try{ const doc = await openPdfJs(bytes); await thumbInto($('.thumb', row), doc, 1, 34); doc.destroy(); }catch(e){} }

/* ================= TIRAR SENHA ================= */
handlers.unlock = async files => {
  const f = files[0]; hideResult('unlock'); setStatus('unlock', 'Verificando ' + f.name + '…');
  const raw = new Uint8Array(await f.arrayBuffer()); const st = await encState(raw);
  if (st === 'none'){ setStatus('unlock', 'Esse PDF não tem senha nem bloqueio. Já dá pra compartilhar como está.', 'ok'); return; }
  let r;
  if (st === 'owner') r = await decryptPdf(raw, '');
  else {
    let wrong = false;
    for (;;){
      const pw = await askPassword(f.name, wrong);
      if (pw === null){ setStatus('unlock', 'Cancelado.'); return; }
      try{ r = await decryptPdf(raw, pw); break; }catch(e){ if (e.badPassword){ wrong = true; continue; } throw e; }
    }
  }
  setStatus('unlock', '');
  showResult('unlock', baseName(f.name) + '-sem-senha.pdf', r.bytes, r.raster ? 'páginas como imagem' : 'senha removida');
};

/* ================= COLOCAR SENHA ================= */
let pFile = null;
const checkProtect = () => { $('#go-protect').disabled = !pFile || !$('#pw1').value; };
handlers.protect = async files => {
  hideResult('protect'); const o = await openForEdit(files[0], 'protect'); if (!o) return; pFile = o;
  const l = $('#l-protect'); l.innerHTML = ''; const row = fileRow(o.name, plural(o.pages, 'página', 'páginas') + ' · ' + fmtSize(o.file.size)); l.appendChild(row); firstThumb(row, o.bytes);
  if (o.unlocked) setStatus('protect', 'A senha antiga foi removida. A nova vai substituí-la.');
  pickDone('protect'); checkProtect(); $('#pw1').focus();
};
['#pw1', '#pw2'].forEach(s => $(s).addEventListener('input', checkProtect));
$('#go-protect').addEventListener('click', () => run('protect', async () => {
  const a = $('#pw1').value, b = $('#pw2').value;
  if (a !== b){ setStatus('protect', 'As senhas não são iguais.', 'bad'); return; }
  hideResult('protect'); setStatus('protect', 'Protegendo…');
  const owner = Array.from(crypto.getRandomValues(new Uint8Array(18)), x => x.toString(36).padStart(2, '0')).join('');
  const extra = $('#restrict').checked ? ['--modify=none', '--extract=n', '--annotate=n'] : [];
  const r = await qpdfOp(pFile.bytes, ['--encrypt', a, owner, '256', ...extra, '--', 'in', 'out']);
  if (!r.out) throw new Error('Não consegui proteger este arquivo.');
  setStatus('protect', '');
  showResult('protect', baseName(pFile.name) + '-protegido.pdf', r.out, 'criptografia AES-256');
}));

/* ================= JUNTAR ================= */
const mList = [];
function renderMerge(){
  const l = $('#l-merge'); l.innerHTML = '';
  mList.forEach((m, i) => {
    const row = fileRow(m.name, plural(m.pages, 'página', 'páginas') + ' · ' + fmtSize(m.file.size), m.thumb ? '' : null,
      '<button class="mini" data-a="up" aria-label="Subir"' + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
      '<button class="mini" data-a="down" aria-label="Descer"' + (i === mList.length - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
      '<button class="mini x" data-a="rm" aria-label="Remover">' + icon('x') + '</button>');
    row.dataset.i = i;
    if (m.thumb){ const t = $('.thumb', row); t.innerHTML = ''; t.appendChild(m.thumb); }
    l.appendChild(row);
  });
  l.hidden = !mList.length; $('#e-merge').hidden = mList.length >= 2;
  $('#e-merge').textContent = mList.length === 1 ? 'Adicione pelo menos mais um.' : 'Adicione dois ou mais PDFs.';
  $('#go-merge').disabled = mList.length < 2;
  const total = mList.reduce((s, m) => s + m.pages, 0);
  $('#go-merge').textContent = mList.length >= 2 ? 'Juntar ' + plural(total, 'página', 'páginas') : 'Juntar';
}
$('#l-merge').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const i = +b.closest('.row').dataset.i;
  if (b.dataset.a === 'up' && i > 0) [mList[i - 1], mList[i]] = [mList[i], mList[i - 1]];
  if (b.dataset.a === 'down' && i < mList.length - 1) [mList[i + 1], mList[i]] = [mList[i], mList[i + 1]];
  if (b.dataset.a === 'rm') mList.splice(i, 1);
  hideResult('merge'); renderMerge();
});
handlers.merge = async files => {
  hideResult('merge');
  for (const f of files){
    const o = await openForEdit(f, 'merge'); if (!o) continue;
    const holder = document.createElement('div');
    if (pdfjsOK){ try{ const doc = await openPdfJs(o.bytes); o.thumb = await thumbInto(holder, doc, 1, 34); doc.destroy(); }catch(e){} }
    mList.push(o);
  }
  renderMerge();
};
renderMerge();
$('#go-merge').addEventListener('click', () => run('merge', async () => {
  const btn = $('#go-merge'); btn.disabled = true; hideResult('merge'); setStatus('merge', 'Juntando…');
  try{
    const out = await PDFLib.PDFDocument.create();
    for (const m of mList){ const src = await PDFLib.PDFDocument.load(m.bytes, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
    const bytes = await out.save(); setStatus('merge', '');
    showResult('merge', cleanName($('#name-merge').value, 'documentos-unidos') + '.pdf', bytes, plural(out.getPageCount(), 'página', 'páginas'));
  } finally { btn.disabled = mList.length < 2; }
}));

/* ================= ORGANIZAR ================= */
let org = null; // { o, doc, pages:[{i, rot, base, canvas}], sel:Set }
function orgSelected(){ return org.pages.filter(p => org.sel.has(p)); }
function renderOrg(){
  const g = $('#org-grid'); g.innerHTML = '';
  org.pages.forEach((p, k) => {
    const b = document.createElement('button'); b.className = 'th'; b.type = 'button'; b.setAttribute('aria-pressed', org.sel.has(p)); b.setAttribute('aria-label', 'Página ' + (k + 1));
    b.innerHTML = '<span class="pg"><span class="ck">' + icon('check') + '</span></span><span class="num">' + (k + 1) + '</span>';
    if (p.canvas){ const r = ((p.rot % 360) + 360) % 360; p.canvas.style.transform = 'rotate(' + r + 'deg)' + (r % 180 ? ' scale(.75)' : ''); $('.pg', b).prepend(p.canvas); }
    b.addEventListener('click', () => { org.sel.has(p) ? org.sel.delete(p) : org.sel.add(p); updateOrgTools(); b.setAttribute('aria-pressed', org.sel.has(p)); });
    g.appendChild(b);
  });
  updateOrgTools();
}
function updateOrgTools(){
  const n = org.sel.size, all = n === org.pages.length && n > 0;
  $('#o-all-t').textContent = all ? 'Nenhuma' : 'Todas';
  $('#o-del').disabled = n === 0 || n === org.pages.length;
  const one = n === 1 ? org.pages.indexOf(orgSelected()[0]) : -1;
  $('#o-left').disabled = one <= 0; $('#o-right').disabled = one < 0 || one >= org.pages.length - 1;
  $('#o-rot').lastChild.textContent = n ? 'Girar' : 'Girar todas';
  $('#go-extract').disabled = n === 0;
  $('#go-extract').textContent = n ? 'Extrair ' + plural(n, 'página selecionada', 'páginas selecionadas') : 'Extrair selecionadas';
  $('#org-head').textContent = plural(org.pages.length, 'página', 'páginas') + (n ? ' · ' + n + (n === 1 ? ' selecionada' : ' selecionadas') : '');
  hideResult('organize');
}
handlers.organize = async files => {
  hideResult('organize'); const o = await openForEdit(files[0], 'organize'); if (!o) return;
  if (!pdfjsOK) throw new Error('O leitor de PDF não carregou.');
  if (org && org.doc) org.doc.destroy();
  const doc = await openPdfJs(o.bytes);
  const src = await PDFLib.PDFDocument.load(o.bytes, { ignoreEncryption: true });
  org = { o, doc, sel: new Set(), pages: src.getPages().map((pg, i) => ({ i, rot: 0, base: pg.getRotation().angle || 0, canvas: null })) };
  $('#org-pick').hidden = true; $('#org-work').hidden = false; renderOrg();
  for (const p of org.pages){
    if (!org || org.doc !== doc) return;
    const holder = document.createElement('div'); p.canvas = await thumbInto(holder, doc, p.i + 1, 110);
    const btn = $$('#org-grid .th')[org.pages.indexOf(p)];
    if (btn && p.canvas){ const r = p.rot % 360; p.canvas.style.transform = 'rotate(' + r + 'deg)' + (r % 180 ? ' scale(.75)' : ''); $('.pg', btn).prepend(p.canvas); }
  }
};
$('#o-all').addEventListener('click', () => { if (org.sel.size === org.pages.length) org.sel.clear(); else org.pages.forEach(p => org.sel.add(p)); renderOrg(); });
$('#o-rot').addEventListener('click', () => { (org.sel.size ? orgSelected() : org.pages).forEach(p => { p.rot += 90; }); renderOrg(); });
$('#o-del').addEventListener('click', () => { org.pages = org.pages.filter(p => !org.sel.has(p)); org.sel.clear(); renderOrg(); });
const moveSel = d => { const p = orgSelected()[0], i = org.pages.indexOf(p), j = i + d; if (j < 0 || j >= org.pages.length) return; [org.pages[i], org.pages[j]] = [org.pages[j], org.pages[i]]; renderOrg(); };
$('#o-left').addEventListener('click', () => moveSel(-1));
$('#o-right').addEventListener('click', () => moveSel(1));
$('#org-reset').addEventListener('click', () => { if (org && org.doc) org.doc.destroy(); org = null; $('#org-work').hidden = true; $('#org-pick').hidden = false; $('#org-head').textContent = 'Arquivo'; hideResult('organize'); setStatus('organize', ''); });
async function buildOrg(list){
  const src = await PDFLib.PDFDocument.load(org.o.bytes, { ignoreEncryption: true });
  const out = await PDFLib.PDFDocument.create();
  const copied = await out.copyPages(src, list.map(p => p.i));
  copied.forEach((pg, k) => { pg.setRotation(PDFLib.degrees((((list[k].base + list[k].rot) % 360) + 360) % 360)); out.addPage(pg); });
  return out.save();
}
$('#go-org').addEventListener('click', () => run('organize', async () => {
  setStatus('organize', 'Salvando…'); const bytes = await buildOrg(org.pages); setStatus('organize', '');
  showResult('organize', baseName(org.o.name) + '-organizado.pdf', bytes, plural(org.pages.length, 'página', 'páginas'));
}));
$('#go-extract').addEventListener('click', () => run('organize', async () => {
  const list = orgSelected(); setStatus('organize', 'Extraindo…'); const bytes = await buildOrg(list); setStatus('organize', '');
  showResult('organize', baseName(org.o.name) + '-paginas.pdf', bytes, plural(list.length, 'página', 'páginas'));
}));

/* ================= COMPRIMIR ================= */
let cFile = null;
handlers.compress = async files => {
  hideResult('compress'); const o = await openForEdit(files[0], 'compress'); if (!o) return; cFile = o;
  const l = $('#l-compress'); l.innerHTML = ''; const row = fileRow(o.name, plural(o.pages, 'página', 'páginas') + ' · ' + fmtSize(o.file.size)); l.appendChild(row); firstThumb(row, o.bytes);
  $('#go-compress').disabled = false; pickDone('compress');
};
$('#go-compress').addEventListener('click', () => run('compress', async () => {
  const btn = $('#go-compress'); btn.disabled = true; hideResult('compress');
  try{
    const before = cFile.file.size; let out;
    if (opts.cmode === 'leve'){
      setStatus('compress', 'Comprimindo…');
      const r = await qpdfOp(cFile.bytes, ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', 'in', 'out']);
      if (!r.out) throw new Error('Não consegui comprimir este arquivo.');
      out = r.out;
    } else {
      const doc = await openPdfJs(cFile.bytes);
      out = await rasterize(doc, 1.5, 0.6, (n, t) => { setStatus('compress', 'Página ' + n + ' de ' + t + '…'); progress('compress', (n - 1) / t); });
      doc.destroy(); progress('compress', null);
    }
    if (out.length >= before * 0.97){
      setStatus('compress', opts.cmode === 'leve' ? 'Esse arquivo já está otimizado. Tente o nível Forte.' : 'Não deu pra reduzir mais esse arquivo.', 'bad');
      return;
    }
    const pct = Math.round((1 - out.length / before) * 100);
    setStatus('compress', '');
    showResult('compress', baseName(cFile.name) + '-comprimido.pdf', out, 'antes ' + fmtSize(before) + ', ' + pct + '% menor');
  } finally { btn.disabled = !cFile; }
}));

/* ================= PDF PARA WORD ================= */
let wFile = null;
handlers.word = async files => {
  hideResult('word'); const o = await openForEdit(files[0], 'word'); if (!o) return; wFile = o;
  const l = $('#l-word'); l.innerHTML = ''; const row = fileRow(o.name, plural(o.pages, 'página', 'páginas') + ' · ' + fmtSize(o.file.size)); l.appendChild(row); firstThumb(row, o.bytes);
  $('#go-word').disabled = false; pickDone('word');
};
const xesc = s => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const runXML = (t, sz, b) => '<w:r><w:rPr>' + (b ? '<w:b/>' : '') + '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr><w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>';
async function pageToParagraphs(page){
  await page.getOperatorList().catch(() => {});
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 }), fb = {};
  const isBold = fn => { if (fn in fb) return fb[fn]; let b = false;
    try{ const fo = page.commonObjs.get(fn); b = /bold|black|heavy|semibold|demi/i.test((fo && (fo.name || fo.loadedName)) || ''); }catch(e){}
    const st = tc.styles[fn]; if (!b && st && /bold/i.test(st.fontFamily || '')) b = true; return fb[fn] = b; };
  const items = tc.items.filter(it => it.str).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, size: Math.hypot(it.transform[2], it.transform[3]) || 10, bold: isBold(it.fontName) }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items){ const L = lines[lines.length - 1];
    if (L && Math.abs(L.y - it.y) < Math.max(L.size, it.size) * 0.45){ L.items.push(it); L.size = Math.max(L.size, it.size); }
    else lines.push({ y: it.y, size: it.size, items: [it] }); }
  let minX = Infinity, maxX = 0;
  lines.forEach(L => { L.items.sort((a, b) => a.x - b.x); L.x0 = L.items[0].x; const z = L.items[L.items.length - 1]; L.x1 = z.x + z.w; minX = Math.min(minX, L.x0); maxX = Math.max(maxX, L.x1); });
  const right = Math.max(maxX, vp.width - minX), paras = [];
  lines.forEach((L, i) => {
    const runs = []; let prev = null;
    for (const it of L.items){ let s = it.s;
      if (prev){ const gap = it.x - (prev.x + prev.w);
        if (gap > it.size * 1.2) s = '\t' + s.replace(/^\s+/, '');
        else if (gap > it.size * 0.18 && !/\s$/.test(prev.s) && !/^\s/.test(s)) s = ' ' + s; }
      const sz = Math.max(12, Math.min(96, Math.round(it.size * 2))), r = runs[runs.length - 1];
      if (r && r.sz === sz && r.bold === it.bold) r.t += s; else runs.push({ t: s, sz, bold: it.bold });
      prev = it; }
    const P = paras[paras.length - 1], PL = i ? lines[i - 1] : null, gapY = PL ? PL.y - L.y : 0;
    const wrapped = PL && PL.x1 > right - (right - minX) * 0.12 && gapY < PL.size * 1.7 && Math.abs(PL.size - L.size) < 1 && !PL.items.some(x => /\t/.test(x.s));
    if (P && wrapped){ const z = P.runs[P.runs.length - 1]; if (!/[\s-]$/.test(z.t)) z.t += ' '; P.runs.push(...runs); }
    else paras.push({ runs, before: PL ? Math.max(0, Math.round((gapY - L.size * 1.25) * 20)) : 0, indent: Math.max(0, Math.round((L.x0 - minX) * 20)) });
  });
  return paras;
}
const TABS = (() => { let t = ''; for (let i = 1; i <= 12; i++) t += '<w:tab w:val="left" w:pos="' + i * 900 + '"/>'; return '<w:tabs>' + t + '</w:tabs>'; })();
function buildDocx(body, sect, images){
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = {
    '[Content_Types].xml': enc.encode(X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': enc.encode(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
    'word/styles.xml': enc.encode(X + '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'),
    'word/document.xml': enc.encode(X + '<w:document ' + NS + '><w:body>' + body + sect + '</w:body></w:document>')
  };
  let rels = '<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
  images.forEach((img, i) => { files['word/media/p' + (i + 1) + '.jpeg'] = [img, { level: 0 }]; rels += '<Relationship Id="rIdI' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p' + (i + 1) + '.jpeg"/>'; });
  files['word/_rels/document.xml.rels'] = enc.encode(X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>');
  return fflate.zipSync(files, { level: 6 });
}
const sectXML = (wPt, hPt, m) => { const w = Math.round(wPt * 20), h = Math.round(hPt * 20);
  return '<w:sectPr><w:pgSz w:w="' + w + '" w:h="' + h + '"' + (w > h ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'; };
function imgParaXML(i, wPt, hPt, br){
  const cx = Math.round(wPt * 12700), cy = Math.round(hPt * 12700), id = i + 1;
  return '<w:p>' + (br ? '<w:r><w:br w:type="page"/></w:r>' : '') + '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + id + '" name="Pagina ' + id + '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="p' + id + '.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdI' + id + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}
$('#go-word').addEventListener('click', () => run('word', async () => {
  const btn = $('#go-word'); btn.disabled = true; hideResult('word');
  try{
    if (!pdfjsOK) throw new Error('O leitor de PDF não carregou.');
    const doc = await openPdfJs(wFile.bytes), mode = opts.wmode;
    let body = '', images = [], first = null, chars = 0;
    for (let n = 1; n <= doc.numPages; n++){
      setStatus('word', 'Página ' + n + ' de ' + doc.numPages + '…'); progress('word', (n - 1) / doc.numPages);
      const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }); if (!first) first = vp;
      if (mode === 'image'){
        const r = await renderPage(doc, n, 2); images.push(r.jpg);
        const k = Math.min(first.width / r.w, first.height / r.h); body += imgParaXML(n - 1, r.w * k - 1, r.h * k - 1, n > 1);
      } else {
        if (n > 1) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
        for (const p of await pageToParagraphs(page)){
          chars += p.runs.reduce((s, r) => s + r.t.trim().length, 0);
          body += '<w:p><w:pPr>' + TABS + '<w:spacing w:before="' + Math.min(p.before, 1200) + '" w:after="0"/>' + (p.indent > 60 ? '<w:ind w:left="' + Math.min(p.indent, 8000) + '"/>' : '') + '</w:pPr>' + p.runs.map(r => runXML(r.t, r.sz, r.bold)).join('') + '</w:p>';
        }
      }
    }
    const bytes = buildDocx(body || '<w:p/>', sectXML(first.width, first.height, mode === 'image' ? 0 : 1000), images);
    doc.destroy(); progress('word', null);
    setStatus('word', mode === 'text' && chars < 10 ? 'Esse PDF parece ser escaneado (sem texto). Use o formato "Visual idêntico".' : '', mode === 'text' && chars < 10 ? 'bad' : '');
    showResult('word', baseName(wFile.name) + '.docx', bytes, mode === 'image' ? 'visual idêntico' : 'texto editável');
  } finally { btn.disabled = !wFile; progress('word', null); }
}));

/* ================= FOTOS PARA PDF ================= */
const iList = [];
optDesc.ifilter = { original: 'Mantém as cores da foto como estão.', cor: 'Clareia o fundo do papel e reforça o texto, como num scanner.', pb: 'Tons de cinza com bastante contraste. Ótimo para texto.' };
async function decodeImage(file){
  try{ return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch(e){
    const url = URL.createObjectURL(file);
    try{ const img = new Image(); img.src = url; await img.decode(); return img; }
    finally{ setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}
function drawRotated(src, rot, cap){
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight, k = Math.min(1, cap / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
  const c = document.createElement('canvas'); c.width = sw; c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.translate(sw / 2, sh / 2); ctx.rotate(rot * Math.PI / 180); ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}
function refreshThumb(it){ it.thumb = Scan.warp(it.prev, it.quad, 140, opts.ifilter); }
const cropLabel = it => Scan.isFull(it.quad) ? 'Foto inteira' : it.edited ? 'Ajustado' : 'Automático';
function renderImages(){
  const l = $('#l-images'); l.innerHTML = '';
  iList.forEach((m, i) => {
    const row = fileRow(m.name, '', '',
      '<button class="mini" data-a="up" aria-label="Subir"' + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
      '<button class="mini" data-a="down" aria-label="Descer"' + (i === iList.length - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
      '<button class="mini x" data-a="rm" aria-label="Remover">' + icon('x') + '</button>');
    row.classList.add('tap'); row.dataset.i = i; row.setAttribute('role', 'button'); row.tabIndex = 0;
    $('.tt', row).textContent = 'Página ' + (i + 1);
    const ds = $('.ds', row); ds.innerHTML = '<span class="badge">' + icon('crop') + '<span></span></span>'; $('.badge span', ds).textContent = cropLabel(m);
    const t = $('.thumb', row); t.innerHTML = ''; if (m.thumb) t.appendChild(m.thumb);
    l.appendChild(row);
  });
  l.hidden = !iList.length; $('#e-images').hidden = iList.length > 0; $('#h-images').hidden = !iList.length;
  $('#go-images').disabled = !iList.length;
  $('#go-images').textContent = iList.length ? 'Criar PDF com ' + plural(iList.length, 'página', 'páginas') : 'Criar PDF';
}
$('#l-images').addEventListener('click', e => {
  const row = e.target.closest('.row'); if (!row) return; const i = +row.dataset.i, b = e.target.closest('button');
  if (!b){ openCrop(i); return; }
  if (b.dataset.a === 'up' && i > 0) [iList[i - 1], iList[i]] = [iList[i], iList[i - 1]];
  if (b.dataset.a === 'down' && i < iList.length - 1) [iList[i + 1], iList[i]] = [iList[i], iList[i + 1]];
  if (b.dataset.a === 'rm') iList.splice(i, 1);
  hideResult('images'); renderImages();
});
$('#l-images').addEventListener('keydown', e => { const row = e.target.closest('.row'); if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); openCrop(+row.dataset.i); } });
$('[data-opt=ifilter]').addEventListener('click', () => setTimeout(() => { iList.forEach(refreshThumb); renderImages(); hideResult('images'); }, 0));
handlers.images = async files => {
  hideResult('images'); let bad = 0, found = 0, added = 0;
  for (const f of files){
    setStatus('images', 'Procurando o papel em ' + f.name + '…');
    try{
      const bmp = await decodeImage(f); const prev = drawRotated(bmp, 0, 1100); if (bmp.close) bmp.close();
      const q = Scan.detect(prev); if (q) found++;
      const it = { file: f, name: f.name, prev, rot: 0, quad: q || Scan.FULL(), auto: !!q, edited: false };
      refreshThumb(it); iList.push(it); added++;
    }catch(e){ console.error(e); bad++; }
  }
  const msg = [];
  if (added) msg.push(found === added ? (added === 1 ? 'Papel detectado.' : 'Papel detectado nas ' + added + ' fotos.') : found ? 'Papel detectado em ' + found + ' de ' + added + ' fotos. Toque nas outras para ajustar.' : 'Não encontrei as bordas do papel. Toque na foto para ajustar.');
  if (bad) msg.push(plural(bad, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos') + '.');
  setStatus('images', msg.join(' '), bad ? 'bad' : '');
  renderImages();
};
renderImages();

/* ----- editor de recorte ----- */
let ed = null;
const cropEl = $('#crop'), stage = $('#c-stage'), cimg = $('#c-img'), csvg = $('#c-svg'), loupe = $('#c-loupe');
function openCrop(i){
  const it = iList[i];
  ed = { it, prev: it.prev, rot: it.rot, quad: it.quad.map(p => p.slice()), active: -1 };
  cropEl.hidden = false; document.body.style.overflow = 'hidden';
  $('#c-msg').textContent = it.auto || it.edited ? 'Arraste os cantos para ajustar.' : 'Não achei o papel sozinho. Arraste os cantos até as bordas da folha.';
  requestAnimationFrame(layoutCrop);
}
function closeCrop(){ cropEl.hidden = true; document.body.style.overflow = ''; ed = null; loupe.hidden = true; }
function layoutCrop(){
  if (!ed) return;
  const r = stage.getBoundingClientRect(), pw = ed.prev.width, ph = ed.prev.height;
  const sc = Math.min(r.width / pw, r.height / ph), w = pw * sc, h = ph * sc, x = (r.width - w) / 2, y = (r.height - h) / 2;
  ed.sc = sc; ed.box = { x, y, w, h };
  cimg.width = pw; cimg.height = ph; cimg.getContext('2d').drawImage(ed.prev, 0, 0);
  for (const el of [cimg, csvg]) Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  csvg.setAttribute('viewBox', '0 0 ' + pw + ' ' + ph); csvg.setAttribute('preserveAspectRatio', 'none');
  drawCrop();
}
function drawCrop(){
  const pw = ed.prev.width, ph = ed.prev.height, P = ed.quad.map(([x, y]) => [x * pw, y * ph]);
  const pts = P.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  $('#c-poly').setAttribute('points', pts);
  $('#c-shade').setAttribute('d', 'M0 0H' + pw + 'V' + ph + 'H0Z M' + P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + 'Z');
  const g = $('#c-h'), r1 = 12 / ed.sc, r2 = 30 / ed.sc;
  g.innerHTML = P.map((p, i) => '<g class="hd' + (i === ed.active ? ' on' : '') + '"><circle class="hit" cx="' + p[0] + '" cy="' + p[1] + '" r="' + r2 + '"/><circle class="ring" cx="' + p[0] + '" cy="' + p[1] + '" r="' + r1 + '"/></g>').join('');
}
function toImg(e){ const r = csvg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
function drawLoupe(){
  const i = ed.active; if (i < 0){ loupe.hidden = true; return; }
  const pw = ed.prev.width, ph = ed.prev.height, [nx, ny] = ed.quad[i], x = nx * pw, y = ny * ph;
  const span = 40 / ed.sc, k = 240 / span, ctx = loupe.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 240, 240);
  ctx.drawImage(ed.prev, x - span / 2, y - span / 2, span, span, 0, 0, 240, 240);
  ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 3; ctx.beginPath();
  ed.quad.forEach(([qx, qy], j) => { const X = (qx * pw - x) * k + 120, Y = (qy * ph - y) * k + 120; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(120, 104); ctx.lineTo(120, 136); ctx.moveTo(104, 120); ctx.lineTo(136, 120); ctx.stroke();
  const left = nx > 0.5 ? 0 : stage.clientWidth - 120;
  Object.assign(loupe.style, { left: left + 'px', top: '0px' }); loupe.hidden = false;
}
stage.addEventListener('pointerdown', e => {
  if (!ed) return; const [nx, ny] = toImg(e), pw = ed.prev.width, ph = ed.prev.height;
  let best = -1, bd = Infinity;
  ed.quad.forEach(([x, y], i) => { const d = Math.hypot((x - nx) * pw * ed.sc, (y - ny) * ph * ed.sc); if (d < bd){ bd = d; best = i; } });
  if (bd > 48) return;
  e.preventDefault(); ed.active = best; ed.off = [ed.quad[best][0] - nx, ed.quad[best][1] - ny];
  stage.setPointerCapture(e.pointerId); drawCrop(); drawLoupe();
});
stage.addEventListener('pointermove', e => {
  if (!ed || ed.active < 0) return; e.preventDefault();
  const [nx, ny] = toImg(e);
  ed.quad[ed.active] = [Math.min(1, Math.max(0, nx + ed.off[0])), Math.min(1, Math.max(0, ny + ed.off[1]))];
  drawCrop(); drawLoupe();
});
const endDrag = () => { if (!ed) return; ed.active = -1; drawCrop(); loupe.hidden = true; };
stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);
addEventListener('resize', () => { if (ed) layoutCrop(); });
$('#c-cancel').addEventListener('click', closeCrop);
$('#c-ok').addEventListener('click', () => {
  const it = ed.it; it.quad = Scan.order(ed.quad); it.prev = ed.prev; it.rot = ed.rot; it.edited = true;
  refreshThumb(it); closeCrop(); hideResult('images'); renderImages();
});
$('#c-rot').addEventListener('click', () => { ed.prev = drawRotated(ed.prev, 90, 4000); ed.rot = (ed.rot + 90) % 360; ed.quad = Scan.rotCW(ed.quad); layoutCrop(); });
$('#c-auto').addEventListener('click', () => {
  const q = Scan.detect(ed.prev);
  if (q){ ed.quad = q; $('#c-msg').textContent = 'Papel detectado.'; } else $('#c-msg').textContent = 'Não encontrei as bordas. Arraste os cantos manualmente.';
  drawCrop();
});
$('#c-full').addEventListener('click', () => { ed.quad = Scan.FULL(); $('#c-msg').textContent = 'Usando a foto inteira.'; drawCrop(); });

$('#go-images').addEventListener('click', () => run('images', async () => {
  const btn = $('#go-images'); btn.disabled = true; hideResult('images');
  try{
    const out = await PDFLib.PDFDocument.create(), m = +opts.imargin, A4 = [595.28, 841.89];
    for (let i = 0; i < iList.length; i++){
      const it = iList[i];
      setStatus('images', 'Página ' + (i + 1) + ' de ' + iList.length + '…'); progress('images', i / iList.length);
      await new Promise(r => setTimeout(r, 30));
      const bmp = await decodeImage(it.file); const full = drawRotated(bmp, it.rot, 3200); if (bmp.close) bmp.close();
      const pg = Scan.isFull(it.quad) && opts.ifilter === 'original' ? full : Scan.warp(full, it.quad, 2400, opts.ifilter);
      const blob = await new Promise(r => pg.toBlob(r, 'image/jpeg', opts.ifilter === 'pb' ? 0.8 : 0.85));
      const W = pg.width, H = pg.height; full.width = full.height = 0; pg.width = pg.height = 0;
      const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      let pw, ph;
      if (opts.isize === 'a4'){ [pw, ph] = W > H ? [A4[1], A4[0]] : A4; }
      else { const k = 842 / Math.max(W, H); pw = W * k + 2 * m; ph = H * k + 2 * m; }
      const aw = pw - 2 * m, ah = ph - 2 * m, s = Math.min(aw / W, ah / H), dw = W * s, dh = H * s;
      out.addPage([pw, ph]).drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
    const bytes = await out.save(); progress('images', null); setStatus('images', '');
    showResult('images', cleanName($('#name-images').value, 'documento') + '.pdf', bytes, plural(iList.length, 'página', 'páginas'));
  } finally { btn.disabled = !iList.length; progress('images', null); }
}));

/* ================= MARCA D'ÁGUA ================= */
let wmFile = null;
const today = () => new Date().toLocaleDateString('pt-BR');
$('#wm-date').textContent = today();
const wmText = () => { const t = $('#wm-text').value.trim(); return [t, $('#wm-usedate').checked ? today() : ''].filter(Boolean).join(' · '); };
const checkWm = () => { $('#go-watermark').disabled = !wmFile || !wmText(); };
['#wm-text', '#wm-usedate'].forEach(s => $(s).addEventListener('input', checkWm));
$('#wm-usedate').addEventListener('change', checkWm);
handlers.watermark = async files => {
  hideResult('watermark'); const o = await openForEdit(files[0], 'watermark'); if (!o) return; wmFile = o;
  const l = $('#l-watermark'); l.innerHTML = ''; const row = fileRow(o.name, plural(o.pages, 'página', 'páginas') + ' · ' + fmtSize(o.file.size)); l.appendChild(row); firstThumb(row, o.bytes);
  pickDone('watermark'); checkWm();
};
$('#go-watermark').addEventListener('click', () => run('watermark', async () => {
  const btn = $('#go-watermark'); btn.disabled = true; hideResult('watermark');
  try{
    setStatus('watermark', 'Aplicando…');
    const doc = await PDFLib.PDFDocument.load(wmFile.bytes, { ignoreEncryption: true });
    const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const text = [...wmText()].filter(ch => { try{ font.widthOfTextAtSize(ch, 10); return true; }catch(e){ return false; } }).join('').trim() || 'CÓPIA';
    const col = { gray: PDFLib.rgb(0.35, 0.35, 0.38), red: PDFLib.rgb(0.8, 0.1, 0.1), blue: PDFLib.rgb(0.1, 0.25, 0.75) }[opts.wcol];
    const op = +opts.wop, tile = opts.wpos === 'tile';
    for (const page of doc.getPages()){
      const { width: W, height: H } = page.getSize(); const rot = page.getRotation().angle || 0;
      const ang = (Math.atan2(H, W) * 180 / Math.PI) * (rot % 180 ? -1 : 1);
      const th = ang * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th), cx = W / 2, cy = H / 2, diag = Math.hypot(W, H);
      const put = (u, v, size) => { const w = font.widthOfTextAtSize(text, size), x0 = u - w / 2, y0 = v - size * 0.35;
        page.drawText(text, { x: cx + x0 * cs - y0 * sn, y: cy + x0 * sn + y0 * cs, size, font, color: col, opacity: op, rotate: PDFLib.degrees(ang) }); };
      if (tile){
        const size = Math.max(11, Math.min(22, diag / 38)), w = font.widthOfTextAtSize(text, size), sx = w + size * 4, sy = size * 4.2;
        let r = 0; for (let v = -diag / 2; v <= diag / 2; v += sy, r++) for (let u = -diag / 2 - (r % 2 ? sx / 2 : 0); u <= diag / 2 + sx; u += sx) put(u, v, size);
      } else {
        const w1 = font.widthOfTextAtSize(text, 10); put(0, 0, Math.min(110, Math.max(14, 10 * diag * 0.68 / w1)));
      }
    }
    let bytes = await doc.save();
    if ($('#wm-flat').checked){
      const pd = await openPdfJs(bytes);
      bytes = await rasterize(pd, 2, 0.85, (n, t) => { setStatus('watermark', 'Protegendo página ' + n + ' de ' + t + '…'); progress('watermark', (n - 1) / t); });
      pd.destroy(); progress('watermark', null);
    }
    setStatus('watermark', '');
    showResult('watermark', baseName(wmFile.name) + '-marca-dagua.pdf', bytes, $('#wm-flat').checked ? 'protegido contra remoção' : plural(wmFile.pages, 'página', 'páginas'));
  } finally { btn.disabled = false; checkWm(); progress('watermark', null); }
}));

/* ================= offline ================= */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
