'use strict';
{
const N = Nucleo;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const enc = new TextEncoder();
const { fmtSize, baseName, cleanName, plural } = N;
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
  $('meta[name=theme-color]').content = dark ? '#000000' : '#eef0f5';
  $$('[data-set]').forEach(seg => { const v = store.get(seg.dataset.set, seg.dataset.set === 'pdf.tema' ? 'auto' : 'pro');
    $$('button', seg).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); });
}
if (mq.addEventListener) mq.addEventListener('change', applyLook); else if (mq.addListener) mq.addListener(applyLook);
$$('[data-set]').forEach(seg => seg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; store.set(seg.dataset.set, b.dataset.v); applyLook(); }));
applyLook();
$('#ver').textContent = 'Papelada ' + N.VERSAO; // o histórico de versões fica no GitHub (README e releases)
document.body.classList.add('primeira'); setTimeout(() => document.body.classList.remove('primeira'), 1400); // entrada só na abertura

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

/* ================= bibliotecas sob demanda =================
   pdf.js, pdf-lib, fflate e qpdf somam ~3,4 MB: a 1ª tela aparece antes e elas carregam logo depois
   (o modo offline já as guarda no aparelho). Toda ação passa por run(), que espera por elas. */
const VENDOR = ['vendor/pdf.min.js', 'vendor/pdf-lib.min.js', 'vendor/fflate.min.js', 'vendor/qpdf.js'];
const carregar = src => new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não consegui carregar o motor de PDF. Abra o app com internet uma vez.')); document.head.appendChild(s); });
let libsP = null;
function libs(){
  if (!libsP){
    libsP = Promise.all(VENDOR.map(carregar)).then(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; pdfjsOK = true; });
    libsP.catch(() => { libsP = null; });
  }
  return libsP;
}
(window.requestIdleCallback || (f => setTimeout(f, 150)))(() => libs(), { timeout: 1200 });

/* ================= navegação ================= */
const TITLES = { home: '', unlock: 'Tirar senha', protect: 'Colocar senha', merge: 'Juntar PDFs', organize: 'Organizar páginas', compress: 'Comprimir', word: 'PDF para Word', images: 'Fotos para PDF', watermark: 'Marca d\'água', settings: '', edit: '' };
const RAIZ = { home: 0, settings: 1 }; // telas com a barra de baixo
let navigated = false, atual = null;
function route(){
  const h = location.hash.slice(1); const id = h in TITLES ? h : 'home';
  const antes = atual; atual = id;
  // volta (desliza da esquerda) quando vai para uma tela "acima": início, ou a aba à esquerda
  const volta = antes != null && (id === 'home' || (id in RAIZ && antes in RAIZ && RAIZ[id] < RAIZ[antes]) || (id in RAIZ && !(antes in RAIZ) && antes !== 'edit') || (id === 'settings' && antes === 'edit'));
  $$('.view').forEach(v => { const on = v.id === 'v-' + id; v.hidden = !on; v.classList.remove('in-f', 'in-b');
    if (on && antes != null && antes !== id){ void v.offsetWidth; v.classList.add(volta ? 'in-b' : 'in-f'); } });
  const raiz = id in RAIZ || id === 'edit';
  $('#back').hidden = raiz; $('#navtitle').textContent = TITLES[id];
  $('#nav').classList.toggle('clear', raiz);
  $('#tabbar').classList.toggle('off', !(id in RAIZ));
  $('#tab-home').toggleAttribute('aria-current', id === 'home'); $('#tab-set').toggleAttribute('aria-current', id === 'settings');
  if (id in RAIZ) requestAnimationFrame(lente);
  if (id === 'home') renderHome();
  if (id === 'edit') renderEdit();
  window.scrollTo(0, 0); onScroll();
}
$('#tab-home').setAttribute('aria-current', 'page');
addEventListener('hashchange', route);
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a) navigated = true; });
$('#back').addEventListener('click', () => { if (navigated) history.back(); else { history.replaceState(null, '', location.pathname); route(); } });
$('#tab-home').addEventListener('click', e => { e.preventDefault(); if (atual !== 'home'){ history.replaceState(null, '', location.pathname); route(); } });
const onScroll = () => $('#nav').classList.toggle('line', scrollY > 4);
addEventListener('scroll', onScroll, { passive: true });

/* ================= vidro que segue o dedo =================
   Barra de baixo: a "lente" fica sob a aba atual; arrastando o dedo pela barra ela acompanha (sem atraso),
   cresce um pouco e, ao soltar, abre a aba mais perto. Mesmo jeito do Fluxo / iOS 26.
   Controles segmentados: a pílula desliza até a opção tocada e também pode ser arrastada. */
const tabbar = $('#tabbar'), tabcap = $('.tabcap', tabbar), lenteEl = $('.lente', tabbar);
const abas = () => [$('#tab-home'), $('#tab-set')];
function lente(){ const a = abas().find(x => x.hasAttribute('aria-current')); if (!a) return; lenteEl.style.transform = 'translateX(' + a.offsetLeft + 'px)'; }
let tb = null, tbClique = 0;
tabbar.addEventListener('pointerdown', e => { if (e.target.closest('.plus') || e.button > 0) return; tb = { x0: e.clientX, ativo: false }; });
tabbar.addEventListener('pointermove', e => {
  if (!tb) return;
  if (!tb.ativo){ if (Math.abs(e.clientX - tb.x0) < 8) return; tb.ativo = true; try{ tabbar.setPointerCapture(e.pointerId); }catch(_){} tabbar.classList.add('arrastando'); }
  const r = tabcap.getBoundingClientRect(), [a1, a2] = abas(), w = a1.offsetWidth, x = e.clientX - r.left;
  const pos = Math.max(a1.offsetLeft, Math.min(a2.offsetLeft, x - w / 2)); lenteEl.style.transform = 'translateX(' + pos + 'px)';
  const alvo = Math.abs(a1.offsetLeft + w / 2 - x) <= Math.abs(a2.offsetLeft + w / 2 - x) ? a1 : a2;
  abas().forEach(t => t.classList.toggle('alvo', t === alvo)); tb.alvo = alvo;
});
const fimTab = cancelar => { if (!tb) return; const s = tb; tb = null; if (!s.ativo) return; tbClique = performance.now();
  tabbar.classList.remove('arrastando'); abas().forEach(t => t.classList.remove('alvo'));
  if (!cancelar && s.alvo && !s.alvo.hasAttribute('aria-current')) s.alvo.click(); else lente(); };
