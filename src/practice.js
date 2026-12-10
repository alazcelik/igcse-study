/* =====================================================================
   Practice questions: original exam-style questions, checked instantly
   ===================================================================== */
const QB = DATA.q || {};
function qsOf(c, topic) {
  return (QB[c] || []).filter(x => !(x.ext && isCore(c)) && (!topic || String(x.t) === String(topic)));
}
function qStat(c) {
  const qs = qsOf(c), done = qs.filter(x => S.pq[x.id]);
  const got = done.reduce((a, x) => a + S.pq[x.id].s, 0), tot = done.reduce((a, x) => a + S.pq[x.id].m, 0);
  return { n: qs.length, done: done.length, pct: tot ? Math.round(got / tot * 100) : null };
}
function pickQuick(c, n) {
  const qs = qsOf(c).map(x => {
    const r = S.pq[x.id];
    return { x, k: (r ? (r.s / r.m) + 0.5 : 0) - weak(c, x.t) + Math.random() * 0.6 };
  }).sort((a, b) => a.k - b.k).slice(0, n).map(o => o.x);
  return qs.sort(() => Math.random() - 0.5);
}
function vPractice(c) {
  const s = SUBJ[c], qs = qsOf(c), st = qStat(c);
  if (!qs.length) return `<div class="empty">Practice questions for ${esc(s.name)} are coming soon.</div>`;
  const tops = s.topics.filter(t => !(t.ext && isCore(c)));
  return `<div class="stats" style="margin-top:14px">
    <div class="card"><p class="xs mu">Questions</p><p class="big">${st.n}</p><p class="xs mu">for ${tierOf(c)}</p></div>
    <div class="card"><p class="xs mu">Answered</p><p class="big">${st.done}</p><p class="xs mu">at least once</p></div>
    <div class="card"><p class="xs mu">Your score</p><p class="big">${st.pct === null ? '—' : st.pct + '%'}</p><p class="xs mu">of marks</p></div>
  </div>
  <div class="card row sp wrap" style="margin-top:14px;gap:12px"><div class="grow" style="min-width:220px"><h2>Quick paper</h2><p class="sm mu" style="margin-top:4px">15 mixed questions, weakest topics first, timed like the real exam.</p></div><button class="btn pri" data-act="pqquick" data-c="${c}">${ic('play', 'width="16" height="16"')} Start</button></div>
  <h2 style="margin:22px 0 10px">By topic</h2>
  <div class="col">${tops.map(t => { const tq = qsOf(c, t.id); if (!tq.length) return ''; const d = tq.filter(x => S.pq[x.id]); const g = d.reduce((a, x) => a + S.pq[x.id].s, 0), m = d.reduce((a, x) => a + S.pq[x.id].m, 0); return `<div class="prow"><div class="grow" style="min-width:180px"><p class="b sm">${esc(t.id)}. ${esc(t.title)}</p><p class="xs mu">${tq.length} questions · ${d.length} done${m ? ` · ${Math.round(g / m * 100)}%` : ''}</p></div><button class="btn sm" data-act="pqtopic" data-c="${c}" data-t="${esc(t.id)}">Practise</button></div>`; }).join('')}</div>
  <p class="xs mu" style="margin-top:14px;line-height:1.5">These are original exam-style questions written for this app — not real Cambridge questions. Multiple choice and number answers are marked automatically; for written answers the app ticks the marking points it finds in your answer, and you can adjust.</p>`;
}
function startPQ(list, title, timed) {
  if (!list.length) { toast('No questions here yet'); return; }
  const mk = list.reduce((a, x) => a + (x.marks || 1), 0);
  U.pq = { list, i: 0, res: [], title, start: Date.now(), limit: timed ? Math.round(mk * 1.3) : 0, state: null };
  renderPQ();
}
const kwNorm = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9.%+\-−² ]/g, ' ').replace(/\s+/g, ' ') + ' ';
function kwHit(ans, kws) {
  const a1 = kwNorm(ans), a2 = a1.replace(/ /g, '');
  return (kws || []).map(g => (g || []).some(k => { if (!k) return false; const k1 = kwNorm(k).trim(), k2 = k1.replace(/ /g, ''); return (k1 && a1.includes(k1)) || (k2.length >= 3 && a2.includes(k2)); }));
}
function renderPQ() {
  const P = U.pq; if (!P) return;
  const L = document.getElementById('layer');
  if (P.i >= P.list.length) {
    const got = P.res.reduce((a, r) => a + r.s, 0), tot = P.res.reduce((a, r) => a + r.m, 0), wrong = P.res.filter(r => r.s < r.m);
    const mins = Math.round((Date.now() - P.start) / MIN);
    L.innerHTML = `<div class="ov"><div class="ovin" style="justify-content:center;text-align:center;gap:14px"><p class="mu">${esc(P.title)}</p><h1>${got} / ${tot}</h1><p class="big" style="font-size:44px">${tot ? Math.round(got / tot * 100) : 0}%</p><p class="mu sm">${mins} min · ${wrong.length} question${wrong.length === 1 ? '' : 's'} to learn from</p>
    ${wrong.length ? `<button class="btn" data-act="pqcards">Add the ${wrong.length} I got wrong to my flashcards</button>` : ''}
    <button class="btn pri" data-act="pqend">Done</button></div></div>`;
    return;
  }
  const x = P.list[P.i], c = x.id.split('-')[0], t = topicOf(c, x.t), st = P.state;
  let ansHtml = '';
  if (x.type === 'mcq') {
    ansHtml = `<div class="col" style="gap:8px">${x.options.map((o, j) => { let cls = ''; if (st) { if (j === x.answer) cls = 'ok'; else if (j === st.pick) cls = 'bad'; } return `<button class="qopt ${cls}" data-act="pqmcq" data-j="${j}" ${st ? 'disabled' : ''}><span class="ql">${'ABCD'[j]}</span><span class="grow" style="text-align:left">${esc(o)}</span></button>`; }).join('')}</div>`;
  } else if (x.type === 'num') {
    ansHtml = `<div class="row"><input class="in" id="pqnum" inputmode="decimal" placeholder="Your answer" value="${st ? esc(st.val) : ''}" ${st ? 'disabled' : ''} style="flex:1">${x.unit ? `<span class="b">${esc(x.unit)}</span>` : ''}</div>`;
  } else {
    ansHtml = `<textarea class="in" id="pqtext" rows="5" placeholder="Write your answer…" ${st ? 'disabled' : ''}>${st ? esc(st.val) : ''}</textarea>`;
  }
  let fb = '';
  if (st) {
    if (x.type === 'text') {
      fb = `<div class="msbox"><p class="lbl">Marking points — tick the ones you made</p>${x.points.map((p, j) => `<label class="row" style="align-items:flex-start;gap:10px;margin-top:8px;cursor:pointer"><input type="checkbox" data-chg="pqpt" data-j="${j}" ${st.hit[j] ? 'checked' : ''} style="width:20px;height:20px;margin-top:1px;flex-shrink:0"><span class="sm">${esc(p)}</span></label>`).join('')}<p class="b" style="margin-top:12px">Marks: <span id="pqsc">${Math.min(x.marks, st.hit.filter(Boolean).length)}</span> / ${x.marks}</p></div>
      ${x.model ? `<details class="msbox"><summary class="b sm">Model answer ▾</summary><p class="sm" style="margin-top:8px;white-space:pre-wrap">${esc(x.model)}</p></details>` : ''}`;
    } else {
      const ok = st.s === (x.marks || 1);
      fb = `<div class="msbox ${ok ? 'good' : 'badbox'}"><p class="b">${ok ? '✓ Correct' : x.type === 'num' ? `✗ The answer is ${esc(String(x.answer))}${x.unit ? ' ' + esc(x.unit) : ''}` : `✗ The answer is ${'ABCD'[x.answer]}`}</p>${x.explain ? `<p class="sm" style="margin-top:6px;white-space:pre-wrap">${esc(x.explain)}</p>` : ''}</div>`;
    }
  }
  const lim = P.limit ? `<span class="tag" id="pqclock"></span>` : '';
  L.innerHTML = `<div class="ov"><div class="ovin">
  <div class="row sp"><button class="ib" data-act="pqend" aria-label="Stop">${ic('x')}</button><p class="sm mu ell" style="text-align:center">${esc(SUBJ[c].name)} · ${esc(t.title)}</p><p class="b sm">${P.i + 1} / ${P.list.length}</p></div>
  <div class="bar" style="height:6px"><i style="width:${P.i / P.list.length * 100}%"></i></div>
  <div class="fc" style="min-height:0"><div class="row sp"><p class="lbl">Question</p><span class="row" style="gap:6px">${lim}<span class="tag">${x.marks || 1} mark${(x.marks || 1) > 1 ? 's' : ''}</span>${x.ext ? '<span class="tag amb">Extended</span>' : ''}</span></div>
  <p class="qtext">${esc(x.q)}</p>${ansHtml}${fb}</div>
  ${st ? `<button class="btn pri blk" style="min-height:54px" data-act="pqnext">${P.i + 1 < P.list.length ? 'Next question' : 'See results'}</button>` : x.type === 'mcq' ? '<p class="xs mu" style="text-align:center">Tap an answer</p>' : `<button class="btn pri blk" style="min-height:54px" data-act="pqcheck">Check my answer</button>`}
  </div></div>`;
  tickPQ();
}
function tickPQ() { const P = U.pq, el = document.getElementById('pqclock'); if (!P || !el || !P.limit) return; const left = P.limit * 60 - Math.round((Date.now() - P.start) / 1000), a = Math.abs(left); el.textContent = `${left < 0 ? '+' : ''}${Math.floor(a / 60)}:${z2(a % 60)}`; el.className = 'tag ' + (left < 0 ? 'red' : ''); }
setInterval(tickPQ, 1000);
function pqRecord(s) {
  const P = U.pq, x = P.list[P.i], c = x.id.split('-')[0], m = x.marks || 1;
  P.res = P.res.filter(r => r.x !== x); P.res.push({ x, s, m });
  S.pq[x.id] = { s, m, d: dkey() };
  const tk = c + ':' + x.t; S.topics[tk] = S.topics[tk] || { r: 0, w: 0 }; if (s >= m) S.topics[tk].r++; else S.topics[tk].w++;
  save();
}
Object.assign(ACT, {
  ptab: el => { U.ptab = el.dataset.t; rerender(); },
  pqquick: el => { const c = el.dataset.c; startPQ(pickQuick(c, 15), `${SUBJ[c].name} · Quick paper`, true); },
  pqtopic: el => { const c = el.dataset.c; startPQ(qsOf(c, el.dataset.t).sort(() => Math.random() - 0.5), `${SUBJ[c].name} · ${topicOf(c, el.dataset.t).title}`, false); },
  pqmcq: el => { const P = U.pq, x = P.list[P.i], j = +el.dataset.j, s = j === x.answer ? (x.marks || 1) : 0; P.state = { pick: j, s }; pqRecord(s); logAdd('reviews'); renderPQ(); },
  pqcheck: () => {
    const P = U.pq, x = P.list[P.i];
    if (x.type === 'num') {
      const raw = (document.getElementById('pqnum').value || '').trim(); if (!raw) { toast('Type your answer first'); return; }
      const v = parseFloat(raw.replace(/[−–]/g, '-').replace(/,/g, '').replace(/[^0-9.\-eE]/g, ''));
      const tol = x.tol != null ? x.tol : Math.abs(x.answer) * 0.005 + 1e-9;
      const s = !isNaN(v) && Math.abs(v - x.answer) <= tol + 1e-9 ? (x.marks || 1) : 0;
      P.state = { val: raw, s }; pqRecord(s);
    } else {
      const raw = (document.getElementById('pqtext').value || '').trim(); if (!raw) { toast('Write your answer first'); return; }
      const hit = kwHit(raw, x.keywords); while (hit.length < x.points.length) hit.push(false);
      const s = Math.min(x.marks, hit.filter(Boolean).length);
      P.state = { val: raw, hit, s }; pqRecord(s);
    }
    logAdd('reviews'); renderPQ();
  },
  pqnext: () => { U.pq.i++; U.pq.state = null; renderPQ(); const o = document.querySelector('#layer .ov'); if (o) o.scrollTop = 0; },
  pqend: () => { U.pq = null; document.getElementById('layer').innerHTML = ''; rerender(); },
  pqcards: () => {
    const P = U.pq; let n = 0;
    P.res.filter(r => r.s < r.m).forEach(({ x }) => {
      const c = x.id.split('-')[0];
      if (S.custom.some(y => y.pqid === x.id)) return;
      const a = x.type === 'mcq' ? `${'ABCD'[x.answer]}: ${x.options[x.answer]}${x.explain ? '\n' + x.explain : ''}` : x.type === 'num' ? `${x.answer}${x.unit ? ' ' + x.unit : ''}${x.explain ? '\n' + x.explain : ''}` : (x.model || x.points.join('\n'));
      S.custom.push({ id: 'u' + uid(), code: c, t: String(x.t), src: 'mistake', pqid: x.id, q: x.type === 'mcq' ? x.q + '\n' + x.options.map((o, j) => 'ABCD'[j] + ') ' + o).join('\n') : x.q, a: a.slice(0, 900) }); n++;
    });
    save(); toast(`${n} card${n === 1 ? '' : 's'} added to your Mistakes deck`); ACT.pqend();
  }
});
