/* =====================================================================
   Learn: bite-sized lessons per topic. Mixed exercises (type the answer,
   choose, match pairs, fill the gap, true/false, exam questions), every
   answer checked straight away with feedback, XP, combos, daily goal,
   levels per topic and achievements. Results feed the flashcard schedule.
   ===================================================================== */
function L() {
  S.learn = S.learn || {};
  const o = S.learn;
  o.xp = o.xp || 0; o.day = o.day || {}; o.lvl = o.lvl || {}; o.goal = o.goal || 30; o.ach = o.ach || {}; o.miss = o.miss || []; o.lessons = o.lessons || 0; o.best = o.best || 0; o.perfect = o.perfect || 0;
  if (o.sound === undefined) o.sound = true;
  return o;
}
const LVLMAX = 5;
const xpToday = () => L().day[dkey()] || 0;
function xpStreak() { let n = 0; const d = new Date(); if (!L().day[dkey(d)]) d.setDate(d.getDate() - 1); while (L().day[dkey(d)]) { n++; d.setDate(d.getDate() - 1); } return n; }
function playerLevel(xp) { let lv = 1, need = 100, x = xp; while (x >= need) { x -= need; lv++; need = Math.round(need * 1.15); } return { lv, cur: x, need }; }
const topicKey = (c, t) => c + ':' + t;
const tlevel = (c, t) => L().lvl[topicKey(c, t)] || 0;

/* ---------- sounds (generated, no files) ---------- */
let AC = null;
function beep(kind) {
  if (!L().sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const seq = { ok: [[660, 0], [880, .09]], bad: [[220, 0], [180, .12]], done: [[523, 0], [659, .1], [784, .2], [1047, .3]], tap: [[440, 0]] }[kind] || [];
    seq.forEach(([f, t]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = kind === 'bad' ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, AC.currentTime + t); g.gain.exponentialRampToValueAtTime(.18, AC.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, AC.currentTime + t + .16); o.connect(g); g.connect(AC.destination); o.start(AC.currentTime + t); o.stop(AC.currentTime + t + .18); });
  } catch (e) {}
  if (navigator.vibrate) navigator.vibrate(kind === 'bad' ? [40, 40, 40] : kind === 'ok' ? 18 : 0);
}

/* ---------- answer checking for typed answers ---------- */
function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; }
function wordHit(w, set) { if (set.has(w)) return true; for (const x of set) { if (x.length >= 5 && w.length >= 5 && (x.startsWith(w) || w.startsWith(x))) return true; if (w.length >= 5 && lev(w, x) <= (w.length >= 8 ? 2 : 1)) return true; } return false; }
// Returns {v:'right'|'close'|'wrong', hit:[words found], miss:[words missing], typo:bool}
function checkTyped(ans, model) {
  const a = String(ans || '').trim();
  if (!a) return { v: 'wrong', hit: [], miss: [] };
  const want = numIn(model), got = numIn(a);
  if (want.length && amWords(model).filter(w => !/\d/.test(w)).length <= 2) return { v: amNumMatch(want, got) ? 'right' : 'wrong', hit: [], miss: [] };
  const core = model.replace(/\([^)]*\)/g, ' ').replace(/\be\.g\..*$/i, ' ');
  const mw = [...new Set(amWords(core))], aw = new Set(amWords(a));
  if (!mw.length) return { v: 'close', hit: [], miss: [] };
  const hit = mw.filter(w => wordHit(w, aw)), miss = mw.filter(w => !hit.includes(w));
  const r = hit.length / mw.length;
  const need = mw.length <= 2 ? 1 : mw.length <= 5 ? .6 : .45;
  return { v: r >= need ? 'right' : r >= need * .55 ? 'close' : 'wrong', hit, miss };
}
function markWords(text, words) {
  // Highlight the important words of the model answer: found (green) or missing (orange).
  const stems = new Set(words.hit), miss = new Set(words.miss);
  return esc(text).replace(/[A-Za-z][A-Za-z\-]{2,}/g, w => { const k = amStem(w.toLowerCase()); return stems.has(k) ? `<mark class="lk ok">${w}</mark>` : miss.has(k) ? `<mark class="lk no">${w}</mark>` : w; });
}