tabbar.addEventListener('pointerup', () => fimTab(false)); tabbar.addEventListener('pointercancel', () => fimTab(true));
tabbar.addEventListener('click', e => { if (performance.now() - tbClique < 350 && e.isTrusted){ e.preventDefault(); e.stopPropagation(); } }, true); // o clique que o navegador gera ao soltar o arrasto
addEventListener('resize', () => requestAnimationFrame(lente));
/* iOS (app instalado na tela de início): depois que o teclado abre e fecha, o WebKit às vezes deixa a área do app
   encolhida até o app ser fechado à força — faixa preta embaixo e a barra flutuando alta. Medir não basta: é preciso
   esconder e mostrar de novo um elemento da altura da tela, com reflow síncrono no meio, para o WebKit recalcular. */
const curaTela = (() => {
  let largura = innerWidth, maior = innerHeight;
  addEventListener('resize', () => { if (innerWidth !== largura){ largura = innerWidth; maior = innerHeight; } else maior = Math.max(maior, innerHeight); });
  return function curar(){
    if (document.activeElement && document.activeElement.matches('input,textarea,[contenteditable]')) return; // teclado ainda aberto
    if (maior - innerHeight <= 4) return; // só quando ficou preso menor
    const el = $('#vh'), y = scrollY;
    el.style.display = 'none'; void el.offsetHeight; el.style.display = '';
    document.body.style.display = 'none'; void document.body.offsetHeight; document.body.style.display = '';
    scrollTo(scrollX, y);
  };
})();
document.addEventListener('blur', e => { if (e.target.matches && e.target.matches('input,textarea')) setTimeout(curaTela, 140); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(curaTela, 140); });
addEventListener('pageshow', () => setTimeout(curaTela, 140));

function pilula(seg, semAnim){
  let p = $('.pilula', seg); if (!p){ p = document.createElement('span'); p.className = 'pilula'; p.setAttribute('aria-hidden', 'true'); seg.prepend(p); }
  const b = $('button[aria-pressed=true]', seg); if (!b || !seg.offsetWidth){ p.style.opacity = b ? '0' : '0'; return; }
  if (semAnim) seg.classList.add('sem-anim');
  p.style.opacity = '1'; p.style.width = b.offsetWidth + 'px'; p.style.transform = 'translateX(' + b.offsetLeft + 'px)';
  if (semAnim) requestAnimationFrame(() => seg.classList.remove('sem-anim'));
}
const segs = $$('.seg');
const roSeg = new ResizeObserver(es => es.forEach(x => pilula(x.target, true)));
const moSeg = new MutationObserver(ms => new Set(ms.map(m => m.target.closest('.seg'))).forEach(s => s && pilula(s)));
segs.forEach(s => { pilula(s, true); roSeg.observe(s); moSeg.observe(s, { attributes: true, attributeFilter: ['aria-pressed'], subtree: true }); });
let sg = null;
document.addEventListener('pointerdown', e => { const s = e.target.closest('.seg'); if (!s || e.button > 0) return; sg = { s, x0: e.clientX, y0: e.clientY, ativo: false }; });
document.addEventListener('pointermove', e => {
  if (!sg) return; const { s } = sg;
  if (!sg.ativo){ if (Math.abs(e.clientY - sg.y0) > 10){ sg = null; return; } if (Math.abs(e.clientX - sg.x0) < 8) return; sg.ativo = true; s.classList.add('arrastando'); try{ s.setPointerCapture(e.pointerId); }catch(_){} }
  const r = s.getBoundingClientRect(), bs = $$('button', s), p = $('.pilula', s), x = e.clientX - r.left;
  const alvo = bs.reduce((m, b) => Math.abs(b.offsetLeft + b.offsetWidth / 2 - x) < Math.abs(m.offsetLeft + m.offsetWidth / 2 - x) ? b : m, bs[0]);
  const pos = Math.max(bs[0].offsetLeft, Math.min(bs[bs.length - 1].offsetLeft + bs[bs.length - 1].offsetWidth - alvo.offsetWidth, x - alvo.offsetWidth / 2));
  p.style.width = alvo.offsetWidth + 'px'; p.style.transform = 'translateX(' + pos + 'px)'; sg.alvo = alvo;
});
const fimSeg = () => { if (!sg) return; const s = sg; sg = null; if (!s.ativo) return; s.s.classList.remove('arrastando');
  s.supr = performance.now(); segSupr = s.supr;
  if (s.alvo && s.alvo.getAttribute('aria-pressed') !== 'true') s.alvo.click(); else pilula(s.s); };
let segSupr = 0;
document.addEventListener('pointerup', fimSeg); document.addEventListener('pointercancel', fimSeg);

