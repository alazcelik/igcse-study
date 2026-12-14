/* ================= Automatic marking of written answers =================
   Two markers:
   1. Offline (always available): compares the answer with the marking points
      in the mark scheme — numbers with a tolerance, and key words.
   2. AI (optional): the student's own Claude or Gemini API key, stored only on
      this device (never synced). Sends the mark scheme text, the marks and the
      student's answers for one paper, and gets back marks + short feedback. */

const AI_LS = 'igcse-ai';
// Stored in the app state, so it syncs through the student's own (private) Google Drive file.
// Never in the code or the public repository.
function aiCfg() {
  if (S.ai) return S.ai;
  try { const old = JSON.parse(localStorage.getItem(AI_LS)); if (old && old.key) { S.ai = old; localStorage.removeItem(AI_LS); save(); return S.ai; } } catch (e) {}
  return {};
}
function aiSet(o) { S.ai = Object.assign({}, aiCfg(), o); save(); }
const AI_DEF = { claude: 'claude-opus-5-5', gemini: 'gemini-flash-latest' };
const GEMINI_CHAIN = ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite'];
function aiOn() { const c = aiCfg(); return !!(c.prov && c.prov !== 'off' && c.key); }

/* ---------- offline marker ---------- */
const AM_STOP = new Set('the a an and or of to in on for with by from at as is are be was were that this these those it its into than then any each which who what when where how why not no do does did can may must will would should allow accept ignore reject award mark marks answer answers correct incorrect working seen implied only also both either other such use using used give given e.g eg i.e ie etc per must'.split(' '));
const AM_CODES = /\b(?:[BMAC]\d|SC\d|ecf|e\.c\.f|oe|o\.e|cao|c\.a\.o|isw|ft|f\.t|awrt|soi|dep|nfww|owtte|ora|cso|wwww|max|condone|accept|allow|reject|ignore|do not allow|not)\b\.?/gi;
const amStem = w => w.length > 5 ? w.slice(0, Math.max(5, w.length - 2)) : w;
function amWords(s) { return kwNorm(s).trim().split(' ').filter(w => w && (w.length >= 3 || /\d/.test(w)) && !AM_STOP.has(w)).map(amStem); }
function amPoints(ms) {
  // Marking points: one per line or ';'. Alternatives inside a point: ' OR ', '/'.
  const lines = String(ms || '').split(/\n|;|•/).map(s => s.replace(/\[[^\]]*\]|\([^)]*marks?\)/gi, ' ')).filter(s => s.trim());
  return lines.filter(l => !/\b(any|total of)\b[^:]*\bfrom\b|^\s*(similarities|differences)\b|\bmax(imum)?\s*\d/i.test(l) && l.replace(/\([^)]*\)/g, '').trim()).map(l => l.replace(/^\s*(?:MP)?\d{1,2}\s+(?=[a-z(])/i, '')).map(l => {
    const alts = l.split(/\s+OR\s+|\s\/\s|\/(?=[a-z])/i).map(a => a.replace(AM_CODES, ' ').trim()).filter(a => a && amWords(a).length);
    return { t: l.replace(AM_CODES, ' ').replace(/\s+/g, ' ').trim(), alts };
  }).filter(p => p.alts.length);
}
function amNumMatch(want, got) {
  return want.some(x => got.some(y => {
    if (Math.abs(x - y) < 1e-9) return true;
    if (!x) return false;
    const tol = 0.5 * Math.pow(10, Math.floor(Math.log10(Math.abs(x))) - 2);   // same value to 3 significant figures
    return Math.abs(x - y) <= tol + 1e-12;
  }));
}
function autoMarkOffline(p, ans) {
  const max = p.max || 0, a = String(ans || '').trim();
  if (!a) return { m: 0, src: 'auto', fb: 'No answer written.', pts: [] };
  if (!p.a) return null;
  const first = p.a.split('\n')[0], want = numIn(first), got = numIn(a);
  const pts = amPoints(p.a), aw = new Set(amWords(a)), ajoined = kwNorm(a).replace(/ /g, '');
  // Mostly-numeric mark scheme line (maths, physics): match the final answer.
  const numeric = want.length && amWords(first).filter(w => !/\d/.test(w)).length <= 3;
  if (numeric) {
    if (amNumMatch(want, got)) return { m: max, src: 'auto', fb: 'Your final answer matches the mark scheme.', pts: [{ t: first, ok: true }] };
    // Partial credit: method marks for intermediate values listed further down.
    const rest = p.a.split('\n').slice(1).join(' '), inter = numIn(rest);
    const hit = inter.length && amNumMatch(inter, got) ? 1 : 0;
    const m = Math.min(max - 1, hit) > 0 ? Math.min(max - 1, hit) : 0;
    return { m, src: 'auto', fb: m ? 'A working value matches the mark scheme, but the final answer doesn\'t.' : 'Your answer doesn\'t match the mark scheme answer (' + first.trim().slice(0, 60) + ').', pts: [{ t: first, ok: false }] };
  }
  const res = pts.map(pt => {
    const ok = pt.alts.some(alt => {
      const ws = amWords(alt); if (!ws.length) return false;
      const nums = numIn(alt); if (nums.length && !amNumMatch(nums, got)) return false;
      const hit = ws.filter(w => aw.has(w) || [...aw].some(x => x.length >= 5 && (x.startsWith(w) || w.startsWith(x))) || (w.length >= 6 && ajoined.includes(w))).length;
      return hit / ws.length >= (ws.length <= 2 ? 1 : 0.6);
    });
    return { t: pt.t, ok };
  });
  const hits = res.filter(r => r.ok).length;
  const m = Math.min(max, hits);
  return { m, src: 'auto', fb: hits ? `Found ${hits} marking point${hits > 1 ? 's' : ''} from the mark scheme in your answer.` : 'None of the mark scheme\'s key points were found in your answer.', pts: res };
}