/* ---------- building a lesson ---------- */
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const shortA = s => String(s).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
function noteStatements(c, t) {
  const tp = topicOf(c, t); if (!tp) return [];
  return (tp.notes || []).filter(n => !(isCore(c) && /^\[E\]/.test(n))).map(n => n.replace(/^\[E\]\s*/, '')).flatMap(n => n.split(/(?<=[.;])\s+(?=[A-Z])/)).map(s => s.trim()).filter(s => s.length > 25 && s.length < 220);
}
function keyWord(s) {
  const ws = s.replace(/\([^)]*\)/g, ' ').match(/[A-Za-z][a-z\-]{4,}/g) || [];
  const cand = ws.filter(w => !AM_STOP.has(w.toLowerCase()) && !/^(which|their|there|these|those|about|other|where|because|during|through|between|called|using|makes|until)$/i.test(w));
  return cand.sort((a, b) => b.length - a.length)[0] || null;
}
function buildLesson(c, t, opt = {}) {
  const lvl = opt.level ?? tlevel(c, t);
  const cards = shuffle(cardsOf(c).filter(x => String(x.t) === String(t)));
  const allCards = cardsOf(c);
  const qs = shuffle(qsOf(c, t));
  const notes = shuffle(noteStatements(c, t));
  const ex = [];
  const otherAns = (x, n) => { const ok = y => y.id !== x.id && shortA(y.a) !== shortA(x.a) && shortA(y.a).length < 140; const same = shuffle(allCards.filter(y => ok(y) && y.t === x.t)); return (same.length >= n ? same : same.concat(shuffle(allCards.filter(y => ok(y) && y.t !== x.t)))).slice(0, n).map(y => shortA(y.a)); };
  const mathy = /^(0580|0606)$/.test(c);
  // card exercises: early levels recognise, later levels recall
  cards.slice(0, 7).forEach((x, i) => {
    const typeIt = mathy ? i % 3 !== 0 : lvl >= 2 ? i % 3 !== 2 : lvl === 1 ? i % 2 === 0 : i % 3 === 0;
    if (typeIt || shortA(x.a).length > 140) ex.push({ k: 'type', card: x, q: x.q, model: x.a });
    else { const opts = shuffle([shortA(x.a), ...otherAns(x, 3)]); ex.push({ k: 'pick', card: x, q: x.q, opts, ans: opts.indexOf(shortA(x.a)) }); }
  });
  const pairable = cards.filter(x => shortA(x.a).length <= 70 && x.q.length <= 90);
  if (pairable.length >= 4) ex.push({ k: 'match', pairs: pairable.slice(0, 4).map(x => ({ q: x.q, a: shortA(x.a), card: x })) });
  notes.slice(0, lvl >= 1 ? 2 : 3).forEach((s, i) => {
    const w = keyWord(s); if (!w) return;
    const pool = shuffle([...new Set(noteStatements(c, t).concat(noteStatements(c, shuffle(SUBJ[c].topics)[0].id)).map(keyWord).filter(x => x && x.toLowerCase() !== w.toLowerCase()))]).slice(0, 3);
    if (i === 0 && pool.length >= 3) ex.push({ k: 'gap', text: s, word: w, opts: shuffle([w, ...pool]), typed: lvl >= 3 });
    else if (pool.length) {
      const fake = Math.random() < .5; ex.push({ k: 'tf', text: fake ? s.replace(new RegExp(`\\b${w}\\b`), pool[0]) : s, truth: !fake, real: s });
    }
  });
  qs.filter(q => q.type !== 'text' || lvl >= 1).slice(0, lvl >= 2 ? 3 : 2).forEach(q => ex.push({ k: 'pq', pq: q }));
  let out = shuffle(ex).slice(0, opt.size || 10);
  // start gently: put a recognition exercise first
  out.sort((a, b) => (b === out[0] ? 0 : 0) || 0);
  const firstEasy = out.findIndex(e => e.k === 'pick' || e.k === 'tf'); if (firstEasy > 0) out.unshift(out.splice(firstEasy, 1)[0]);
  return out;
}
function buildMistakes() {
  const ids = L().miss.slice(-30), all = allMine();
  return shuffle(ids.map(id => all[id]).filter(Boolean)).slice(0, 10).map(x => ({ k: 'type', card: x, q: x.q, model: x.a }));
}
function buildMix(codes) {
  const out = [];
  shuffle(codes).forEach(c => { const tp = shuffle(SUBJ[c].topics.filter(t => !(t.ext && isCore(c)))).slice(0, 2); tp.forEach(t => out.push(...buildLesson(c, t.id, { size: 3 }))); });
  return shuffle(out).slice(0, 12);
}