/* ================= início (destaque + lista) e Editar início ================= */
const PREF_INICIO = 'pdf.inicio';
const lerInicio = () => { try{ return N.inicio(JSON.parse(localStorage.getItem(PREF_INICIO))); }catch(e){ return N.inicio(null); } };
const salvarInicio = s => { try{ localStorage.setItem(PREF_INICIO, JSON.stringify({ ordem: s.ordem, destaque: s.destaque, oculto: s.oculto })); }catch(e){} };
const F = id => N.FERRAMENTAS.find(f => f.id === id);
const tileHTML = f => '<span class="tile" style="--c:' + f.cor + '">' + icon(f.icone) + '<span class="emo">' + f.emoji + '</span></span>';
const chevHTML = cls => icon('chev').replace('class="ic"', 'class="ic ' + cls + '"');
function renderHome(){
  const s = lerInicio(), feat = $('#h-feat'), list = $('#h-list');
  feat.innerHTML = s.cartoes.map((id, i) => { const f = F(id), wide = s.cartoes.length % 2 === 1 && i === 0;
    return '<a class="card tool press' + (wide ? ' wide' : '') + '" href="#' + id + '" data-id="' + id + '" style="--c:' + f.cor + ';--n:' + i + '">' + tileHTML(f) +
      (wide ? '<span class="tx"><span class="tn">' + f.nome + '</span><span class="td" style="display:block">' + f.desc + '</span></span>' : '<span class="tn">' + f.nome + '</span><span class="td">' + f.curta + '</span>') + chevHTML('go') + '</a>'; }).join('');
  list.innerHTML = s.lista.map((id, i) => { const f = F(id);
    return '<a class="row li tool press" href="#' + id + '" data-id="' + id + '" style="--n:' + (i + s.cartoes.length) + '">' + tileHTML(f) + '<span class="tx"><div class="tt tn">' + f.nome + '</div><div class="ds">' + f.curta + '</div></span>' + chevHTML('chev') + '</a>'; }).join('');
  feat.hidden = !s.cartoes.length; list.hidden = $('#h-list-t').hidden = !s.lista.length;
  $('#h-list-t').textContent = s.cartoes.length ? 'Todas as ferramentas' : 'Ferramentas';
}
$('#edit-home').addEventListener('click', () => { navigated = true; location.hash = 'edit'; });
let edS = null, edDrag = null;
function renderEdit(){ edS = lerInicio(); drawEdit(); }
function drawEdit(){
  $('#e-list').innerHTML = edS.ordem.map(id => { const f = F(id), on = !edS.oculto.includes(id), st = edS.destaque.includes(id);
    return '<div class="row plain erow' + (on ? '' : ' off') + '" data-id="' + id + '"><button type="button" class="grip" aria-label="Mover ' + f.nome + ' (setas para cima e para baixo)">' + icon('grip') + '</button>' + tileHTML(f) +
      '<span class="tx"><div class="tt">' + f.nome + '</div></span>' +
      '<button type="button" class="tg star" data-a="star" aria-pressed="' + st + '" aria-label="Destaque: ' + f.nome + '"' + (on ? '' : ' disabled') + '>' + icon('star') + '</button>' +
      '<button type="button" class="tg" data-a="eye" aria-pressed="' + on + '" aria-label="Mostrar no início: ' + f.nome + '">' + icon(on ? 'eye' : 'eyeoff') + '</button></div>'; }).join('');
}
const guardarEdit = () => { salvarInicio(edS); edS = N.inicio(edS); };
$('#e-list').addEventListener('click', e => {
  const b = e.target.closest('.tg'); if (!b) return; const id = b.closest('.erow').dataset.id;
  if (b.dataset.a === 'star') edS.destaque = edS.destaque.includes(id) ? edS.destaque.filter(x => x !== id) : [...edS.destaque, id];
  if (b.dataset.a === 'eye'){ if (edS.oculto.includes(id)) edS.oculto = edS.oculto.filter(x => x !== id); else { edS.oculto = [...edS.oculto, id]; edS.destaque = edS.destaque.filter(x => x !== id); } }
  guardarEdit(); drawEdit();
});
const moverEdit = (de, para) => { const [x] = edS.ordem.splice(de, 1); edS.ordem.splice(para, 0, x); };
$('#e-list').addEventListener('keydown', e => {
  const g = e.target.closest('.grip'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; e.preventDefault();
  const id = g.closest('.erow').dataset.id, i = edS.ordem.indexOf(id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
  if (j < 0 || j >= edS.ordem.length) return; moverEdit(i, j); guardarEdit(); drawEdit(); $('.erow[data-id="' + id + '"] .grip').focus();
});
$('#e-list').addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if (!g) return; e.preventDefault();
  const row = g.closest('.erow'); try{ g.setPointerCapture(e.pointerId); }catch(_){}
  edDrag = { row, y0: e.clientY }; row.classList.add('drag');
});
$('#e-list').addEventListener('pointermove', e => {
  if (!edDrag) return; e.preventDefault();
  const h = edDrag.row.offsetHeight;
  for (let k = 0; k < 10; k++){ // dedo rápido: troca quantas posições precisar
    const rows = $$('.erow', $('#e-list')), i = rows.indexOf(edDrag.row), dy = e.clientY - edDrag.y0;
    if (dy > h * 0.55 && i < rows.length - 1){ rows[i + 1].after(edDrag.row); edDrag.y0 += h; moverEdit(i, i + 1); }
    else if (dy < -h * 0.55 && i > 0){ rows[i - 1].before(edDrag.row); edDrag.y0 -= h; moverEdit(i, i - 1); }
    else break;
  }
  const dy = e.clientY - edDrag.y0; edDrag.row.style.transform = 'translateY(' + dy + 'px) scale(1.02)';
});
const fimEdit = () => { if (!edDrag) return; edDrag.row.style.transform = ''; edDrag.row.classList.remove('drag'); edDrag = null; guardarEdit(); drawEdit(); };
$('#e-list').addEventListener('pointerup', fimEdit); $('#e-list').addEventListener('pointercancel', fimEdit);
$('#edit-ok').addEventListener('click', () => { if (navigated) history.back(); else { history.replaceState(null, '', location.pathname); route(); } });
$('#edit-reset').addEventListener('click', () => { try{ localStorage.removeItem(PREF_INICIO); }catch(_){} renderEdit(); });

