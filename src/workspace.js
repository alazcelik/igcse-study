/* =====================================================================
   Interactive past-paper workspace: PDF viewer, pen, answer sheet,
   mark-scheme checking (auto for multiple choice)
   ===================================================================== */
let PDFJS = null;
async function pdfjs() {
  if (PDFJS) return PDFJS;
  const lib = document.getElementById('pdfjs-lib'), wk = document.getElementById('pdfjs-worker');
  const url = lib ? URL.createObjectURL(new Blob([lib.textContent], { type: 'text/javascript' })) : 'pdf.min.mjs';
  PDFJS = await import(url);
  PDFJS.GlobalWorkerOptions.workerSrc = wk ? URL.createObjectURL(new Blob([wk.textContent], { type: 'text/javascript' })) : 'pdf.worker.min.mjs';
  return PDFJS;
}
async function loadPdf(file) {
  const b = typeof getPdfBlob === 'function' ? await getPdfBlob(file) : await idb.get(file);
  if (!b) return null;
  const lib = await pdfjs();
  return lib.getDocument({ data: new Uint8Array(await b.arrayBuffer()), isEvalSupported: false }).promise;
}
async function pdfLines(doc) {
  const pages = [];
  const lib = await pdfjs();
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), tc = await pg.getTextContent(), vw = pg.getViewport({ scale: 1 });
    const items = [];
    tc.items.forEach(it => {
      if (!it.str || !it.str.trim()) return;
      // Map into the page as displayed (handles landscape pages stored rotated); y kept "up" for sorting.
      const t = lib.Util.transform(vw.transform, it.transform);
      const x0 = t[4], y = vw.height - t[5], parts = it.str.trim().split(/\s+/), cw = (it.width || 0) / Math.max(1, it.str.length);
      let off = it.str.length - it.str.trimStart().length;
      parts.forEach(p => { const at = it.str.indexOf(p, off); items.push({ x: x0 + Math.max(0, at) * cw, y, s: p }); off = at + p.length; });
    });
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of items) { let L = null; for (let j = lines.length - 1; j >= 0 && j >= lines.length - 4; j--) if (Math.abs(lines[j].y - it.y) < 3) { L = lines[j]; break; } if (L) L.items.push(it); else lines.push({ y: it.y, items: [it] }); }
    lines.forEach(l => l.items.sort((a, b) => a.x - b.x));
    pages.push({ w: vw.width, h: vw.height, lines });
  }
  return pages;
}
const ROMAN = '(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)';
function parseQP(pages) {
  const parts = []; let q = 0, a = '', r = '', buf = '';
  const add = m => { if (!q) return; const l = `${q}${a ? `(${a})` : ''}${r ? `(${r})` : ''}`; let p = parts.find(x => x.l === l); if (p) p.max += m; else parts.push(p = { l, max: m, t: '' }); p.t = (p.t + ' ' + buf).replace(/\s+/g, ' ').trim().slice(-900); buf = ''; };
  pages.forEach((pg, pi) => {
    if (pi === 0) return;
    pg.lines.forEach(L => {
      const it = L.items, f = it[0];
      if (f && f.x < pg.w * 0.13 && /^\d{1,2}$/.test(f.s) && +f.s === q + 1 && !(it[1] && /^[.…_]{3,}/.test(it[1].s))) { q++; a = ''; r = ''; }
      // Question wording (for the AI examiner): skip answer lines, page furniture and blank-space notes.
      const txt = it.map(t => t.s).filter(w => !/^[.…_]{3,}/.test(w) && !/^\[\d{1,2}\]$/.test(w)).join(' ');
      if (txt && !/UCLES|DO NOT WRITE|BLANK PAGE|Turn over|^\d{1,2}$/i.test(txt)) buf += ' ' + txt;
      it.forEach(t => {
        let m;
        if ((m = t.s.match(new RegExp(`^\\((${ROMAN})\\)$`))) && a && t.x < pg.w * 0.32) r = m[1];
        else if ((m = t.s.match(/^\(([a-h])\)$/)) && t.x < pg.w * 0.26) { a = m[1]; r = ''; }
        else if ((m = t.s.match(/^\[(\d{1,2})\]$/)) && t.x > pg.w * 0.6) add(+m[1]);
      });
    });
  });
  return parts.length >= 2 ? parts : null;
}
function parseMS(pages) {
  const key = {}; let started = false;
  pages.forEach(pg => pg.lines.forEach(L => {
    const toks = L.items.map(t => t.s);
    if (toks.some(t => /^question$/i.test(t)) && toks.some(t => /^answer$/i.test(t))) started = true;
    if (!started) return;
    for (let i = 0; i < toks.length - 1; i++) {
      const n = +toks[i];
      if (/^\d{1,2}$/.test(toks[i]) && n >= 1 && n <= 60 && /^[A-D]$/.test(toks[i + 1]) && !key[n]) key[n] = toks[i + 1];
    }
  }));
  // Written parts. Cambridge mark schemes are a table: Question | Answer | Marks | Guidance.
  // Column headings are centred, so the columns are worked out from the rows themselves.
  const FULL = new RegExp(`^(\\d{1,2})((?:\\([a-h]\\))?(?:\\(${ROMAN}\\))?(?:\\([a-z]\\))?)$`, 'i');
  const SUB = new RegExp(`^((?:\\([a-h]\\))?(?:\\(${ROMAN}\\))?)$`, 'i');
  const junk = L => L.items.some(t => t.s === '©' || /^PUBLISHED$/.test(t.s)) || (L.items.length <= 8 && L.items.some(t => /^Page$/.test(t.s)) && L.items.some(t => /^of$/.test(t.s))) || (L.items.length <= 9 && L.items.some(t => /^Scheme$/.test(t.s)) && L.items.some(t => /^(Mark|IGCSE)$/.test(t.s)));
  const isHdr = L => { const w = L.items.map(t => t.s.toLowerCase()); return w.includes('question') && w.some(x => /^answers?$/.test(x)) && w.some(x => /^marks?$/.test(x)); };
  const rows = []; let on = false;
  pages.forEach(pg => pg.lines.forEach(L => {
    if (isHdr(L)) { on = true; rows.push({ hdr: true }); return; }
    if (!on || junk(L)) return;
    rows.push({ L, w: pg.w });
  }));
  const mode = (arr, tol = 6) => { if (!arr.length) return null; let best = null, bc = 0; arr.forEach(x => { const c = arr.filter(y => Math.abs(y - x) <= tol).length; if (c > bc) { bc = c; best = x; } }); return bc ? arr.filter(y => Math.abs(y - best) <= tol).reduce((a, b) => a + b, 0) / bc : null; };
  // 1. label column: lines whose first token is a full label like 3(b)(ii)
  const strong = rows.filter(r => r.L && /^\d{1,2}\(/.test(r.L.items[0].s) && FULL.test(r.L.items[0].s) && r.L.items[0].x < r.w * 0.25);
  const bareish = rows.filter(r => r.L && FULL.test(r.L.items[0].s) && r.L.items[0].x < r.w * 0.25);
  const labX = mode((strong.length >= 3 ? strong : bareish).map(r => r.L.items[0].x), 10);
  if (labX === null) return { key: Object.keys(key).length >= 10 ? key : null, parts: null };
  const isLab = r => { const f = r.L.items[0]; return Math.abs(f.x - labX) <= 14 && (FULL.test(f.s) || (SUB.test(f.s) && f.s.startsWith('('))); };
  const labRows = rows.filter(r => r.L && isLab(r));
  // 2. answer column: where the text after the label starts; 3. marks column: the small whole numbers lined up in one column
  const ansX = mode(labRows.filter(r => r.L.items[1]).map(r => r.L.items[1].x), 8) || labX + 40;
  const markCands = [];
  // Marks are plain numbers (maths, biology) or codes like B1 / M1 / A2 / C1 (physics).
  const MK = /^(?:\d{1,2}|[BMAC]\d{1,2})$/;
  labRows.forEach(r => r.L.items.slice(1).forEach(t => { if (MK.test(t.s) && +t.s.replace(/\D/g, '') > 0 && +t.s.replace(/\D/g, '') <= 20 && t.x > ansX + 20) markCands.push(t.x); }));
  const markX = mode(markCands, 7);
  const parts = []; let cur = null, qn = '';
  const partFor = l => { let p = parts.find(x => x.l === l); if (!p) { p = { l, max: 0, a: '', g: '', num: 0, code: 0 }; parts.push(p); } return p; };
  rows.forEach(r => {
    if (r.hdr || !r.L) return;
    let it = r.L.items;
    if (isLab(r)) {
      const f = it[0].s.replace(/\s+/g, ''); let m;
      if ((m = f.match(FULL))) { qn = m[1]; cur = partFor((m[1] + m[2]).toLowerCase()); }
      else if (qn) { const base = cur ? (cur.l.match(/^\d+(\([a-h]\))?/i) || [qn])[0] : qn; cur = partFor((/^\([a-h]\)/i.test(f) ? qn + f : base + f).toLowerCase()); }
      it = it.slice(1);
    }
    if (!cur) return;
    const inMark = t => markX !== null && Math.abs(t.x - markX) <= 14;
    const ans = it.filter(t => t.x < (markX !== null ? markX - 14 : 1e9)).map(t => t.s).join(' ');
    const gd = it.filter(t => markX !== null && t.x > markX + 14).map(t => t.s).join(' ');
    const mk = it.filter(inMark).map(t => t.s);
    if (ans) cur.a += (cur.a ? '\n' : '') + ans;
    if (gd) cur.g += (cur.g ? '\n' : '') + gd;
    // C marks are "compensation" marks already included in the A mark, so they don't add to the total.
    // Maths: a plain number is the part's total; otherwise add up the B/M/A marks of each line.
    const tok = mk.find(t => MK.test(t) && !/^C/.test(t));
    if (tok) { const n = +tok.replace(/\D/g, ''); if (n > 0 && n <= 20) { if (/^\d/.test(tok)) cur.num += n; else cur.code += n; } }
  });
  parts.forEach(p => { p.max = p.num || p.code; delete p.num; delete p.code; });
  const good = parts.filter(p => p.max > 0);
  return { key: Object.keys(key).length >= 10 ? key : null, parts: good.length >= 2 ? good : null };
}

/* ---------- workspace state ---------- */
function work(k) {
  S.papers[k] = S.papers[k] || { attempts: [] };
  const w = S.papers[k].work = S.papers[k].work || {};
  w.ans = w.ans || {}; w.mcq = w.mcq || {}; w.marks = w.marks || {}; w.manual = w.manual || []; w.t = w.t || { acc: 0, start: null };
  return w;
}
const wsEl = () => document.getElementById('ws');
const wsElapsed = w => w.t.acc + (w.t.start ? Date.now() - w.t.start : 0);
function wsInfo(k) {
  const o = parseKey(k), comp = compsFor(o.c, o.y).find(p => p.paper === o.p) || { paper: o.p, name: '', minutes: 90, marks: null, type: 'written' };
  return { o, comp, qp: pfile(o.c, o.s, o.yy, 'qp', o.pv), ms: pfile(o.c, o.s, o.yy, 'ms', o.pv), mcq: comp.type === 'mcq' };
}
async function openWS(k, timed) {
  const inf = wsInfo(k), w = work(k);
  if (timed && !w.t.start) w.t.start = Date.now();
  U.ws = Object.assign(inf, { k, tab: 'qp', tool: 'scroll', color: '#1f4fbf', panel: false, docs: {}, qpParts: null, ms: inf.ms, msRes: null, check: !!w.checked, ink: {} });
  try { U.ws.ink = (await idb.get('ink:' + k)) || {}; } catch (e) {}
  save(); closeModal();
  renderWS();
  if (w.checked && S.pdfs[inf.ms]) loadMS(true);
}
function closeWS() {
  const ws = U.ws; if (!ws) return;
  const w = work(ws.k); if (w.t.start) { w.t.acc += Date.now() - w.t.start; w.t.start = null; }
  save(); U.ws = null; wsEl().innerHTML = ''; document.body.classList.remove('noscroll'); rerender();
}
function renderWS() {
  const ws = U.ws, { o, comp } = ws;
  document.body.classList.add('noscroll');
  wsEl().innerHTML = `<div class="ws ${ws.panel ? 'panel-open' : ''} ${penSeen() && isIOS() ? 'pencil' : ''}" id="wsroot">
  <header class="wsh">
    <button class="ib" data-act="wsclose" aria-label="Close paper">${ic('back')}</button>
    <div class="grow" style="min-width:0"><p class="b sm ell">${esc(SUBJ[o.c].name)} · ${SESS[o.s]} ${o.y} · Paper ${o.pv}</p><button class="xs mu ell tbtn" id="wstimer" data-act="wstimerbtn" aria-label="Start or pause the timer">${fmtMin(comp.minutes || 90)}</button></div>
    <div class="seg" role="tablist"><button role="tab" class="${ws.tab === 'qp' ? 'on' : ''}" data-act="wstab" data-t="qp">Paper</button><button role="tab" class="${ws.tab === 'ms' ? 'on' : ''}" data-act="wstab" data-t="ms">Mark scheme</button></div>
  </header>
  <div class="wsbar">
    <div class="seg"><button class="${ws.tool === 'scroll' ? 'on' : ''}" data-act="wstool" data-t="scroll" aria-label="Scroll">Scroll</button><button class="${ws.tool === 'pen' ? 'on' : ''}" data-act="wstool" data-t="pen">Pen</button><button class="${ws.tool === 'erase' ? 'on' : ''}" data-act="wstool" data-t="erase">Eraser</button></div>
    ${['#1f4fbf', '#c92a2a', '#1a1d29', '#2f9e44'].map(c => `<button class="dot ${ws.color === c ? 'on' : ''}" style="background:${c}" data-act="wscolor" data-c="${c}" aria-label="Pen colour"></button>`).join('')}
    <button class="btn sm ghost" data-act="wsundo">Undo</button>
    <button class="btn sm ghost hidephone" data-act="wstimerbtn" id="wstbtn">${work(ws.k).t.start ? 'Pause timer' : 'Start timer'}</button>
  </div>
  <button class="btn pri wsans" data-act="wspanel">${ws.panel ? 'Hide answers' : 'Answers'}</button>
  <div class="wsbody"><div class="wsdoc" id="wsdoc"></div><aside class="wspanel" id="wspanel"></aside></div></div>`;
  renderPanel(); loadDoc(ws.tab); tickWS();
}
function tickWS() {
  const ws = U.ws, el = document.getElementById('wstimer'); if (!ws || !el) return;
  const w = work(ws.k), tot = (ws.comp.minutes || 90) * 60, el2 = Math.round(wsElapsed(w) / 1000), left = tot - el2, ab = Math.abs(left);
  const t = `${Math.floor(ab / 3600) ? Math.floor(ab / 3600) + ':' : ''}${z2(Math.floor(ab % 3600 / 60))}:${z2(ab % 60)}`;
  el.textContent = el2 === 0 && !w.t.start ? `${fmtMin(ws.comp.minutes || 90)} · ${ws.comp.marks || '?'} marks · tap to start timer` : left >= 0 ? `${t} left${w.t.start ? '' : ' (paused)'}` : `${t} over time${w.t.start ? '' : ' (paused)'}`;
  el.style.color = left < 0 ? 'var(--red)' : '';
}
setInterval(() => { if (U.ws) tickWS(); }, 1000);

/* ---------- documents ---------- */
async function loadDoc(tab) {
  const ws = U.ws, f = tab === 'qp' ? ws.qp : ws.ms, box = document.getElementById('wsdoc');
  if (!box) return;
  if (!S.pdfs[f]) {
    box.innerHTML = `<div class="addpdf card col" style="gap:12px;max-width:520px;margin:24px auto">
      <h2>${tab === 'qp' ? 'Add the question paper' : 'Add the mark scheme'}</h2>
      <p class="sm mu" style="line-height:1.55">Save <b>${f}.pdf</b> on this device once, then add it here. It's stored inside the app and works offline after that.</p>
      <button class="btn pri" data-act="wsattach" data-f="${f}">${ic('up', 'width="18" height="18"')} Choose the PDF file</button>
      <button class="btn" data-act="wsfind" data-f="${f}">${ic('ext', 'width="16" height="16"')} Find ${f}.pdf online</button>
      ${tab === 'qp' ? '<p class="xs mu" style="line-height:1.5">Got a printed copy? You can still use the answer sheet without the PDF.</p>' : `<p class="xs mu" style="line-height:1.5">${ws.mcq ? 'With the mark scheme added, your multiple-choice answers are marked automatically.' : 'With the mark scheme added, each question shows the marking points next to your answer.'}</p>`}
    </div>`;
    return;
  }
  box.innerHTML = '<div class="empty">Opening PDF…</div>';
  let doc = ws.docs[tab];
  try { if (!doc) { doc = await loadPdf(f); ws.docs[tab] = doc; } } catch (e) { doc = null; }
  if (U.ws !== ws || ws.tab !== tab) return;
  if (!doc) { box.innerHTML = `<div class="empty">Couldn't open this PDF. <button class="btn sm" data-act="wsattach" data-f="${f}">Choose it again</button></div>`; return; }
  box.innerHTML = '';
  const W = Math.min(box.clientWidth - 16, 1100);
  const p1 = await doc.getPage(1), ratio = p1.getViewport({ scale: 1 }).height / p1.getViewport({ scale: 1 }).width;
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.dataset.done) { e.target.dataset.done = 1; renderPage(e.target, doc, +e.target.dataset.p, W, tab); } }), { root: box, rootMargin: '800px 0px' });
  for (let i = 1; i <= doc.numPages; i++) {
    const d = document.createElement('div'); d.className = 'pg'; d.dataset.p = i; d.style.width = W + 'px'; d.style.height = Math.round(W * ratio) + 'px';
    box.appendChild(d); io.observe(d);
  }
  if (tab === 'qp' && !ws.mcq && !ws.qpParts) pdfLines(doc).then(parseQP).then(p => { if (U.ws === ws) { ws.qpParts = p || []; renderPanel(); } }).catch(() => {});
}
async function renderPage(div, doc, i, W, tab) {
  const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), dpr = Math.min(2.5, window.devicePixelRatio || 1), vp = pg.getViewport({ scale: W / v1.width * dpr });
  const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; cv.style.width = W + 'px'; cv.style.height = vp.height / dpr + 'px';
  div.style.height = vp.height / dpr + 'px'; div.appendChild(cv);
  await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  if (tab === 'qp') {
    const ink = document.createElement('canvas'); ink.className = 'ink'; ink.width = vp.width; ink.height = vp.height; ink.style.width = W + 'px'; ink.style.height = vp.height / dpr + 'px';
    ink.dataset.p = i; div.appendChild(ink); bindInk(ink, i); drawInk(ink, i);
  }
}
function drawInk(cv, p) {
  const ctx = cv.getContext('2d'), st = (U.ws && U.ws.ink[p]) || [];
  ctx.clearRect(0, 0, cv.width, cv.height); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  st.forEach(s => { ctx.strokeStyle = s.c; ctx.lineWidth = s.w * cv.width; ctx.beginPath(); for (let i = 0; i < s.p.length; i += 2) { const x = s.p[i] * cv.width, y = s.p[i + 1] * cv.height; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } if (s.p.length === 2) ctx.lineTo(s.p[0] * cv.width + .5, s.p[1] * cv.height); ctx.stroke(); });
}
let inkT = null;
function saveInk() { clearTimeout(inkT); const ws = U.ws; inkT = setTimeout(() => { if (ws) idb.put('ink:' + ws.k, ws.ink).catch(() => {}); }, 500); }
/* Apple Pencil / stylus: the pen always draws; once a pen has been seen, fingers and palms
   only scroll (palm rejection). iPadOS: preventDefault on stylus touches stops Safari from
   selecting, dragging or scrolling the page under the Pencil. */
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function penSeen() { return !!(S.settings && S.settings.penSeen); }
function markPenSeen() {
  if (penSeen()) return;
  S.settings.penSeen = true; save();
  const r = document.getElementById('wsroot'); if (r && isIOS()) r.classList.add('pencil');
  toast('Apple Pencil found: the Pencil writes, your fingers scroll');
}
let penDownAt = 0;
function bindInk(cv, p) {
  let cur = null, rect = null, pid = null;
  const pt = e => [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  const erase = xy => { const st = U.ws.ink[p] || [], r = 0.018; const keep = st.filter(s => { for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] - xy[0], (s.p[i + 1] - xy[1]) * cv.height / cv.width) < r) return false; return true; }); if (keep.length !== st.length) { U.ws.ink[p] = keep; drawInk(cv, p); } };
  const stylusTouch = e => [...e.changedTouches].some(t => t.touchType === 'stylus');
  // iPad: stop the long-press selection / drag / scroll that Safari starts under the Pencil.
  cv.addEventListener('touchstart', e => { if (stylusTouch(e)) { e.preventDefault(); markPenSeen(); } }, { passive: false });
  cv.addEventListener('touchmove', e => { if (stylusTouch(e) || (cur && pid !== null)) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', e => {
    if (!U.ws || cur) return;
    const pen = e.pointerType === 'pen';
    if (pen) { markPenSeen(); penDownAt = Date.now(); }
    const tool = U.ws.tool;
    if (!pen) {
      // Fingers: draw only before any pen has been used, and only with the pen/eraser tool selected.
      if (tool === 'scroll' || penSeen() || Date.now() - penDownAt < 600) return;
    }
    e.preventDefault(); rect = cv.getBoundingClientRect(); pid = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    if (tool === 'erase' || (pen && e.button === 5)) { cur = 'erase'; erase(pt(e)); return; }   // button 5 = stylus eraser end
    const pr = pen && e.pressure > 0 ? 0.55 + e.pressure * 0.9 : 1;
    cur = { c: U.ws.color, w: (pen ? 2.0 : 2.6) / rect.width * pr, p: pt(e) };
    (U.ws.ink[p] = U.ws.ink[p] || []).push(cur); (U.ws.inkHist = U.ws.inkHist || []).push(p); drawInk(cv, p);
  });
  cv.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== pid) return; e.preventDefault();
    if (cur === 'erase') { erase(pt(e)); return; }
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const ctx = cv.getContext('2d'); ctx.strokeStyle = cur.c; ctx.lineWidth = cur.w * cv.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
    ctx.moveTo(cur.p[cur.p.length - 2] * cv.width, cur.p[cur.p.length - 1] * cv.height);
    evs.forEach(ev => { const q = pt(ev); cur.p.push(q[0], q[1]); ctx.lineTo(q[0] * cv.width, q[1] * cv.height); });
    ctx.stroke();
  });
  const end = e => { if (e.pointerId !== pid) return; if (e.pointerType === 'pen') penDownAt = Date.now(); if (cur) { cur = null; saveInk(); } pid = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  ['contextmenu', 'selectstart', 'dragstart'].forEach(t => cv.addEventListener(t, e => e.preventDefault()));
}