/* ---------- running a lesson ---------- */
function startLesson(ex, meta) {
  if (!ex.length) { toast('Nothing to practise here yet'); return; }
  U.ls = { ex, i: 0, meta, ok: 0, done: 0, combo: 0, best: 0, xp: 0, retry: new Set(), start: Date.now(), st: null, wrong: [] };
  document.body.classList.add('noscroll');
  renderLesson();
}
function lsEl() { let el = document.getElementById('lesson'); if (!el) { el = document.createElement('div'); el.id = 'lesson'; document.body.appendChild(el); } return el; }
function closeLesson() { U.ls = null; lsEl().innerHTML = ''; document.body.classList.remove('noscroll'); rerender(); }
function exHtml(e, st) {
  const locked = !!st;
  if (e.k === 'type') return `<p class="lkind">Answer in your own words</p><h2 class="lq">${esc(e.q)}</h2>
    <textarea class="in lta" id="lans" rows="3" placeholder="Type your answer…" ${locked ? 'disabled' : ''}>${esc(st ? st.ans : (U.ls.draft || ''))}</textarea>
    ${!locked ? '<button class="btn sm ghost" data-act="lsskip" style="align-self:flex-start">I don\'t know — show me</button>' : ''}`;
  if (e.k === 'pick') return `<p class="lkind">Choose the right answer</p><h2 class="lq">${esc(e.q)}</h2><div class="lopts">${e.opts.map((o, j) => `<button class="lopt ${st ? (j === e.ans ? 'ok' : j === st.pick ? 'no' : '') : U.ls.sel === j ? 'sel' : ''}" data-act="lspick" data-j="${j}" ${locked ? 'disabled' : ''}><span class="lnum">${j + 1}</span>${esc(o)}</button>`).join('')}</div>`;
  if (e.k === 'tf') return `<p class="lkind">True or false?</p><h2 class="lq">${esc(e.text)}</h2><div class="lopts two">${['True', 'False'].map((o, j) => { const v = j === 0; return `<button class="lopt ${st ? (v === e.truth ? 'ok' : st.pick === j ? 'no' : '') : U.ls.sel === j ? 'sel' : ''}" data-act="lspick" data-j="${j}" ${locked ? 'disabled' : ''}>${o}</button>`; }).join('')}</div>`;
  if (e.k === 'gap') {
    const parts = e.text.split(new RegExp(`\\b${e.word}\\b`));
    const fill = st ? `<span class="gapw ${st.ok ? 'ok' : 'no'}">${esc(st.ok ? e.word : (st.ans || '___'))}</span>` : `<span class="gapw">${esc(U.ls.sel !== undefined && U.ls.sel !== null && !e.typed ? e.opts[U.ls.sel] : '_____')}</span>`;
    return `<p class="lkind">Fill the gap</p><h2 class="lq" style="line-height:1.5">${esc(parts[0])}${fill}${esc(parts.slice(1).join(e.word))}</h2>
      ${e.typed ? `<input class="in" id="lans" placeholder="Missing word" autocomplete="off" autocapitalize="off" ${locked ? 'disabled' : ''} value="${esc(st ? st.ans : '')}">` : `<div class="lchips">${e.opts.map((o, j) => `<button class="chip ${st ? (o === e.word ? 'on' : '') : U.ls.sel === j ? 'on' : ''}" data-act="lspick" data-j="${j}" ${locked ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>`}`;
  }
  if (e.k === 'match') {
    const m = U.ls.match || (U.ls.match = { L: shuffle(e.pairs.map((p, i) => i)), R: shuffle(e.pairs.map((p, i) => i)), done: [], sel: null, err: 0 });
    return `<p class="lkind">Match the pairs</p><div class="lmatch"><div class="col">${m.L.map(i => `<button class="lopt mt ${m.done.includes(i) ? 'gone' : m.sel && m.sel.s === 'L' && m.sel.i === i ? 'sel' : ''}" data-act="lsmatch" data-s="L" data-i="${i}" ${m.done.includes(i) ? 'disabled' : ''}>${esc(e.pairs[i].q)}</button>`).join('')}</div><div class="col">${m.R.map(i => `<button class="lopt mt ${m.done.includes(i) ? 'gone' : m.sel && m.sel.s === 'R' && m.sel.i === i ? 'sel' : ''}" data-act="lsmatch" data-s="R" data-i="${i}" ${m.done.includes(i) ? 'disabled' : ''}>${esc(e.pairs[i].a)}</button>`).join('')}</div></div>`;
  }
  if (e.k === 'pq') {
    const q = e.pq;
    if (q.type === 'mcq') return `<p class="lkind">Exam-style question</p><h2 class="lq">${esc(q.q)}</h2><div class="lopts">${q.options.map((o, j) => `<button class="lopt ${st ? (j === q.answer ? 'ok' : j === st.pick ? 'no' : '') : U.ls.sel === j ? 'sel' : ''}" data-act="lspick" data-j="${j}" ${locked ? 'disabled' : ''}><span class="lnum">${'ABCD'[j]}</span>${esc(o)}</button>`).join('')}</div>`;
    return `<p class="lkind">Exam-style question${q.marks ? ` · ${q.marks} mark${q.marks > 1 ? 's' : ''}` : ''}</p><h2 class="lq">${esc(q.q)}</h2>
      ${q.type === 'num' ? `<div class="row"><input class="in" id="lans" inputmode="decimal" placeholder="Your answer" ${locked ? 'disabled' : ''} value="${esc(st ? st.ans : '')}" style="flex:1">${q.unit ? `<span class="b">${esc(q.unit)}</span>` : ''}</div>` : `<textarea class="in lta" id="lans" rows="4" placeholder="Write your answer like in the exam…" ${locked ? 'disabled' : ''}>${esc(st ? st.ans : '')}</textarea>`}`;
  }
  return '';
}
function canCheck(e) {
  if (e.k === 'match') return false;
  if (['pick', 'tf'].includes(e.k) || (e.k === 'gap' && !e.typed) || (e.k === 'pq' && e.pq.type === 'mcq')) return U.ls.sel !== undefined && U.ls.sel !== null;
  return true;
}
function feedbackHtml(e, st) {
  const good = st.v === 'right' || st.v === 'close';
  const title = st.v === 'right' ? shuffle(['Correct!', 'Nice one!', 'Spot on!', 'Exactly right!', 'Great!'])[0] : st.v === 'close' ? 'Nearly — counted as correct' : st.skip ? 'Here\'s the answer' : 'Not quite';
  let body = '';
  if (e.k === 'type') body = `<p class="sm"><b>Answer:</b> ${st.w ? markWords(e.model, st.w) : esc(e.model)}</p>${st.w && st.w.miss.length && st.v !== 'right' ? `<p class="xs" style="margin-top:4px">Key words you missed: ${st.w.miss.slice(0, 6).map(esc).join(', ')}</p>` : ''}`;
  else if (e.k === 'pick') body = st.v === 'right' ? '' : `<p class="sm"><b>Answer:</b> ${esc(e.opts[e.ans])}</p>`;
  else if (e.k === 'tf') body = e.truth ? '' : `<p class="sm"><b>Correct version:</b> ${esc(e.real)}</p>`;
  else if (e.k === 'gap') body = st.v === 'right' ? '' : `<p class="sm"><b>Missing word:</b> ${esc(e.word)}</p>`;
  else if (e.k === 'pq') {
    const q = e.pq;
    if (q.type === 'text') body = `${st.pts ? `<ul class="ampts" style="color:inherit">${q.points.map((p, i) => `<li class="${st.pts[i] ? 'ok' : ''}">${st.pts[i] ? '✓' : '○'} ${esc(p)}</li>`).join('')}</ul>` : ''}<p class="xs" style="margin-top:6px"><b>Model answer:</b> ${esc(q.model || '')}</p><p class="xs">${st.s}/${q.marks} marks</p>`;
    else body = `<p class="sm">${q.type === 'num' ? `<b>Answer:</b> ${esc(String(q.answer))} ${esc(q.unit || '')}<br>` : ''}${esc(q.explain || '')}</p>`;
  }
  const canAi = typeof aiOn === 'function' && aiOn() && (e.k === 'type' || (e.k === 'pq' && e.pq.type === 'text')) && !st.skip;
  return `<div class="lfb ${good ? 'good' : 'bad'}"><div class="lfbin"><p class="lfbt">${good ? '✓' : '✗'} ${title}</p>${body}
    ${st.ai ? `<p class="sm lai"><b>AI examiner:</b> ${esc(st.ai)}</p>` : ''}
    <div class="row wrap" style="gap:8px;margin-top:10px">${!good && !st.skip && (e.k === 'type' || e.k === 'gap') ? '<button class="btn sm" data-act="lsiwasright">I was right</button>' : ''}${canAi && !st.ai ? '<button class="btn sm" data-act="lsai">Ask the AI examiner</button>' : ''}<button class="btn pri grow" data-act="lsnext" id="lsnext">Continue</button></div></div></div>`;
}
function renderLesson() {
  const P = U.ls; if (!P) return;
  const e = P.ex[P.i], st = P.st, pct = Math.round(P.done / (P.ex.length) * 100);
  lsEl().innerHTML = `<div class="lsn"><div class="lstop"><button class="ib" data-act="lsclose" aria-label="Close lesson">${ic('x')}</button><div class="lbar"><i style="width:${pct}%"></i></div><span class="lcombo ${P.combo >= 3 ? 'hot' : ''}" title="Combo">⚡ ${P.combo}</span></div>
    <div class="lbody">${exHtml(e, st)}</div>
    ${st ? feedbackHtml(e, st) : `<div class="lfoot">${e.k === 'match' ? '<p class="sm mu" style="text-align:center;width:100%">Tap one on the left, then its partner on the right</p>' : `<button class="btn pri blk lcheck" data-act="lscheck" ${canCheck(e) ? '' : 'disabled'}>Check</button>`}</div>`}</div>`;
  const inp = document.getElementById('lans');
  if (inp && !st) { inp.focus({ preventScroll: true }); inp.addEventListener('input', () => { P.draft = inp.value; }); inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && (!ev.shiftKey || inp.tagName === 'INPUT')) { ev.preventDefault(); lsCheck(); } }); }
  if (st) { const b = document.getElementById('lsnext'); if (b) b.focus({ preventScroll: true }); }
}
function lsGrade(e) {
  const P = U.ls, inp = document.getElementById('lans'), ans = inp ? inp.value : '';
  if (e.k === 'type') { const w = checkTyped(ans, e.model); return { v: w.v, ans, w }; }
  if (e.k === 'pick') return { v: P.sel === e.ans ? 'right' : 'wrong', pick: P.sel };
  if (e.k === 'tf') return { v: (P.sel === 0) === e.truth ? 'right' : 'wrong', pick: P.sel };
  if (e.k === 'gap') {
    if (!e.typed) return { v: e.opts[P.sel] === e.word ? 'right' : 'wrong', ans: e.opts[P.sel], ok: e.opts[P.sel] === e.word };
    const a = ans.trim().toLowerCase(), w = e.word.toLowerCase(), ok = a === w || (w.length >= 5 && lev(a, w) <= 1);
    return { v: ok ? 'right' : 'wrong', ans, ok };
  }
  if (e.k === 'pq') {
    const q = e.pq;
    if (q.type === 'mcq') return { v: P.sel === q.answer ? 'right' : 'wrong', pick: P.sel, s: P.sel === q.answer ? (q.marks || 1) : 0 };
    if (q.type === 'num') { const g = numIn(ans), ok = g.some(x => Math.abs(x - q.answer) <= Math.max(q.tol || 0, Math.abs(q.answer) * 0.005)); return { v: ok ? 'right' : 'wrong', ans, s: ok ? q.marks : 0 }; }
    const pts = kwHit(ans, q.keywords), s = Math.min(q.marks, pts.filter(Boolean).length);
    return { v: s >= q.marks ? 'right' : s >= Math.ceil(q.marks / 2) ? 'close' : 'wrong', ans, pts, s };
  }
}
function lsCheck() {
  const P = U.ls; if (!P || P.st) return;
  const e = P.ex[P.i]; if (!canCheck(e)) return;
  const st = lsGrade(e); P.st = st;
  lsResult(e, st.v === 'right' || st.v === 'close');
  renderLesson();
}
function lsResult(e, good) {
  const P = U.ls;
  if (good) { P.combo++; P.best = Math.max(P.best, P.combo); P.xp += 10 + Math.min(10, (P.combo - 1) * 2); if (!P.retry.has(P.i)) P.ok++; beep('ok'); }
  else { P.combo = 0; beep('bad'); if (!P.retry.has(P.i)) { P.retry.add(P.ex.length); P.ex.push(Object.assign({}, e)); } P.wrong.push(e); }
  // feed the flashcard schedule and the weak-topic tracker
  const card = e.card;
  if (card) {
    S.cards[card.id] = sched(S.cards[card.id], good ? 3 : 1, Date.now());
    const tk = card.code ? card.code + ':' + card.t : null;
    if (tk) { const x = S.topics[tk] = S.topics[tk] || { r: 0, w: 0 }; good ? x.r++ : x.w++; }
    const m = L().miss; const i = m.indexOf(card.id); if (good && i >= 0) m.splice(i, 1); if (!good && i < 0) m.push(card.id);
    if (m.length > 60) m.splice(0, m.length - 60);
  }
  if (e.k === 'pq' && e.pq.id) { S.pq[e.pq.id] = { s: P.st ? (P.st.s ?? (good ? e.pq.marks || 1 : 0)) : 0, m: e.pq.marks || 1, at: Date.now() }; }
  logAdd('reviews'); save();
}
let lsFinish = function () {
  const P = U.ls, o = L(), secs = Math.round((Date.now() - P.start) / 1000);
  const firstTry = P.ex.length - P.retry.size, acc = firstTry ? Math.round(P.ok / firstTry * 100) : 0, perfect = acc === 100;
  const bonus = perfect ? 20 : 0, gained = P.xp + bonus, before = playerLevel(o.xp).lv;
  o.xp += gained; o.day[dkey()] = (o.day[dkey()] || 0) + gained; o.lessons++; o.best = Math.max(o.best, P.best); if (perfect) o.perfect++;
  let lvUp = false;
  if (P.meta.c && P.meta.t && acc >= 60) { const k = topicKey(P.meta.c, P.meta.t); if ((o.lvl[k] || 0) < LVLMAX) { o.lvl[k] = (o.lvl[k] || 0) + 1; lvUp = true; } }
  const newAch = checkAch();
  save(); beep('done');
  const after = playerLevel(o.xp).lv;
  lsEl().innerHTML = `<div class="lsn"><div class="lbody lend"><canvas id="confetti"></canvas>
    <div class="lbadge">${perfect ? '🏆' : acc >= 80 ? '🌟' : acc >= 60 ? '👍' : '💪'}</div>
    <h1>${perfect ? 'Perfect lesson!' : acc >= 60 ? 'Lesson complete!' : 'Good effort!'}</h1>
    <p class="mu">${esc(P.meta.title || '')}</p>
    <div class="lstats"><div><b>+${gained}</b><span>XP</span></div><div><b>${acc}%</b><span>accuracy</span></div><div><b>${Math.floor(secs / 60)}:${z2(secs % 60)}</b><span>time</span></div><div><b>⚡${P.best}</b><span>best combo</span></div></div>
    ${lvUp ? `<p class="tag grn" style="font-size:13px;padding:6px 12px">Topic level ${o.lvl[topicKey(P.meta.c, P.meta.t)]} of ${LVLMAX} reached</p>` : P.meta.c && acc < 60 ? '<p class="sm mu">Score 60% or more to level up this topic.</p>' : ''}
    ${after > before ? `<p class="tag ac" style="font-size:13px;padding:6px 12px">You're now level ${after}!</p>` : ''}
    ${newAch.map(a => `<div class="achnew">${a.i} <b>Achievement:</b> ${esc(a.n)}</div>`).join('')}
    <div class="goalbar"><div class="row sp xs"><span>Daily goal</span><span>${Math.min(xpToday(), o.goal)} / ${o.goal} XP</span></div><div class="lbar"><i style="width:${Math.min(100, xpToday() / o.goal * 100)}%"></i></div></div>
    ${P.wrong.length ? `<details class="card" style="width:100%;text-align:left"><summary class="b sm">Review your ${P.wrong.length} mistake${P.wrong.length > 1 ? 's' : ''}</summary><div class="col" style="margin-top:8px">${P.wrong.slice(0, 12).map(e => `<div class="sm"><b>${esc(e.q || e.text || (e.pq && e.pq.q) || 'Match the pairs')}</b><br><span class="mu">${esc(e.model || (e.opts && e.ans !== undefined ? e.opts[e.ans] : '') || e.real || e.word || (e.pq && (e.pq.model || e.pq.explain)) || '')}</span></div>`).join('')}</div></details>` : ''}
    <div class="col" style="width:100%;gap:8px">${P.meta.c && P.meta.t ? `<button class="btn pri blk" data-act="lsagain">Next lesson</button>` : ''}<button class="btn blk" data-act="lsclose">Done</button></div></div></div>`;
  confetti(perfect ? 160 : acc >= 60 ? 90 : 0);
};
function confetti(n) {
  const cv = document.getElementById('confetti'); if (!cv || !n || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const W = cv.width = cv.offsetWidth * devicePixelRatio, H = cv.height = cv.offsetHeight * devicePixelRatio, ctx = cv.getContext('2d');
  const cols = ['#3b5bdb', '#f08c00', '#2f9e44', '#c2255c', '#7048e8', '#0c8599'];
  const ps = Array.from({ length: n }, () => ({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 16 * devicePixelRatio, vy: (-Math.random() * 14 - 6) * devicePixelRatio, r: Math.random() * Math.PI, c: cols[Math.floor(Math.random() * cols.length)], s: (4 + Math.random() * 5) * devicePixelRatio }));
  let f = 0;
  (function tick() { ctx.clearRect(0, 0, W, H); ps.forEach(p => { p.vy += .45 * devicePixelRatio; p.x += p.vx; p.y += p.vy; p.vx *= .99; p.r += .2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); }); if (++f < 140 && document.getElementById('confetti') === cv) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H); })();
}

/* ---------- achievements ---------- */
const ACH = [
  ['first', '🎉', 'First lesson', 'Finish your first lesson', o => o.lessons >= 1],
  ['ten', '📚', 'Getting serious', 'Finish 10 lessons', o => o.lessons >= 10],
  ['fifty', '🧠', 'Study machine', 'Finish 50 lessons', o => o.lessons >= 50],
  ['perfect', '🏆', 'Flawless', 'Get a perfect lesson', o => o.perfect >= 1],
  ['perfect5', '💎', 'Perfectionist', 'Get 5 perfect lessons', o => o.perfect >= 5],
  ['combo10', '⚡', 'On fire', 'Reach a combo of 10', o => o.best >= 10],
  ['xp500', '⭐', '500 XP', 'Earn 500 XP', o => o.xp >= 500],
  ['xp2000', '🌟', '2,000 XP', 'Earn 2,000 XP', o => o.xp >= 2000],
  ['streak3', '🔥', '3-day streak', 'Hit your daily goal 3 days in a row', () => goalStreak() >= 3],
  ['streak7', '🗓️', 'Week warrior', 'Hit your daily goal 7 days in a row', () => goalStreak() >= 7],
  ['streak30', '👑', 'Unstoppable', 'Hit your daily goal 30 days in a row', () => goalStreak() >= 30],
  ['master', '🎓', 'Topic master', `Take a topic to level ${LVLMAX}`, o => Object.values(o.lvl).some(v => v >= LVLMAX)],
  ['paper', '📝', 'Past paper pro', 'Finish a full past paper', () => Object.values(S.papers || {}).some(p => p && p.attempts && p.attempts.length)]
];
function goalStreak() { const o = L(); let n = 0; const d = new Date(); if ((o.day[dkey(d)] || 0) < o.goal) d.setDate(d.getDate() - 1); while ((o.day[dkey(d)] || 0) >= o.goal) { n++; d.setDate(d.getDate() - 1); } return n; }
function checkAch() { const o = L(), got = []; ACH.forEach(([id, i, n, , f]) => { if (!o.ach[id] && f(o)) { o.ach[id] = Date.now(); got.push({ i, n }); } }); return got; }

/* ---------- the Learn screen ---------- */
function ring(pct, size, w, inner) {
  const r = (size - w) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--s3)" stroke-width="${w}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--ac)" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, pct))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>${inner ? `<text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-size="${size / 4.2}" font-weight="700" fill="var(--tx)">${inner}</text>` : ''}</svg>`;
}
function nextTopic(c) { const tps = SUBJ[c].topics.filter(t => !(t.ext && isCore(c))); return tps.find(t => tlevel(c, t.id) === 0 && cardsOf(c).some(x => String(x.t) === String(t.id))) || tps.slice().sort((a, b) => tlevel(c, a.id) - tlevel(c, b.id) || weak(c, b.id) - weak(c, a.id))[0]; }
function vLearn(a) {
  const codes = my(); if (!codes.length) return '<div class="empty">Pick your subjects in Settings first.</div>';
  const c = codes.includes(a) ? a : (U.learnC && codes.includes(U.learnC) ? U.learnC : codes[0]); U.learnC = c;
  const o = L(), pl = playerLevel(o.xp), tps = SUBJ[c].topics.filter(t => !(t.ext && isCore(c)));
  const nx = nextTopic(c), done = tps.reduce((s, t) => s + tlevel(c, t.id), 0), total = tps.length * LVLMAX;
  const due = dueList(codes).length;
  return `${head('Learn', 'Short lessons — every answer checked as you go', `<a class="btn" href="#review">${ic('cards', 'width="18" height="18"')} Flashcards${due ? ` <span class="tag ac">${due}</span>` : ''}</a>`)}
  <div class="lhead card">
    <div class="row" style="gap:14px">${ring(xpToday() / o.goal, 76, 8, `${Math.min(xpToday(), 999)}`)}<div><p class="b">Daily goal: ${o.goal} XP</p><p class="sm mu">${xpToday() >= o.goal ? 'Done for today — great work! 🎉' : `${o.goal - xpToday()} XP to go`}</p><p class="xs mu" style="margin-top:4px">🔥 ${goalStreak()}-day goal streak</p></div></div>
    <div class="row" style="gap:14px">${ring(pl.cur / pl.need, 76, 8, 'Lv' + pl.lv)}<div><p class="b">${o.xp.toLocaleString()} XP</p><p class="sm mu">${pl.need - pl.cur} XP to level ${pl.lv + 1}</p><p class="xs mu" style="margin-top:4px">${o.lessons} lessons · ${Object.keys(o.ach).length}/${ACH.length} achievements</p></div></div>
    <div class="col" style="gap:8px;justify-content:center"><button class="btn pri" data-act="lsstart" data-c="${c}" data-t="${nx ? nx.id : ''}">▶ Continue: ${esc(nx ? nx.title : 'next lesson')}</button><div class="row" style="gap:8px"><button class="btn sm grow" data-act="lsmix">🔀 Mixed review</button><button class="btn sm grow" data-act="lsmiss" ${o.miss.length ? '' : 'disabled'}>🎯 Mistakes (${o.miss.length})</button></div></div>
  </div>
  <div style="margin:16px 0 6px">${subjChips(c, 'lsubj')}</div>
  <div class="row sp" style="margin:4px 2px 10px"><p class="sm mu">${esc(SUBJ[c].name)} · ${done} / ${total} levels</p><div class="lbar" style="max-width:220px"><i style="width:${total ? done / total * 100 : 0}%"></i></div></div>
  <div class="lpath">${tps.map((t, i) => { const lv = tlevel(c, t.id), has = cardsOf(c).some(x => String(x.t) === String(t.id)) || qsOf(c, t.id).length; const cur = nx && nx.id === t.id;
    return `<div class="lnode ${['l', 'c', 'r', 'c'][i % 4]}"><button class="lbtn ${lv >= LVLMAX ? 'max' : lv ? 'some' : ''} ${cur ? 'cur' : ''}" data-act="lsnode" data-c="${c}" data-t="${t.id}" ${has ? '' : 'disabled'} aria-label="${esc(t.title)}, level ${lv} of ${LVLMAX}">${ring(lv / LVLMAX, 84, 7, lv >= LVLMAX ? '👑' : esc(String(t.id)))}</button><p class="lnt">${esc(t.title)}</p><p class="xs mu">${lv >= LVLMAX ? 'Mastered' : `Level ${lv}/${LVLMAX}`}</p></div>`; }).join('')}</div>
  <h2 style="margin:26px 0 10px">Achievements</h2>
  <div class="achs">${ACH.map(([id, i, n, d]) => `<div class="ach ${o.ach[id] ? 'on' : ''}"><span class="achi">${i}</span><b class="sm">${esc(n)}</b><span class="xs mu">${esc(d)}</span></div>`).join('')}</div>
  <div class="card row sp wrap" style="margin-top:16px;gap:10px"><div><p class="b">Lesson settings</p><p class="xs mu">Daily goal and sound effects</p></div><div class="row wrap" style="gap:8px"><div class="seg">${[10, 30, 50, 100].map(g => `<button data-act="lsgoal" data-g="${g}" class="${o.goal === g ? 'on' : ''}">${g} XP</button>`).join('')}</div><button class="btn sm" data-act="lssound">${o.sound ? '🔊 Sound on' : '🔇 Sound off'}</button></div></div>`;
}
Object.assign(ACT, {
  lsubj: el => { location.hash = '#learn/' + el.dataset.c; },
  lsnode: el => {
    const c = el.dataset.c, t = el.dataset.t, tp = topicOf(c, t), lv = tlevel(c, t);
    const nCards = cardsOf(c).filter(x => String(x.t) === String(t)).length, nQ = qsOf(c, t).length;
    modal(`<div class="col" style="gap:12px;text-align:center;align-items:center">${ring(lv / LVLMAX, 96, 8, lv >= LVLMAX ? '👑' : lv + '/' + LVLMAX)}<h2>${esc(tp.title)}</h2><p class="sm mu">${nCards} flashcards · ${nQ} exam-style questions · ${lv >= LVLMAX ? 'mastered — keep it fresh' : `level ${lv} of ${LVLMAX}`}</p>
      <button class="btn pri blk" data-act="lsstart" data-c="${c}" data-t="${t}">${lv ? 'Start lesson' : 'Start first lesson'} (+XP)</button>
      <div class="row" style="gap:8px;width:100%"><a class="btn grow" href="#notes/${c}/${t}">Read notes</a><button class="btn grow" data-act="lsquick" data-c="${c}" data-t="${t}">Exam questions</button></div>
      <button class="btn sm ghost" data-act="close">Close</button></div>`);
  },
  lsstart: el => { closeModal(); const c = el.dataset.c, t = el.dataset.t; if (!t) { toast('Nothing to learn here yet'); return; } startLesson(buildLesson(c, t), { c, t, title: `${SUBJ[c].name} · ${topicOf(c, t).title}` }); },
  lsquick: el => { closeModal(); const c = el.dataset.c, t = el.dataset.t; startLesson(shuffle(qsOf(c, t)).slice(0, 8).map(q => ({ k: 'pq', pq: q })), { title: `${SUBJ[c].name} · exam questions` }); },
  lsmix: () => startLesson(buildMix(my()), { title: 'Mixed review' }),
  lsmiss: () => startLesson(buildMistakes(), { title: 'Your mistakes' }),
  lsagain: () => { const m = U.ls.meta; startLesson(buildLesson(m.c, m.t), m); },
  lsclose: () => { if (U.ls && U.ls.done > 0 && U.ls.i < U.ls.ex.length && !confirm('Quit this lesson? You\'ll keep the XP for the flashcards you answered.')) return; closeLesson(); },
  lspick: el => { if (!U.ls || U.ls.st) return; U.ls.sel = +el.dataset.j; beep('tap'); renderLesson(); },
  lscheck: () => lsCheck(),
  lsskip: () => { const P = U.ls, e = P.ex[P.i]; P.st = { v: 'wrong', skip: true, ans: '' }; lsResult(e, false); renderLesson(); },
  lsiwasright: () => { const P = U.ls, e = P.ex[P.i]; P.st.v = 'right'; P.combo++; P.ok++; P.xp += 10; P.wrong.pop(); if (P.ex.length - 1 > P.i && P.retry.has(P.ex.length - 1)) { P.ex.pop(); P.retry.delete(P.ex.length); } if (e.card) S.cards[e.card.id] = sched(S.cards[e.card.id], 3, Date.now()); save(); renderLesson(); },
  lsai: async el => {
    const P = U.ls, e = P.ex[P.i], st = P.st; el.disabled = true; el.textContent = 'Asking…';
    try {
      const q = e.k === 'pq' ? e.pq : null;
      const r = await aiMark('Flashcard / practice check', [{ label: '1', max: q ? q.marks : 2, q: q ? q.q : e.q, ms: q ? (q.points || []).join('\n') + '\nModel: ' + (q.model || '') : e.model, g: '', ans: st.ans || '' }]);
      st.ai = r['1'] ? `${r['1'].m}/${q ? q.marks : 2} — ${r['1'].fb}` : 'No answer from the AI.';
      if (r['1'] && r['1'].m >= (q ? q.marks : 2) && st.v === 'wrong') { ACT.lsiwasright(); return; }
    } catch (x) { st.ai = 'Couldn\'t reach the AI (' + aiErrText(x) + ').'; }
    renderLesson();
  },
  lsnext: () => { const P = U.ls; P.st = null; P.sel = null; P.match = null; P.draft = ''; P.done++; P.i++; if (P.i >= P.ex.length) lsFinish(); else renderLesson(); },
  lsmatch: el => {
    const P = U.ls, e = P.ex[P.i], m = P.match, s = el.dataset.s, i = +el.dataset.i;
    if (!m.sel || m.sel.s === s) { m.sel = { s, i }; beep('tap'); renderLesson(); return; }
    if (m.sel.i === i) { m.done.push(i); m.sel = null; beep('ok'); const card = e.pairs[i].card; if (card) S.cards[card.id] = sched(S.cards[card.id], 3, Date.now()); }
    else { m.err++; m.sel = null; beep('bad'); const b = el; b.classList.add('shake'); setTimeout(() => renderLesson(), 350); return; }
    if (m.done.length === e.pairs.length) { P.st = { v: m.err ? 'close' : 'right' }; lsResult(e, true); }
    renderLesson();
  },
  lsgoal: el => { L().goal = +el.dataset.g; save(); rerender(); },
  lssound: () => { L().sound = !L().sound; save(); rerender(); }
});
document.addEventListener('keydown', ev => {
  const P = U.ls; if (!P) return;
  const tag = (ev.target.tagName || '').toLowerCase();
  if (P.st && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ACT.lsnext(); return; }
  if (tag === 'textarea' || tag === 'input') return;
  const e = P.ex[P.i];
  if (/^[1-4]$/.test(ev.key) && !P.st && (e.k === 'pick' || e.k === 'tf' || (e.k === 'gap' && !e.typed) || (e.k === 'pq' && e.pq.type === 'mcq'))) { P.sel = +ev.key - 1; renderLesson(); }
  else if (ev.key === 'Enter' && !P.st) lsCheck();
  else if (ev.key === 'Escape') ACT.lsclose();
});

/* ---------- daily challenge (double XP once a day) and speed round ---------- */
function seeded(seed) { let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
function buildChallenge() {
  const rnd = seeded(dkey()), codes = my(), out = [];
  codes.forEach(c => { const qs = qsOf(c).filter(q => q.type !== 'text'); for (let i = 0; i < 2 && qs.length; i++) out.push({ k: 'pq', pq: qs.splice(Math.floor(rnd() * qs.length), 1)[0] }); });
  return out.sort(() => rnd() - .5).slice(0, 8);
}
const challengeDone = () => L().chal === dkey();
function buildSpeed() {
  const out = [];
  my().forEach(c => SUBJ[c].topics.filter(t => !(t.ext && isCore(c))).forEach(t => buildLesson(c, t.id, { size: 6, level: 0 }).filter(e => e.k === 'pick' || e.k === 'tf' || (e.k === 'pq' && e.pq.type === 'mcq')).forEach(e => out.push(e))));
  return shuffle(out).slice(0, 40);
}
function weekXpHtml() {
  const o = L(), days = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({ d, v: o.day[dkey(d)] || 0 }); }
  const mx = Math.max(o.goal, ...days.map(x => x.v));
  return `<div class="wkx">${days.map(x => `<div class="wkd ${x.v >= o.goal ? 'hit' : ''}" title="${x.v} XP"><i style="height:${Math.max(4, x.v / mx * 100)}%"></i><span>${x.d.toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>`).join('')}</div>`;
}
function homeLearnCard() {
  const codes = my(); if (!codes.length) return '';
  const o = L(), c = U.learnC && codes.includes(U.learnC) ? U.learnC : codes[0], nx = nextTopic(c);
  return `<div class="card col lhome" style="gap:12px"><div class="row sp"><h2>Learn</h2><a class="sm" href="#learn">Open →</a></div>
    <div class="row" style="gap:14px">${ring(xpToday() / o.goal, 64, 7, String(xpToday()))}<div class="grow"><p class="b sm">${xpToday() >= o.goal ? 'Daily goal done 🎉' : `${o.goal - xpToday()} XP to today's goal`}</p><p class="xs mu">🔥 ${goalStreak()}-day streak · Level ${playerLevel(o.xp).lv}</p></div></div>
    ${weekXpHtml()}
    <div class="col" style="gap:8px"><button class="btn pri blk" data-act="lsstart" data-c="${c}" data-t="${nx ? nx.id : ''}">▶ ${esc(SUBJ[c].name)}: ${esc(nx ? nx.title : 'next lesson')}</button>
    <div class="row" style="gap:8px"><button class="btn sm grow" data-act="lschal" ${challengeDone() ? 'disabled' : ''}>${challengeDone() ? '✓ Challenge done' : '⭐ Challenge · 2× XP'}</button><button class="btn sm grow" data-act="lsspeed">⏱️ 60s round</button></div></div></div>`;
}
Object.assign(ACT, {
  lschal: () => { if (challengeDone()) return; startLesson(buildChallenge(), { title: 'Daily challenge', chal: true }); },
  lsspeed: () => { startLesson(buildSpeed(), { title: '60-second round', speed: 60 }); }
});
// speed round clock + challenge bonus hook into the lesson flow
setInterval(() => {
  const P = U.ls; if (!P || !P.meta.speed || P.over) return;
  const left = P.meta.speed - Math.floor((Date.now() - P.start) / 1000), el = document.querySelector('.lcombo');
  if (el) el.textContent = `⏱ ${Math.max(0, left)}s`;
  if (left <= 0) { P.over = true; P.ex = P.ex.slice(0, P.i + (P.st ? 1 : 0)); if (!P.ex.length) { closeLesson(); return; } P.done = P.ex.length; lsFinish(); }
}, 250);
const _lsFinish = lsFinish;
lsFinish = function () {
  const P = U.ls;
  if (P.meta.speed) { P.retry = new Set(); }
  if (P.meta.chal && !challengeDone()) { P.xp *= 2; L().chal = dkey(); }
  _lsFinish();
};

/* ---------- search everything (Ctrl/Cmd + K, or the search button) ---------- */
function searchIndex() {
  if (U.sidx) return U.sidx;
  const out = [];
  my().forEach(c => SUBJ[c].topics.filter(t => !(t.ext && isCore(c))).forEach(t => {
    out.push({ k: 'Topic', c, t: t.id, title: t.title, txt: t.title });
    (t.notes || []).forEach(n => out.push({ k: 'Note', c, t: t.id, title: t.title, txt: n.replace(/^\[E\]\s*/, '') }));
  }));
  Object.values(allMine()).forEach(x => out.push({ k: 'Card', c: x.code, t: x.t, title: x.q, txt: x.q + ' ' + x.a }));
  return (U.sidx = out);
}
function searchHtml(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? searchIndex().filter(x => words.every(w => x.txt.toLowerCase().includes(w))).slice(0, 40) : [];
  return `<div class="row sp" style="margin-bottom:10px"><h2>Search</h2><button class="ib" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <input class="in" id="sq" placeholder="Search notes, topics and flashcards…" value="${esc(q)}" autocomplete="off">
    <div id="sres" style="max-height:60vh;overflow:auto;margin-top:10px">${!words.length ? '<p class="sm mu">Try “osmosis”, “momentum” or “quadratic”.</p>' : hits.length ? `<div class="list">${hits.map(x => `<a class="li" href="#notes/${x.c}" data-act="opentopic" data-c="${x.c}" data-t="${x.t}" style="text-decoration:none;color:inherit"><span class="tag ${x.k === 'Card' ? 'ac' : x.k === 'Topic' ? 'grn' : ''}">${x.k}</span><div class="grow"><p class="sm">${esc(x.txt.slice(0, 160))}</p><p class="xs mu">${esc(SUBJ[x.c].name)} · ${esc(topicOf(x.c, x.t).title)}</p></div></a>`).join('')}</div>` : '<p class="sm mu">Nothing found.</p>'}</div>`;
}
function openSearch() {
  modal(searchHtml(''));
  const inp = document.getElementById('sq'); if (!inp) return;
  inp.focus();
  inp.addEventListener('input', () => { const r = document.createElement('div'); r.innerHTML = searchHtml(inp.value); document.getElementById('sres').innerHTML = r.querySelector('#sres').innerHTML; });
}
ACT.search = () => openSearch();
document.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); if (!U.ls) openSearch(); } });
// opening the app from a home-screen shortcut (?go=learn etc.)
(() => { const go = new URLSearchParams(location.search).get('go'); if (go && !location.hash) location.hash = '#' + go; })();