/* ================= botão +: escolher o arquivo primeiro ================= */
function irPara(id, files){ navigated = true; location.hash = id; setTimeout(() => run(id, () => handlers[id](files)), 80); }
function fecharSheet(){ $('#sheet').hidden = $('#sheet-ov').hidden = true; }
$('#sheet-ov').addEventListener('click', fecharSheet); $('#sh-cancel').addEventListener('click', fecharSheet);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) fecharSheet(); });
$('#open-file').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  abertos = files; const a = N.acoesPara(files);
  if (a.tipo === 'fotos'){ irPara('images', files); return; }
  const sh = $('#sheet'), acts = $('#sh-acts');
  $('#sh-name').textContent = files.length > 1 ? plural(files.length, 'arquivo', 'arquivos') : files[0].name;
  $('#sh-meta').textContent = fmtSize(files.reduce((s, f) => s + f.size, 0)); $('#sh-thumb').innerHTML = icon('file');
  $('#sh-hint').textContent = a.tipo === 'misto' ? 'Escolha só PDFs ou só fotos.' : a.tipo === 'pdfs' ? 'Vários PDFs: dá pra juntar num só.' : 'O que você quer fazer com este arquivo?';
  acts.innerHTML = a.ferramentas.map((id, i) => { const f = F(id); return '<button type="button" class="sact" data-id="' + id + '" style="--c:' + f.cor + ';--n:' + i + '">' + tileHTML(f) + f.nome + '</button>'; }).join('');
  sh.hidden = $('#sheet-ov').hidden = false;
  if (a.tipo !== 'pdf') return;
  try{ // detalhes: páginas, senha e miniatura (depois que os motores carregam)
    await libs(); const raw = new Uint8Array(await files[0].arrayBuffer()), st = await encState(raw);
    let pags = 0; try{ pags = (await PDFLib.PDFDocument.load(raw, { ignoreEncryption: true })).getPageCount(); }catch(_){}
    $('#sh-meta').textContent = [pags ? plural(pags, 'página', 'páginas') : '', fmtSize(files[0].size), st === 'user' ? 'protegido por senha' : st === 'owner' ? 'com bloqueio' : ''].filter(Boolean).join(' · ');
    if (st !== 'none'){ const b = $('.sact[data-id=unlock]', acts); if (b){ b.classList.add('rec'); acts.prepend(b); } $('#sh-hint').textContent = 'Este PDF tem senha. As outras ferramentas pedem a senha na hora.'; }
    else { const doc = await openPdfJs(raw); const c = await thumbInto($('#sh-thumb'), doc, 1, 46); doc.destroy(); }
  }catch(_){}
});
let abertos = [];
$('#sh-acts').addEventListener('click', e => { const b = e.target.closest('.sact'); if (!b) return; fecharSheet(); irPara(b.dataset.id, abertos); });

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
function saveButtons(box, name, bytes, id){
  const sh = canShare(name, bytes);
  const add = (label, ic, fn) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = icon(ic); b.append(label); b.addEventListener('click', fn); box.appendChild(b); };
  if (sh && touch){ add('Salvar ou enviar', 'share', () => share(name, bytes, id)); add('Baixar', 'download', () => download(name, bytes)); }
  else { add('Baixar', 'download', () => download(name, bytes)); if (sh) add('Compartilhar', 'share', () => share(name, bytes, id)); }
}
function showResult(id, name, bytes, meta){
  const r = $('#r-' + id), pdf = /\.pdf$/i.test(name);
  r.innerHTML = '<div class="head">' + (pdf ? '<button type="button" class="pv" aria-label="Ver o arquivo"><span class="okb">' + icon('check') + '</span></button>' : '<span class="okc">' + icon('check') + '</span>') +
    '<span class="tx"><div class="nm"></div><div class="meta"></div></span>' + (pdf ? '<button type="button" class="ver">' + icon('eye') + 'Ver</button>' : '') + '</div><div class="acts"></div>';
  $('.nm', r).textContent = name; $('.meta', r).textContent = meta ? fmtSize(bytes.length) + ' · ' + meta : fmtSize(bytes.length);
  saveButtons($('.acts', r), name, bytes, id);
  if (pdf){
    const open = () => openViewer(name, bytes, id);
    $('.pv', r).addEventListener('click', open); $('.ver', r).addEventListener('click', open);
    if (pdfjsOK) openPdfJs(bytes).then(async doc => { const holder = document.createElement('div'); const c = await thumbInto(holder, doc, 1, 44); if (c) $('.pv', r).prepend(c); doc.destroy(); }).catch(() => {});
  }
  r.hidden = false;
  setTimeout(() => r.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }), 50);
}

/* ---------- ver o arquivo pronto ---------- */
let vDoc = null, vToken = 0;
async function openViewer(name, bytes, id){
  const v = $('#viewer'), pages = $('#v-pages'); const token = ++vToken;
  $('#v-title').textContent = name; $('#v-count').textContent = ''; pages.innerHTML = ''; $('#v-acts').innerHTML = '';
  saveButtons($('#v-acts'), name, bytes, id);
  v.hidden = false; document.body.style.overflow = 'hidden'; pages.scrollTop = 0;
  if (!pdfjsOK) return;
  if (vDoc) vDoc.destroy();
  const doc = vDoc = await openPdfJs(bytes);
  $('#v-count').textContent = plural(doc.numPages, 'página', 'páginas');
  const cssW = Math.min(640, pages.clientWidth - 32), dpr = Math.min(2.5, devicePixelRatio || 1);
  const boxes = [];
  for (let n = 1; n <= doc.numPages; n++){ // reserva o espaço de cada página antes de desenhar (sem pulos)
    const pg = await doc.getPage(n), vp = pg.getViewport({ scale: 1 }), box = document.createElement('div');
    box.className = 'vpage'; box.style.aspectRatio = vp.width + ' / ' + vp.height; box.innerHTML = '<span class="vn">' + n + '</span>'; pages.appendChild(box); boxes.push(box);
  }
  for (let n = 1; n <= doc.numPages; n++){
    if (token !== vToken) return;
    const pg = await doc.getPage(n), vp1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: cssW * dpr / vp1.width });
    const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if (token !== vToken) return;
    boxes[n - 1].prepend(c); boxes[n - 1].dataset.ok = '1';
  }
}
function closeViewer(){ vToken++; $('#viewer').hidden = true; document.body.style.overflow = ''; if (vDoc){ vDoc.destroy(); vDoc = null; } $('#v-pages').innerHTML = ''; }
$('#v-close').addEventListener('click', closeViewer);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#viewer').hidden) closeViewer(); });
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
let pdfjsOK = false; // fica true quando libs() termina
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