/* ---------- mark scheme ---------- */
async function loadMS(quiet) {
  const ws = U.ws;
  if (!S.pdfs[ws.ms]) { if (!quiet) { ws.tab = 'ms'; renderWS(); toast('Add the mark scheme first'); } return null; }
  if (ws.msRes) return ws.msRes;
  try {
    let doc = ws.docs.ms; if (!doc) { doc = await loadPdf(ws.ms); ws.docs.ms = doc; }
    ws.msRes = parseMS(await pdfLines(doc));
  } catch (e) { ws.msRes = { key: null, parts: null }; }
  if (U.ws === ws) renderPanel();
  return ws.msRes;
}
function wsParts() {
  const ws = U.ws, w = work(ws.k);
  let parts = (ws.qpParts && ws.qpParts.length ? ws.qpParts : null) || (ws.msRes && ws.msRes.parts) || null;
  parts = parts ? parts.map(p => Object.assign({}, p)) : [];
  if (ws.msRes && ws.msRes.parts) parts.forEach(p => { const m = ws.msRes.parts.find(x => x.l === p.l); if (m) { p.a = m.a; p.g = m.g; if (!p.max) p.max = m.max; } });
  if (ws.qpParts) parts.forEach(p => { const q = ws.qpParts.find(x => x.l === p.l); if (q && q.t) p.t = q.t; });
  w.manual.forEach(l => { if (!parts.find(p => p.l === l)) parts.push({ l, max: 0, manual: true }); });
  return parts;
}
function mcqCount(ws) { return (ws.msRes && ws.msRes.key && Math.max(...Object.keys(ws.msRes.key).map(Number))) || ws.comp.marks || 40; }
function numIn(s) { return (String(s || '').replace(/(\d),(\d{3})/g, '$1$2').match(/-?\d+(?:\.\d+)?/g) || []).map(Number); }
function renderPanel() {
  const ws = U.ws, el = document.getElementById('wspanel'); if (!ws || !el) return;
  const w = work(ws.k);
  let body = '', score = null, max = null;
  if (ws.mcq) {
    const n = mcqCount(ws), key = ws.msRes && ws.msRes.key, chk = ws.check && key;
    let right = 0;
    body = `<div class="mcq">${Array.from({ length: n }, (_, i) => {
      const q = i + 1, mine = w.mcq[q], ok = chk && mine === key[q];
      if (ok) right++;
      return `<div class="mrow ${chk ? (ok ? 'ok' : 'bad') : ''}"><span class="qn">${q}</span>${'ABCD'.split('').map(L => `<button class="opt ${mine === L ? 'on' : ''} ${chk && key[q] === L ? 'key' : ''}" data-act="wsmcq" data-q="${q}" data-l="${L}" aria-pressed="${mine === L}" aria-label="Question ${q} ${L}">${L}</button>`).join('')}${chk ? `<span class="res">${ok ? '✓' : key[q] ? '✗ ' + key[q] : '?'}</span>` : ''}</div>`;
    }).join('')}</div>`;
    if (chk) { score = right; max = Object.keys(key).length; }
  } else {
    const parts = wsParts();
    if (ws.check) { score = 0; max = 0; }
    body = parts.length ? parts.map(p => {
      const id = p.l, a = w.ans[id] || '', mk = w.marks[id];
      if (ws.check) { max += p.max || 0; score += +mk || 0; }
      return `<div class="part"><div class="row sp"><p class="b">Q${esc(id)}</p>${p.max ? `<span class="tag">${p.max} mark${p.max > 1 ? 's' : ''}</span>` : ''}</div>
      <textarea class="in" rows="2" data-inp="wsans" data-l="${esc(id)}" placeholder="Your answer (or write it on the paper)">${esc(a)}</textarea>
      ${ws.check ? `${p.a ? `<div class="msbox"><p class="lbl">Mark scheme</p><p class="sm" style="white-space:pre-wrap">${esc(p.a)}</p>${p.g ? `<p class="xs mu" style="margin-top:6px;white-space:pre-wrap">${esc(p.g)}</p>` : ''}</div>` : '<p class="xs mu">Compare with the Mark scheme tab.</p>'}${autoFbHtml(w, p)}
      <div class="row" style="gap:8px"><span class="sm mu">Your marks</span><button class="ib sm" data-act="wsmark" data-l="${esc(id)}" data-d="-1" aria-label="One mark less">−</button><b style="min-width:42px;text-align:center">${mk ?? '–'}${p.max ? ' / ' + p.max : ''}</b><button class="ib sm" data-act="wsmark" data-l="${esc(id)}" data-d="1" data-max="${p.max || 99}" aria-label="One mark more">+</button></div>` : ''}
    </div>`;
    }).join('') : `<p class="sm mu" style="line-height:1.5">${ws.qpParts === null && S.pdfs[ws.qp] ? 'Reading the paper to find the questions…' : 'Add the question numbers you answer, or add the question paper and the questions appear here automatically.'}</p>`;
    body += `<div class="row" style="margin-top:10px"><input class="in" id="wsnewq" placeholder="e.g. 3(b)(ii)" aria-label="Question number" style="flex:1"><button class="btn sm" data-act="wsaddq">Add question</button></div>`;
  }
  const keyMissing = ws.check && ws.mcq && !(ws.msRes && ws.msRes.key);
  el.innerHTML = `<div class="wsph"><h3>Answer sheet</h3>${score !== null ? `<span class="tag ${max && score / max >= .7 ? 'grn' : max && score / max >= .5 ? 'amb' : 'red'}">${score} / ${max}${max ? ' · ' + Math.round(score / max * 100) + '%' : ''}</span>` : `<span class="xs mu">${ws.mcq ? Object.keys(w.mcq).length + ' answered' : 'saved automatically'}</span>`}</div>
  ${keyMissing ? `<div class="alert" style="margin-bottom:10px">Couldn't read the answers from this mark scheme. Type the key instead (e.g. BCDA…):<input class="in" id="wskey" style="margin-top:8px" placeholder="BCDAAB…"><button class="btn sm" data-act="wskey" style="margin-top:8px">Use this key</button></div>` : ''}
  ${ws.check && !ws.mcq && ws.msRes && !ws.msRes.parts && S.pdfs[ws.ms] ? '<div class="alert blu" style="margin-bottom:10px">This mark scheme is a layout the app can\'t split by question — open the Mark scheme tab and give yourself marks below.</div>' : ''}
  ${ws.check && !ws.mcq && ws.aiBusy ? '<div class="alert blu" style="margin-bottom:10px">The AI examiner is marking your answers… (the offline marks below are shown until it\'s done)</div>' : ''}
  ${ws.check && !ws.mcq && ws.aiNote ? `<div class="alert" style="margin-bottom:10px">${esc(ws.aiNote)}</div>` : ''}
  ${ws.check && !ws.mcq && !aiOn() && ws.msRes && ws.msRes.parts ? '<p class="xs mu" style="margin-bottom:10px;line-height:1.5">Marked automatically by matching key points. For more accurate marking of written answers, turn on the AI examiner in Settings → Automatic marking.</p>' : ''}
  ${body}
  ${ws.check && !ws.mcq && ws.msRes && ws.msRes.parts ? `<button class="btn sm blk" data-act="wsremark" style="margin-top:10px" ${ws.aiBusy ? 'disabled' : ''}>Mark all again</button>` : ''}
  <div class="wsfoot">${ws.check ? `<button class="btn blk" data-act="wsuncheck">Back to answering</button><button class="btn pri blk" data-act="wsfinish">Finish &amp; save score</button>` : `<button class="btn pri blk" data-act="wscheck">${ic('info', 'width="16" height="16"')} Check with the mark scheme</button>`}</div>`;
}
async function wsCheck() {
  const ws = U.ws, w = work(ws.k);
  if (!S.pdfs[ws.ms]) { ws.tab = 'ms'; renderWS(); toast('Add the mark scheme to check your answers'); return; }
  if (w.t.start) { w.t.acc += Date.now() - w.t.start; w.t.start = null; }
  ws.check = true; w.checked = true; save();
  const el = document.getElementById('wspanel'); if (el) el.innerHTML = '<div class="empty">Reading the mark scheme…</div>';
  const res = await loadMS(true);
  if (!ws.panel && innerWidth < 900) ws.panel = true;
  if (!ws.mcq && res && res.parts) { const run = autoMarkPaper(false); renderWS(); await run; return; }
  renderWS();
}
function wsFinish() {
  const ws = U.ws, w = work(ws.k), mins = Math.round(wsElapsed(w) / MIN);
  let sc = 0, mx = 0; const rows = [];
  if (ws.mcq) {
    const key = (ws.msRes && ws.msRes.key) || {};
    Object.keys(key).forEach(q => { mx++; if (w.mcq[q] === key[q]) sc++; else rows.push({ q, n: `Correct answer: ${key[q]} (I chose ${w.mcq[q] || 'nothing'})`, t: '' }); });
  } else {
    wsParts().forEach(p => { const m = +w.marks[p.l] || 0; sc += m; mx += p.max || 0; if (p.max && m < p.max) rows.push({ q: p.l, n: (p.a ? 'Mark scheme: ' + p.a.replace(/\s+/g, ' ').slice(0, 220) : 'Check the mark scheme') + (w.ans[p.l] ? '\nMy answer: ' + w.ans[p.l].slice(0, 120) : ''), t: '' }); });
  }
  if (!mx) mx = ws.comp.marks || 0;
  U.mist = { k: ws.k, s: String(sc), m: String(mx || ''), rows: rows.length ? rows.slice(0, 25) : [{}], fromWS: true };
  scoreSheet(ws.k, mins);
}
function wsAfterSave(k) {
  if (!U.ws || U.ws.k !== k) return;
  S.papers[k].work = null; idb.del('ink:' + k).catch(() => {});
  U.ws = null; wsEl().innerHTML = ''; document.body.classList.remove('noscroll');
}
Object.assign(ACT, {
  wsclose: () => closeWS(),
  wstab: el => { U.ws.tab = el.dataset.t; renderWS(); },
  wstool: el => { U.ws.tool = el.dataset.t; document.getElementById('wsroot').dataset.tool = U.ws.tool; document.querySelectorAll('[data-act=wstool]').forEach(b => b.classList.toggle('on', b.dataset.t === U.ws.tool)); },
  wscolor: el => { U.ws.color = el.dataset.c; if (U.ws.tool !== 'pen') ACT.wstool({ dataset: { t: 'pen' } }); document.querySelectorAll('.dot').forEach(b => b.classList.toggle('on', b.dataset.c === U.ws.color)); },
  wsundo: () => { const h = U.ws.inkHist || [], p = h.pop(); if (!p) return; (U.ws.ink[p] || []).pop(); const cv = document.querySelector(`.ink[data-p="${p}"]`); if (cv) drawInk(cv, p); saveInk(); },
  wstimerbtn: el => { const w = work(U.ws.k); if (w.t.start) { w.t.acc += Date.now() - w.t.start; w.t.start = null; } else w.t.start = Date.now(); save(); const tb = document.getElementById('wstbtn'); if (tb) tb.textContent = w.t.start ? 'Pause timer' : 'Start timer'; tickWS(); },
  wspanel: () => { U.ws.panel = !U.ws.panel; document.getElementById('wsroot').classList.toggle('panel-open', U.ws.panel); document.querySelector('.wsans').textContent = U.ws.panel ? 'Hide answers' : 'Answers'; },
  wsmcq: el => { const w = work(U.ws.k), q = el.dataset.q; if (U.ws.check) return; w.mcq[q] = w.mcq[q] === el.dataset.l ? undefined : el.dataset.l; if (!w.mcq[q]) delete w.mcq[q]; save(); el.parentNode.querySelectorAll('.opt').forEach(b => { b.classList.toggle('on', b.dataset.l === w.mcq[q]); b.setAttribute('aria-pressed', b.dataset.l === w.mcq[q]); }); const h = document.querySelector('.wsph .xs'); if (h) h.textContent = Object.keys(w.mcq).length + ' answered'; },
  wsmark: el => { const w = work(U.ws.k), l = el.dataset.l, d = +el.dataset.d; const v = Math.max(0, Math.min(+el.dataset.max || 99, (+w.marks[l] || 0) + d)); w.marks[l] = v; save(); const y = document.getElementById('wspanel').scrollTop; renderPanel(); document.getElementById('wspanel').scrollTop = y; },
  wsaddq: () => { const i = document.getElementById('wsnewq'), v = i.value.replace(/\s+/g, '').toLowerCase(); if (!v) return; const w = work(U.ws.k); if (!w.manual.includes(v)) w.manual.push(v); save(); renderPanel(); },
  wscheck: () => wsCheck(),
  wsuncheck: () => { U.ws.check = false; work(U.ws.k).checked = false; save(); renderPanel(); },
  wsfinish: () => wsFinish(),
  wskey: () => { const v = (document.getElementById('wskey').value || '').toUpperCase().replace(/[^A-D]/g, ''); if (v.length < 5) { toast('Type at least 5 letters A–D'); return; } const key = {}; v.split('').forEach((L, i) => key[i + 1] = L); U.ws.msRes = Object.assign(U.ws.msRes || {}, { key }); renderPanel(); },
  wsattach: el => { U.attachTo = el.dataset.f; U.afterAttach = () => { if (U.ws) { U.ws.docs = {}; U.ws.msRes = null; U.ws.qpParts = null; renderWS(); } }; document.getElementById('fileIn').click(); },
  wsfind: el => window.open(paperUrl(el.dataset.f), '_blank', 'noopener')
});