/* ---------- AI marker ---------- */
const AI_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['parts'],
  properties: { parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'marks', 'feedback'],
    properties: { label: { type: 'string' }, marks: { type: 'integer' }, feedback: { type: 'string' } } } } }
};
const AI_SYS = 'You are a strict, fair Cambridge IGCSE examiner. Mark each student answer only against the mark scheme given for that part: award a mark for each marking point the answer clearly makes (accept equivalent wording and correct alternative methods the scheme allows; follow its guidance column, including "ecf", "oe", "ignore" and "reject" notes). Never exceed the maximum marks for a part. An empty answer scores 0. For each part give one or two short sentences of feedback addressed to the student: what earned marks and exactly what was missing. Reply only with the JSON.';
function aiPrompt(meta, items) {
  return `Paper: ${meta}\n\nMark each part. Return JSON {"parts":[{"label","marks","feedback"}]} with one entry per part, in the same order.\n\n` +
    items.map(it => `### Part ${it.label} (maximum ${it.max} mark${it.max > 1 ? 's' : ''})${it.q ? `\nQuestion (from the paper; may include earlier context): ${it.q}` : ''}\nMark scheme:\n${it.ms}${it.g ? `\nGuidance: ${it.g}` : ''}\nStudent answer:\n${it.ans || '(no answer)'}`).join('\n\n');
}
let anthropicMod = null;
async function aiClaude(c, meta, items) {
  if (!anthropicMod) anthropicMod = await import('https://esm.sh/@anthropic-ai/sdk');
  const Anthropic = anthropicMod.default;
  // The key belongs to the student and stays on their device, so calling from the browser is intended here.
  const client = new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true });
  const res = await client.beta.messages.create({
    model: c.model || AI_DEF.claude, max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: AI_SCHEMA } },
    system: AI_SYS,
    messages: [{ role: 'user', content: aiPrompt(meta, items) }]
  });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined to mark this paper.');
  if (res.stop_reason === 'max_tokens') throw new Error('The AI reply was cut off. Try marking fewer questions at once.');
  const txt = (res.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(txt);
}
async function aiGemini(c, meta, items) {
  // Busy or retired models fall through to the next one in the chain.
  const chain = c.model ? [c.model].concat(GEMINI_CHAIN.filter(m => m !== c.model)) : GEMINI_CHAIN;
  let last;
  for (const model of chain) {
    try { return await aiGeminiOne(c, model, meta, items); }
    catch (e) { last = e; if (!e.retry) throw e; }
  }
  throw last;
}
async function aiGeminiOne(c, model, meta, items) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: AI_SYS }] },
      contents: [{ role: 'user', parts: [{ text: aiPrompt(meta, items) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', required: ['parts'], properties: { parts: { type: 'ARRAY', items: { type: 'OBJECT', required: ['label', 'marks', 'feedback'], properties: { label: { type: 'STRING' }, marks: { type: 'INTEGER' }, feedback: { type: 'STRING' } } } } } } }
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((j.error && j.error.message) || 'Gemini error ' + r.status); e.retry = [404, 429, 500, 503].includes(r.status) || /no longer available|not found/i.test(e.message); throw e; }
  const txt = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('');
  if (!txt) throw new Error('Gemini sent an empty reply.');
  return JSON.parse(txt);
}
async function aiMark(meta, items) {
  const c = aiCfg();
  const out = c.prov === 'gemini' ? await aiGemini(c, meta, items) : await aiClaude(c, meta, items);
  const map = {};
  (out.parts || []).forEach((p, i) => { const it = items.find(x => x.label === String(p.label).replace(/\s+/g, '').toLowerCase()) || items[i]; if (it) map[it.label] = { m: Math.max(0, Math.min(it.max, Math.round(+p.marks || 0))), fb: String(p.feedback || '').slice(0, 400), src: 'ai' }; });
  return map;
}
function aiErrText(e) {
  const s = String((e && e.message) || e || '');
  if (/401|invalid.*key|authentication|API key not valid/i.test(s)) return 'the API key was refused — check it in Settings → Automatic marking';
  if (/429|rate|quota/i.test(s)) return 'the AI is busy or your free quota is used up — try again in a minute';
  if (/Failed to fetch|NetworkError|Load failed|import/i.test(s)) return 'you seem to be offline';
  return s.slice(0, 140);
}

/* ---------- run marking for the open paper ---------- */
async function autoMarkPaper(force) {
  const ws = U.ws, w = work(ws.k);
  w.auto = w.auto || {};
  const parts = wsParts().filter(p => p.max && p.a);
  const stale = p => { const r = w.auto[p.l]; return r && (r.ans || '') !== (w.ans[p.l] || '') && +w.marks[p.l] === r.m; };
  const todo = parts.filter(p => force || (w.marks[p.l] === undefined && !w.auto[p.l]) || stale(p));
  if (!todo.length) return;
  // Offline first, so there is always a result.
  todo.forEach(p => { const r = autoMarkOffline(p, w.ans[p.l]); if (r) { r.ans = w.ans[p.l] || ''; w.auto[p.l] = r; w.marks[p.l] = r.m; } });
  save();
  const answered = todo.filter(p => String(w.ans[p.l] || '').trim());
  if (!aiOn() || !answered.length) return;
  ws.aiBusy = true; if (U.ws === ws) renderPanel();
  try {
    const items = answered.map(p => ({ label: p.l, max: p.max, q: (p.t || '').slice(-600), ms: p.a.slice(0, 1500), g: (p.g || '').slice(0, 600), ans: String(w.ans[p.l]).slice(0, 2000) }));
    const meta = `${ws.comp && ws.comp.name ? ws.comp.name + ' — ' : ''}${ws.k}`;
    const res = {};
    for (let i = 0; i < items.length; i += 25) Object.assign(res, await aiMark(meta, items.slice(i, i + 25)));
    Object.keys(res).forEach(l => { res[l].ans = w.ans[l] || ''; w.auto[l] = res[l]; w.marks[l] = res[l].m; });
    save();
    ws.aiNote = null;
  } catch (e) {
    ws.aiNote = 'AI marking didn\'t work (' + aiErrText(e) + '), so these are the app\'s own offline marks.';
  }
  ws.aiBusy = false;
  if (U.ws === ws) renderPanel();
}
function autoFbHtml(w, p) {
  const r = w.auto && w.auto[p.l]; if (!r) return '';
  const edited = w.marks[p.l] !== undefined && +w.marks[p.l] !== r.m;
  const pts = r.src === 'auto' && r.pts && r.pts.length > 1 ? `<ul class="ampts">${r.pts.slice(0, 8).map(x => `<li class="${x.ok ? 'ok' : ''}">${x.ok ? '✓' : '○'} ${esc(x.t.slice(0, 110))}</li>`).join('')}</ul>` : '';
  return `<div class="amfb ${r.src}"><p class="xs"><b>${r.src === 'ai' ? 'AI examiner' : 'Auto-marked'}: ${r.m}${p.max ? '/' + p.max : ''}</b>${edited ? ' · you changed this' : ''}</p><p class="sm">${esc(r.fb)}</p>${pts}</div>`;
}

/* ---------- settings ---------- */
function aiCardHtml() {
  const c = aiCfg(), prov = c.prov || 'gemini';
  return `<div class="card col" id="aicard"><h2>Automatic marking</h2>
  <p class="sm mu" style="line-height:1.5">When you tap <b>Check with the mark scheme</b>, every answer is marked for you. Number answers and key points are matched offline. For written answers, an AI examiner marks much more accurately: add your own API key below. The key is saved in your own private Google Drive sync file (if you're signed in), so you only paste it once for all your devices. It is never put on the website or GitHub, and isn't in exported backup files.</p>
  <label class="f">AI examiner<select class="in" id="aiprov">${[['off', 'Off — offline marking only'], ['gemini', 'Google Gemini (free key)'], ['claude', 'Claude (Anthropic API key)']].map(([v, l]) => `<option value="${v}" ${prov === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="f">API key<input class="in" id="aikey" type="password" autocomplete="off" placeholder="${prov === 'claude' ? 'sk-ant-…' : 'AIza…'}" value="${esc(c.key || '')}"></label>
  <details><summary class="sm">Model (optional)</summary><label class="f">Model name<input class="in" id="aimodel" placeholder="${prov === 'claude' ? AI_DEF.claude : AI_DEF.gemini}" value="${esc(c.model || '')}"></label></details>
  <p class="xs mu" style="line-height:1.5">Gemini: get a free key at aistudio.google.com → Get API key. Claude: create a key at platform.claude.com (paid; marking a whole paper costs a few cents).</p>
  <div class="row"><button class="btn pri sm" data-act="aisave">Save</button><button class="btn sm" data-act="aitest">Test</button><span class="xs mu" id="aimsg">${aiOn() ? 'AI examiner is on.' : ''}</span></div></div>`;
}
Object.assign(ACT, {
  aisave: () => {
    const prov = document.getElementById('aiprov').value, key = document.getElementById('aikey').value.trim(), model = document.getElementById('aimodel').value.trim();
    aiSet({ prov, key, model }); toast(prov === 'off' ? 'Offline marking only' : key ? 'Saved — AI examiner is on' : 'Add your API key too');
    const m = document.getElementById('aimsg'); if (m) m.textContent = aiOn() ? 'AI examiner is on.' : '';
  },
  aitest: async () => {
    ACT.aisave(); const m = document.getElementById('aimsg');
    if (!aiOn()) return;
    m.textContent = 'Testing…';
    try {
      const r = await aiMark('Test', [{ label: '1', max: 2, ms: 'chlorophyll (1)\nabsorbs light (energy) (1)', g: '', ans: 'Chlorophyll absorbs light energy.' }]);
      m.textContent = r['1'] ? `Works ✓ (test answer scored ${r['1'].m}/2)` : 'Got a reply, but it was not in the right format.';
    } catch (e) { m.textContent = 'Didn\'t work: ' + aiErrText(e); }
  },
  wsremark: async () => { await autoMarkPaper(true); renderPanel(); toast('Marked again'); }
});