/* quadro "Adicionar fotos" da grade (fica sempre por último) */
const addTile = document.createElement('label'); addTile.className = 'pick addt'; addTile.dataset.for = 'images';
addTile.innerHTML = '<span class="ab">' + icon('plus') + '<b>Adicionar fotos</b><span>Do álbum ou da câmera</span></span><input type="file" accept="image/*" multiple>';
$('#l-images').appendChild(addTile);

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
  try{ await libs(); await fn(); }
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
  $('#go-extract').textContent = n ? 'Extrair ' + plural(n, 'página', 'páginas') : 'Extrair';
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
async function pageToParagraphs(page){
  await page.getOperatorList().catch(() => {});
  const tc = await page.getTextContent(), vp = page.getViewport({ scale: 1 }), fb = {};
  const isBold = fn => { if (fn in fb) return fb[fn]; let b = false;
    try{ const fo = page.commonObjs.get(fn); b = /bold|black|heavy|semibold|demi/i.test((fo && (fo.name || fo.loadedName)) || ''); }catch(e){}
    const st = tc.styles[fn]; if (!b && st && /bold/i.test(st.fontFamily || '')) b = true; return fb[fn] = b; };
  const items = tc.items.filter(it => it.str).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, size: Math.hypot(it.transform[2], it.transform[3]) || 10, bold: isBold(it.fontName) }));
  return N.paragraphsFromItems(items, vp.width);
}
const buildDocx = (body, sect, images) => fflate.zipSync(N.docxFiles(body, sect, images), { level: 6 });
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
        const k = Math.min(first.width / r.w, first.height / r.h); body += N.imgParaXML(n - 1, r.w * k - 1, r.h * k - 1, n > 1);
      } else {
        if (n > 1) body += N.PAGE_BREAK;
        for (const p of await pageToParagraphs(page)){ chars += p.runs.reduce((s, r) => s + r.t.trim().length, 0); body += N.paragraphXML(p); }
      }
    }
    const bytes = buildDocx(body || '<w:p/>', N.sectXML(first.width, first.height, mode === 'image' ? 0 : 1000), images);
    doc.destroy(); progress('word', null);
    setStatus('word', mode === 'text' && chars < 10 ? 'Esse PDF parece ser escaneado (sem texto). Use o formato "Visual idêntico".' : '', mode === 'text' && chars < 10 ? 'bad' : '');
    showResult('word', baseName(wFile.name) + '.docx', bytes, mode === 'image' ? 'visual idêntico' : 'texto editável');
  } finally { btn.disabled = !wFile; progress('word', null); }
}));

/* ================= FOTOS PARA PDF =================
   Cada foto: miniatura de trabalho (1100 px) + onde está o papel → página final preparada em segundo plano
   (scan-worker.js) assim que entra ou muda; "Criar PDF" só junta as páginas já prontas. */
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

/* --- segundo plano (Web Worker); sem ele, o mesmo trabalho roda na tela, uma página por vez --- */
let wk = null, wkSemSuporte = false, wkSeq = 0; const wkPend = new Map();
function pedir(msg){
  if (wkSemSuporte || typeof Worker === 'undefined') return Promise.reject(new Error('sem worker'));
  if (!wk){
    try{ wk = new Worker('scan-worker.js?v=' + N.VERSAO); }catch(e){ wkSemSuporte = true; return Promise.reject(e); }
    const falhar = err => { wkSemSuporte = true; for (const p of wkPend.values()) p.erro(err); wkPend.clear(); };
    wk.onmessage = ({ data }) => {
      if ('pronto' in data){ if (!data.pronto) falhar(new Error('sem OffscreenCanvas')); return; }
      const p = wkPend.get(data.id); if (!p) return; wkPend.delete(data.id); data.ok ? p.ok(data) : p.erro(new Error(data.erro));
    };
    wk.onerror = () => falhar(new Error('worker'));
  }
  return new Promise((ok, erro) => { const id = ++wkSeq; wkPend.set(id, { ok, erro }); wk.postMessage({ ...msg, id }); });
}
async function prepararFoto(f){
  try{
    const r = await pedir({ tipo: 'previa', file: f });
    const c = document.createElement('canvas'); c.width = r.imagem.width; c.height = r.imagem.height;
    c.getContext('2d', { willReadFrequently: true }).drawImage(r.imagem, 0, 0); r.imagem.close();
    return { prev: c, quad: r.quad };
  }catch(e){
    const bmp = await decodeImage(f); const prev = drawRotated(bmp, 0, 1100); if (bmp.close) bmp.close();
    return { prev, quad: Scan.detect(prev) };
  }
}
let filaTela = Promise.resolve();
async function paginaFinal(it, filtro){
  const inteira = Scan.isFull(it.quad), qualidade = filtro === 'pb' ? 0.8 : 0.85;
  try{ const r = await pedir({ tipo: 'pagina', file: it.file, rot: it.rot, quad: it.quad, filtro, inteira, qualidade }); return { jpg: new Uint8Array(r.jpg), w: r.w, h: r.h }; }
  catch(e){
    const feito = filaTela.then(async () => {
      await new Promise(r => setTimeout(r, 0));
      const bmp = await decodeImage(it.file); const full = drawRotated(bmp, it.rot, 3200); if (bmp.close) bmp.close();
      const pg = inteira && filtro === 'original' ? full : Scan.warp(full, it.quad, 2400, filtro);
      const blob = await new Promise(r => pg.toBlob(r, 'image/jpeg', qualidade));
      const res = { jpg: new Uint8Array(await blob.arrayBuffer()), w: pg.width, h: pg.height }; full.width = full.height = 0; pg.width = pg.height = 0; return res;
    });
    filaTela = feito.catch(() => {}); return feito;
  }
}
const chave = it => it.rot + '|' + it.quad.map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';') + '|' + opts.ifilter;
function preparar(it){
  if (!it.prev) return null;
  const k = chave(it); if (it.job && it.job.k === k) return it.job.p;
  const job = { k, p: paginaFinal(it, opts.ifilter), pronto: false }; it.job = job;
  job.p.then(() => { job.pronto = true; barraFotos(); }, () => {});
  barraFotos(); return job.p;
}
function barraFotos(){
  const n = iList.length, prontas = iList.filter(it => it.job && it.job.pronto && it.job.k === chave(it)).length;
  $('#a-images').textContent = !n ? '' : prontas < n ? 'Preparando ' + Math.min(n, prontas + 1) + ' de ' + n + '…' : plural(n, 'página pronta', 'páginas prontas');
}
function refreshThumb(it){ it.thumb = Scan.warp(it.prev, it.quad, 300, opts.ifilter); }
/* prévia da página: tamanho, margem e aparência escolhidos, com a 1ª foto */
function previaPagina(){
  const box = $('#i-prev'), it = iList.find(x => x.thumb); box.hidden = !it; if (!it) return;
  const src = it.thumb, iw = src.width, ih = src.height, m = +opts.imargin;
  let pw, ph, mx;
  if (opts.isize === 'a4'){ [pw, ph] = iw > ih ? [841.89, 595.28] : [595.28, 841.89]; }
  else { const k = 842 / Math.max(iw, ih); pw = iw * k + 2 * m; ph = ih * k + 2 * m; }
  const dpr = Math.min(3, devicePixelRatio || 1), alt = 200, larg = Math.round(alt * pw / ph), s = alt / ph;
  const c = $('canvas', box); c.width = larg * dpr; c.height = alt * dpr; c.style.width = larg + 'px'; c.style.height = alt + 'px';
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, larg, alt);
  const aw = (pw - 2 * m) * s, ah = (ph - 2 * m) * s, f = Math.min(aw / iw, ah / ih), dw = iw * f, dh = ih * f;
  ctx.drawImage(src, (larg - dw) / 2, (alt - dh) / 2, dw, dh);
  if (m){ ctx.strokeStyle = 'rgba(10,132,255,.55)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeRect(m * s + .5, m * s + .5, larg - 2 * m * s - 1, alt - 2 * m * s - 1); }
  $('#i-prev-t').textContent = (opts.isize === 'a4' ? 'A4' : 'Igual ao recorte') + ', ' + (m === 0 ? 'sem margem' : m === 20 ? 'margem pequena' : 'margem normal') + ' · página 1';
}
['isize', 'imargin'].forEach(k => $('[data-opt=' + k + ']').addEventListener('click', () => setTimeout(previaPagina, 0)));
const cropLabel = it => Scan.isFull(it.quad) ? (it.auto || it.edited ? 'Foto inteira' : 'Sem papel') : it.edited ? 'Ajustado' : 'Automático';
function swatches(){
  const it = iList.find(x => x.prev);
  $$('[data-opt=ifilter] .swt').forEach(b => { const old = b.firstElementChild;
    if (!it){ if (old.tagName === 'CANVAS'){ const s = document.createElement('span'); s.className = 'sph'; old.replaceWith(s); } return; }
    const c = Scan.warp(it.prev, it.quad, 220, b.dataset.v); old.replaceWith(c); });
}
function renderImages(){
  const l = $('#l-images');
  $$('.pgc', l).forEach(x => x.remove());
  iList.forEach((m, i) => {
    const c = document.createElement('div'); c.className = 'pgc'; c.dataset.i = i;
    c.innerHTML = '<button type="button" class="pgimg" data-a="crop" aria-label="Abrir a página ' + (i + 1) + '"></button>' +
      '<button type="button" class="pgcr" data-a="crop" aria-label="Recortar">' + icon('crop') + '</button>' +
      '<button type="button" class="pgx" data-a="rm" aria-label="Remover a página ' + (i + 1) + '">' + icon('x') + '</button>' +
      '<span class="pgn"><b>' + (i + 1) + '</b> · <span class="badge"></span></span>';
    $('.badge', c).textContent = m.prev ? cropLabel(m) : 'Lendo…';
    if (m.thumb) $('.pgimg', c).appendChild(m.thumb); else $('.pgimg', c).innerHTML = '<span class="ld"><span class="spin"></span></span>';
    if (!m.prev) $$('button', c).forEach(b => { b.disabled = true; });
    l.insertBefore(c, addTile);
  });
  l.classList.toggle('vazio', !iList.length);
  $('b', addTile).textContent = iList.length ? 'Adicionar' : 'Adicionar fotos';
  $('.intro', $('#v-images')).hidden = iList.length > 0; previaPagina();
  $('#h-images').hidden = !iList.length;
  const ok = iList.length && iList.every(x => x.prev);
  $('#go-images').disabled = !ok;
  $('#go-images').textContent = 'Criar PDF';
  barraFotos();
}
let semClique = 0;
$('#l-images').addEventListener('click', e => {
  const b = e.target.closest('button'), c = e.target.closest('.pgc'); if (!b || !c || performance.now() < semClique) return; const i = +c.dataset.i;
  if (b.dataset.a === 'crop'){ openCrop(i); return; }
  if (b.dataset.a === 'rm'){ iList.splice(i, 1); hideResult('images'); renderImages(); swatches(); }
});
/* segurar e arrastar para mudar a ordem */
let pd = null;
$('#l-images').addEventListener('pointerdown', e => {
  const c = e.target.closest('.pgc'); if (!c || e.target.closest('.pgx,.pgcr') || e.button > 0) return;
  pd = { c, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
  pd.t = setTimeout(() => { if (!pd) return; pd.on = true; c.classList.add('lift'); try{ c.setPointerCapture(pd.id); }catch(_){} if (navigator.vibrate) navigator.vibrate(8); }, 320);
});
$('#l-images').addEventListener('pointermove', e => {
  if (!pd) return;
  if (!pd.on){ if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 8){ clearTimeout(pd.t); pd = null; } return; }
  e.preventDefault(); pd.c.style.transform = 'translate(' + (e.clientX - pd.x) + 'px,' + (e.clientY - pd.y) + 'px) scale(1.06)';
  pd.alvo = null;
  $$('.pgc', $('#l-images')).forEach(x => { x.classList.remove('alvo'); if (x === pd.c) return; const r = x.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom){ x.classList.add('alvo'); pd.alvo = +x.dataset.i; } });
});
$('#l-images').addEventListener('touchmove', e => { if (pd && pd.on) e.preventDefault(); }, { passive: false });
const soltar = () => {
  if (!pd) return; clearTimeout(pd.t);
  if (pd.on){ semClique = performance.now() + 250; const de = +pd.c.dataset.i;
    if (pd.alvo != null && pd.alvo !== de){ const [x] = iList.splice(de, 1); iList.splice(pd.alvo, 0, x); hideResult('images'); }
    renderImages(); swatches(); }
  pd = null;
};
$('#l-images').addEventListener('pointerup', soltar); $('#l-images').addEventListener('pointercancel', soltar);
$('[data-opt=ifilter]').addEventListener('click', () => setTimeout(() => { iList.forEach(it => { if (it.prev){ refreshThumb(it); preparar(it); } }); renderImages(); hideResult('images'); }, 0));
handlers.images = async files => {
  hideResult('images'); let bad = 0, found = 0, added = 0;
  const novos = files.map(f => ({ file: f, name: f.name, prev: null, rot: 0, quad: Scan.FULL(), auto: false, edited: false }));
  iList.push(...novos); renderImages();
  setStatus('images', plural(files.length, 'foto', 'fotos') + ': procurando o papel…');
  for (const it of novos){
    try{
      const r = await prepararFoto(it.file); it.prev = r.prev; if (r.quad){ it.quad = r.quad; it.auto = true; found++; }
      refreshThumb(it); added++; renderImages(); if (iList.find(x => x.prev) === it) swatches();
    }catch(e){ console.error(e); bad++; iList.splice(iList.indexOf(it), 1); renderImages(); }
  }
  const msg = [];
  if (added) msg.push(found === added ? (added === 1 ? 'Papel detectado.' : 'Papel detectado nas ' + added + ' fotos.') : found ? 'Papel detectado em ' + found + ' de ' + added + ' fotos. Use Recortar nas outras.' : 'Não encontrei as bordas do papel. Marque os cantos da folha.');
  if (bad) msg.push(plural(bad, 'arquivo não pôde ser lido', 'arquivos não puderam ser lidos') + '.');
  setStatus('images', msg.join(' '), bad ? 'bad' : '');
  swatches();
  novos.forEach(it => { if (it.prev) preparar(it); }); // miniaturas primeiro; as páginas finais vêm depois, em segundo plano
  if (added === 1 && !found) openCrop(iList.indexOf(novos.find(x => x.prev))); // não achou o papel: já abre para marcar os cantos
};
renderImages();

/* ----- editor de recorte ----- */
let ed = null;
const cropEl = $('#crop'), stage = $('#c-stage'), cimg = $('#c-img'), csvg = $('#c-svg'), loupe = $('#c-loupe');
function openCrop(i){
  const it = iList[i];
  ed = { it, prev: it.prev, rot: it.rot, quad: it.quad.map(p => p.slice()), active: -1, mode: 'edit' };
  setCropMode('edit');
  cropEl.hidden = false; document.body.style.overflow = 'hidden';
  $('#c-msg').textContent = it.auto || it.edited ? 'Arraste os cantos para ajustar.' : 'Não achei o papel sozinho. Arraste os cantos até as bordas da folha.';
  requestAnimationFrame(layoutCrop);
}
/* Ajustar ⇄ Prévia: a prévia mostra a página como vai sair (endireitada e com a aparência escolhida) */
const cOut = $('#c-out');
function setCropMode(m){
  if (!ed) return; ed.mode = m;
  $$('#c-mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === m));
  const prev = m === 'prev';
  // toggleAttribute: o <svg> não tem a propriedade .hidden (só elementos HTML)
  for (const el of [cimg, csvg, $('#c-msg')]) el.toggleAttribute('hidden', prev);
  for (const el of [cOut, $('#c-filter')]) el.toggleAttribute('hidden', !prev);
  ['#c-auto', '#c-full'].forEach(s => { $(s).disabled = prev; });
  if (prev) renderCropPreview();
}
function renderCropPreview(){
  if (!ed || ed.mode !== 'prev') return;
  $$('#c-filter button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === opts.ifilter));
  const r = stage.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  const out = Scan.warp(ed.prev, Scan.order(ed.quad), Math.min(1600, Math.max(r.width, r.height) * dpr), opts.ifilter);
  const sc = Math.min(r.width / out.width, r.height / out.height), w = out.width * sc, h = out.height * sc;
  cOut.width = out.width; cOut.height = out.height; cOut.getContext('2d').drawImage(out, 0, 0); out.width = out.height = 0;
  Object.assign(cOut.style, { left: (r.width - w) / 2 + 'px', top: (r.height - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
}
$('#c-mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setCropMode(b.dataset.v); });
$('#c-filter').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  $('[data-opt=ifilter] [data-v=' + b.dataset.v + ']').click(); // muda a aparência do PDF inteiro (mesma opção da tela)
  setTimeout(renderCropPreview, 0); });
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
  if (!ed || ed.mode !== 'edit') return; const [nx, ny] = toImg(e), pw = ed.prev.width, ph = ed.prev.height;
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
addEventListener('resize', () => { if (ed){ layoutCrop(); renderCropPreview(); } });
$('#c-cancel').addEventListener('click', closeCrop);
$('#c-ok').addEventListener('click', () => {
  const it = ed.it; it.quad = Scan.order(ed.quad); it.prev = ed.prev; it.rot = ed.rot; it.edited = true;
  refreshThumb(it); closeCrop(); hideResult('images'); renderImages(); preparar(it); swatches();
});
$('#c-rot').addEventListener('click', () => { ed.prev = drawRotated(ed.prev, 90, 4000); ed.rot = (ed.rot + 90) % 360; ed.quad = Scan.rotCW(ed.quad); layoutCrop(); renderCropPreview(); });
$('#c-auto').addEventListener('click', () => {
  const q = Scan.detect(ed.prev);
  if (q){ ed.quad = q; $('#c-msg').textContent = 'Papel detectado.'; } else $('#c-msg').textContent = 'Não encontrei as bordas. Arraste os cantos manualmente.';
  drawCrop();
});
$('#c-full').addEventListener('click', () => { ed.quad = Scan.FULL(); $('#c-msg').textContent = 'Usando a foto inteira.'; drawCrop(); });

$('#go-images').addEventListener('click', () => run('images', async () => {
  const btn = $('#go-images'); btn.disabled = true; hideResult('images');
  try{
    const out = await PDFLib.PDFDocument.create(), m = +opts.imargin, A4 = [595.28, 841.89], t0 = performance.now();
    for (let i = 0; i < iList.length; i++){
      const it = iList[i];
      if (!(it.job && it.job.pronto && it.job.k === chave(it))){ setStatus('images', 'Preparando a página ' + (i + 1) + ' de ' + iList.length + '…'); progress('images', i / iList.length); }
      const { jpg, w: W, h: H } = await preparar(it);
      const img = await out.embedJpg(jpg);
      let pw, ph;
      if (opts.isize === 'a4'){ [pw, ph] = W > H ? [A4[1], A4[0]] : A4; }
      else { const k = 842 / Math.max(W, H); pw = W * k + 2 * m; ph = H * k + 2 * m; }
      const aw = pw - 2 * m, ah = ph - 2 * m, s = Math.min(aw / W, ah / H), dw = W * s, dh = H * s;
      out.addPage([pw, ph]).drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
    const bytes = await out.save(); progress('images', null); setStatus('images', '');
    showResult('images', cleanName($('#name-images').value, 'documento') + '.pdf', bytes, plural(iList.length, 'página', 'páginas'));
    console.debug('PDF montado em', Math.round(performance.now() - t0), 'ms');
  } finally { btn.disabled = !iList.length; progress('images', null); }
}));

/* ================= MARCA D'ÁGUA ================= */
let wmFile = null;
const today = () => new Date().toLocaleDateString('pt-BR');
$('#wm-date').textContent = today();
const wmText = () => N.wmTexto($('#wm-text').value, today(), $('#wm-usedate').checked);
const checkWm = () => { $('#go-watermark').disabled = !wmFile || !wmText(); };
['#wm-text', '#wm-usedate'].forEach(s => $(s).addEventListener('input', checkWm));
$('#wm-usedate').addEventListener('change', checkWm);
let wmBase = null; // 1ª página desenhada + tamanho em pontos
const corWm = { gray: 'rgb(89,89,97)', red: 'rgb(204,26,26)', blue: 'rgb(26,64,191)' };
function previaMarca(){
  const box = $('#wm-prev'); box.hidden = !wmBase; if (!wmBase) return;
  const { base, W, H } = wmBase, c = $('canvas', box), dpr = Math.min(3, devicePixelRatio || 1), alt = 230, larg = Math.round(alt * W / H), k = larg / W;
  c.width = larg * dpr; c.height = alt * dpr; c.style.width = larg + 'px'; c.style.height = alt + 'px';
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr); ctx.drawImage(base, 0, 0, larg, alt);
  const texto = wmText(); if (!texto) return;
  const fonte = sz => 'bold ' + (sz * k) + 'px Helvetica, Arial, sans-serif';
  const larguraEm = sz => { ctx.font = fonte(sz); return ctx.measureText(texto).width / k; };
  ctx.fillStyle = corWm[opts.wcol]; ctx.globalAlpha = +opts.wop;
  for (const p of N.wmLayout(W, H, 0, larguraEm, opts.wpos === 'tile' ? 'tile' : 'center')){
    ctx.save(); ctx.translate(p.x * k, (H - p.y) * k); ctx.rotate(-p.ang * Math.PI / 180); ctx.font = fonte(p.size); ctx.fillText(texto, 0, 0); ctx.restore();
  }
}
['#wm-text', '#wm-usedate'].forEach(s => $(s).addEventListener('input', previaMarca)); $('#wm-usedate').addEventListener('change', previaMarca);
['wpos', 'wop', 'wcol'].forEach(k => $('[data-opt=' + k + ']').addEventListener('click', () => setTimeout(previaMarca, 0)));
handlers.watermark = async files => {
  hideResult('watermark'); const o = await openForEdit(files[0], 'watermark'); if (!o) return; wmFile = o;
  try{ const doc = await openPdfJs(o.bytes), pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1 }), base = await thumbInto(document.createElement('div'), doc, 1, 600); doc.destroy(); wmBase = base ? { base, W: vp.width, H: vp.height } : null; }catch(_){ wmBase = null; }
  previaMarca();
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
      const { width: W, height: H } = page.getSize();
      for (const p of N.wmLayout(W, H, page.getRotation().angle || 0, sz => font.widthOfTextAtSize(text, sz), tile ? 'tile' : 'center'))
        page.drawText(text, { x: p.x, y: p.y, size: p.size, font, color: col, opacity: op, rotate: PDFLib.degrees(p.ang) });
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

/* ================= começo ================= */
route();

/* ================= offline ================= */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
