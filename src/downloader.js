/* =====================================================================
   Auto Past Paper Web Scraper, Downloader & Google Drive Sync
   Past papers are © Cambridge University Press & Assessment.
   Keep downloaded PDFs private in your own Google Drive — never upload
   them to a public repository or website.
   ===================================================================== */
const SITE_CFG = (typeof DATA !== 'undefined' && DATA.siteConfig) ? DATA.siteConfig : {};
const DL_MIN_PDF_BYTES = 10240;
const DL_TIMEOUT_MS = 30000;
const DL_MAX_PAGES = 60;
const DL_MAX_DEPTH = 2;
const DL_SLUGS = {
  '0580': 'mathematics-0580',
  '0606': 'additional-mathematics-0606',
  '0610': 'biology-0610',
  '0620': 'chemistry-0620',
  '0625': 'physics-0625',
  '0654': 'co-ordinated-sciences-0654',
  '0500': 'first-language-english-0500',
  '0510': 'english-as-a-second-language-0510',
  '0475': 'literature-in-english-0475',
  '0478': 'computer-science-0478',
  '0417': 'ict-0417',
  '0450': 'business-studies-0450',
  '0455': 'economics-0455',
  '0452': 'accounting-0452',
  '0460': 'geography-0460',
  '0470': 'history-0470',
  '0457': 'global-perspectives-0457'
};

function gdClientId() {
  return ((typeof S !== 'undefined' && S.settings && S.settings.gdClientId) || SITE_CFG.googleClientId || '').trim();
}
function dlProxyUrl() {
  return ((typeof S !== 'undefined' && S.settings && S.settings.proxyUrl) || SITE_CFG.scraperProxyUrl || '').trim();
}
function dlDefaultSources() {
  const saved = (typeof S !== 'undefined' && S.settings && S.settings.tpl) ? S.settings.tpl : '';
  if (saved) return saved;
  return Array.isArray(SITE_CFG.defaultSources) ? SITE_CFG.defaultSources.join('\n') : '';
}
function dlSubjectSlug(c) {
  if (DL_SLUGS[c]) return DL_SLUGS[c];
  const nm = (typeof SUBJ !== 'undefined' && SUBJ[c] && SUBJ[c].name) ? SUBJ[c].name : c;
  return nm.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + c;
}

/* ---------------- Google Drive Sync & Storage ---------------- */
const gd = {
  _gis: null,
  isConnected() { return !!(U.gd.token && Date.now() < U.gd.exp - 30000); },
  loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (this._gis) return this._gis;
    this._gis = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = res;
      s.onerror = () => rej(new Error('Could not load Google Sign-In script'));
      document.head.appendChild(s);
    });
    return this._gis;
  },
  async connect(clientId, prompt = 'consent') {
    const cid = (clientId || gdClientId()).trim();
    if (!cid) throw new Error('Enter a Google OAuth Client ID first (see Advanced setup)');
    if (clientId && clientId.trim() !== (SITE_CFG.googleClientId || '').trim()) {
      S.settings.gdClientId = clientId.trim();
    }
    await this.loadGis();
    await new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: cid,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: r => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          U.gd.token = r.access_token;
          U.gd.exp = Date.now() + ((r.expires_in || 3600) * 1000);
          S.settings.gdConnected = true;
          res();
        }
      });
      tc.requestAccessToken({ prompt });
    });
    await this.ensureFolders();
    await this.listPdfs();
  },
  async token() {
    if (this.isConnected()) return U.gd.token;
    const cid = gdClientId();
    if (!cid) throw new Error('Google Drive not linked');
    await this.connect(cid, '');
    return U.gd.token;
  },
  async api(path, opts = {}) {
    const tok = await this.token();
    const headers = Object.assign({ Authorization: 'Bearer ' + tok }, opts.headers || {});
    const res = await fetch('https://www.googleapis.com/drive/v3/' + path, Object.assign({}, opts, { headers }));
    if (!res.ok) throw new Error(`Drive API ${res.status}`);
    return res;
  },
  async findOrCreateFolder(name, parentId) {
    const q = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${name}' and trashed=false` + (parentId ? ` and '${parentId}' in parents` : ` and 'root' in parents`));
    const d = await (await this.api(`files?q=${q}&fields=files(id,name)&spaces=drive`)).json();
    if (d.files && d.files.length) return d.files[0].id;
    const body = { name, mimeType: 'application/vnd.google-apps.folder' };
    if (parentId) body.parents = [parentId];
    const cr = await (await this.api('files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    return cr.id;
  },
  async ensureFolders() {
    if (!U.gd.folderId) U.gd.folderId = await this.findOrCreateFolder('IGCSE-Study');
    if (!U.gd.pdfsId) U.gd.pdfsId = await this.findOrCreateFolder('pdfs', U.gd.folderId);
  },
  async listPdfs() {
    await this.ensureFolders();
    const map = {};
    let pt = '';
    do {
      const q = encodeURIComponent(`'${U.gd.pdfsId}' in parents and trashed=false`);
      const d = await (await this.api(`files?q=${q}&fields=nextPageToken,files(id,name)&pageSize=1000${pt ? '&pageToken=' + encodeURIComponent(pt) : ''}`)).json();
      (d.files || []).forEach(f => {
        if (f.name.toLowerCase().endsWith('.pdf')) {
          const stem = f.name.slice(0, -4);
          map[stem] = f.id;
          S.pdfs[stem] = 1;
        }
      });
      pt = d.nextPageToken || '';
    } while (pt);
    U.gd.files = map;
    save(true);
    return map;
  },
  async getPdf(stem) {
    if (U.pdfMem && U.pdfMem.has(stem)) return U.pdfMem.get(stem);
    await this.ensureFolders();
    let id = U.gd.files[stem];
    if (!id) {
      const q = encodeURIComponent(`'${U.gd.pdfsId}' in parents and name='${stem}.pdf' and trashed=false`);
      const d = await (await this.api(`files?q=${q}&fields=files(id)`)).json();
      if (d.files && d.files.length) { id = d.files[0].id; U.gd.files[stem] = id; }
    }
    if (!id) return null;
    const res = await this.api(`files/${id}?alt=media`);
    const blob = await res.blob();
    if (U.pdfMem) U.pdfMem.set(stem, blob);
    return blob;
  },
  async uploadPdf(stem, blob) {
    await this.ensureFolders();
    const tok = await this.token();
    let id = U.gd.files[stem];
    if (id) {
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/pdf' }, body: blob
      });
      if (!res.ok) throw new Error(`Drive upload ${res.status}`);
      S.pdfs[stem] = 1;
      if (U.pdfMem) U.pdfMem.set(stem, blob);
      return id;
    }
    const meta = new Blob([JSON.stringify({ name: stem + '.pdf', parents: [U.gd.pdfsId] })], { type: 'application/json' });
    const form = new FormData();
    form.append('metadata', meta);
    form.append('file', blob, stem + '.pdf');
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: form
    });
    if (!res.ok) throw new Error(`Drive upload ${res.status}`);
    const d = await res.json();
    U.gd.files[stem] = d.id;
    S.pdfs[stem] = 1;
    if (U.pdfMem) U.pdfMem.set(stem, blob);
    return d.id;
  },
  async syncState(mode = 'auto') {
    await this.ensureFolders();
    const tok = await this.token();
    if (!U.gd.syncId) {
      const q = encodeURIComponent(`'${U.gd.folderId}' in parents and name='igcse-study-sync.json' and trashed=false`);
      const d = await (await this.api(`files?q=${q}&fields=files(id)`)).json();
      if (d.files && d.files.length) U.gd.syncId = d.files[0].id;
    }
    let remote = null;
    if (U.gd.syncId && mode !== 'push') {
      try { remote = await (await this.api(`files/${U.gd.syncId}?alt=media`)).json(); } catch (e) {}
    }
    if (mode === 'pull-only' && !remote) {
      U.gd.status = 'No backup found in Google Drive yet';
      return 'empty';
    }
    if (remote && (mode === 'pull' || mode === 'pull-only' || (mode === 'auto' && (remote.updatedAt || 0) > (S.updatedAt || 0)))) {
      const keepCid = S.settings.gdClientId;
      const keepProxy = S.settings.proxyUrl;
      S = Object.assign(defaults(), remote);
      S.settings = Object.assign(
        defaults().settings,
        remote.settings || {},
        {
          gdClientId: keepCid || (remote.settings && remote.settings.gdClientId) || '',
          proxyUrl: keepProxy || (remote.settings && remote.settings.proxyUrl) || '',
          gdConnected: true
        }
      );
      Object.keys(U.gd.files).forEach(k => { S.pdfs[k] = 1; });
      save(true);
      U.gd.status = 'Synced from Google Drive';
      return 'pulled';
    }
    const drivePdfs = {};
    Object.keys(U.gd.files).forEach(k => { drivePdfs[k] = 1; });
    const payloadObj = Object.assign({}, S, { pdfs: drivePdfs });
    const payload = new Blob([JSON.stringify(payloadObj)], { type: 'application/json' });
    if (U.gd.syncId) {
      await fetch(`https://www.googleapis.com/upload/drive/v3/files/${U.gd.syncId}?uploadType=media`, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: payload
      });
    } else {
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ name: 'igcse-study-sync.json', parents: [U.gd.folderId] })], { type: 'application/json' }));
      form.append('file', payload, 'igcse-study-sync.json');
      const r = await (await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: form
      })).json();
      U.gd.syncId = r.id;
    }
    U.gd.status = 'Synced to Google Drive';
    return 'pushed';
  }
};

async function getPdfBlob(file) {
  if (U.pdfMem && U.pdfMem.has(file)) return U.pdfMem.get(file);
  try { const local = await idb.get(file); if (local) return local; } catch (e) {}
  if (S.settings.gdConnected || gd.isConnected()) {
    try { return await gd.getPdf(file); } catch (e) { toast('Reconnect Google Drive to load this PDF'); }
  }
  return null;
}

async function savePdfTarget(target, blob) {
  if (gd.isConnected()) {
    await gd.uploadPdf(target, blob);
  } else {
    await idb.put(target, blob);
    S.pdfs[target] = 1;
  }
}

function gdReconnectBanner() {
  if (!S.settings.gdConnected || gd.isConnected()) return '';
  return `<div class="alert blu row sp wrap" style="margin-bottom:14px"><span>Google Drive session expired — reconnect to sync progress and stream your Drive PDFs.</span><button class="btn sm pri" data-act="gdconnect">Reconnect Google Drive</button></div>`;
}

function gdCardHtml(isSetup = false) {
  const connected = gd.isConnected();
  const hasSiteCid = !!(SITE_CFG.googleClientId && SITE_CFG.googleClientId.trim());
  const cidInput = `<label class="f">Google OAuth Client ID<input class="in" id="gd-cid" placeholder="123456789-abc.apps.googleusercontent.com" value="${esc(S.settings.gdClientId)}"></label>
    <details class="xs mu"><summary style="cursor:pointer">How to get a free Google Client ID (2 min) ▾</summary><ol style="padding-left:18px;margin:6px 0 0;line-height:1.55"><li>Open <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">Google Cloud Console</a> → create a project → enable <b>Google Drive API</b>.</li><li>Go to <b>APIs &amp; Services → Credentials → Create Credentials → OAuth client ID → Web application</b>.</li><li>Add this site's origin (<code>${esc(location.origin)}</code>) to <b>Authorized JavaScript origins</b> and paste the Client ID above.</li></ol></details>`;
  return `<div class="card col" style="gap:10px">
    <div class="row sp wrap"><h2 style="margin:0">Google Drive sync</h2><span class="tag ${connected ? 'grn' : ''}">${connected ? 'Connected ✓' : S.settings.gdConnected ? 'Reconnect needed' : 'Not linked'}</span></div>
    <p class="sm mu" style="line-height:1.5">Link your Google Drive so your progress, flashcards, and past paper PDFs stay in your own <code>IGCSE-Study</code> folder and stream across all your devices.</p>
    ${hasSiteCid ? `<details class="xs mu"><summary style="cursor:pointer">Custom Google Client ID ▾</summary><div class="col" style="margin-top:8px">${cidInput}</div></details>` : cidInput}
    <div class="row wrap" style="gap:8px">
      <button class="btn ${connected ? '' : 'pri'}" data-act="gdconnect">${connected ? 'Reconnect Google Drive' : 'Link Google Drive'}</button>
      ${connected ? `<button class="btn" data-act="gdsync">Sync now</button>${isSetup ? '' : '<button class="btn" data-act="gdpull">Pull from Drive</button>'}` : ''}
    </div>
    ${U.gd.status ? `<p class="xs mu">${esc(U.gd.status)}</p>` : ''}
  </div>`;
}

/* ---------------- Cambridge Naming & Web Scraper Engine ---------------- */
function dlBuildStem(code, session, year, docType, paper, variant) {
  const yy = z2(Number(year) % 100);
  if (docType === 'er' || docType === 'gt') return `${code}_${session}${yy}_${docType}`;
  return `${code}_${session}${yy}_${docType}_${paper}${variant}`;
}

function dlParseStem(str) {
  const m = String(str || '').toLowerCase().match(/(\d{4})_([msw])(\d{2})_(qp|ms|in|ci|er|gt)(?:_(\d)(\d))?(?!\d)/);
  if (!m) return null;
  if ((m[4] === 'er' || m[4] === 'gt') && m[5]) return `${m[1]}_${m[2]}${m[3]}_${m[4]}`;
  if ((m[4] === 'qp' || m[4] === 'ms' || m[4] === 'in' || m[4] === 'ci') && (!m[5] || !m[6])) return null;
  return (m[4] === 'er' || m[4] === 'gt') ? `${m[1]}_${m[2]}${m[3]}_${m[4]}` : `${m[1]}_${m[2]}${m[3]}_${m[4]}_${m[5]}${m[6]}`;
}

function dlParseYears(raw) {
  const out = new Set();
  String(raw || '2022-2026').split(',').forEach(part => {
    const p = part.trim();
    if (!p) return;
    const rng = p.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
    if (rng) {
      let a = +rng[1], b = +rng[2];
      if (a > b) [a, b] = [b, a];
      for (let y = a; y <= b; y++) out.add(y);
    } else if (/^\d{4}$/.test(p)) {
      out.add(+p);
    }
  });
  if (!out.size) return [2022, 2023, 2024, 2025, 2026];
  return [...out].sort((a, b) => b - a);
}

function dlSelectedCodes() {
  const src = (U.pick && Object.keys(U.pick).length) ? U.pick : S.subjects;
  return ORDER.filter(c => src[c]);
}

function dlTierOf(c) {
  return (U.pick && U.pick[c]) || tierOf(c);
}

function dlCompsFor(c, year) {
  const s = SUBJ[c];
  const legacy = year && s.currentStructureFrom && year < s.currentStructureFrom && s.legacyComponents && s.legacyComponents.length;
  const list = legacy ? s.legacyComponents.filter(p => (!p.from || year >= p.from) && (!p.to || year <= p.to)) : s.components;
  const t = dlTierOf(c);
  return list.filter(p => !['coursework', 'oral'].includes(p.type))
    .filter(p => !p.tier || p.tier === 'All' || t === 'All' || p.tier === t || (Array.isArray(p.tier) && p.tier.includes(t)));
}

function dlExpectedMap(codes, years, sessions, types) {
  const map = new Map();
  for (const c of codes) {
    const slug = dlSubjectSlug(c);
    const subjName = SUBJ[c].name || c;
    for (const y of years) {
      const yy = z2(y % 100);
      const papers = [...new Set(dlCompsFor(c, y).map(p => p.paper).filter(Boolean))];
      for (const s of sessions) {
        if (s === 'm' && SUBJ[c].marchSeries === false) continue;
        for (const t of types) {
          if (t === 'er' || t === 'gt') {
            const file = dlBuildStem(c, s, y, t);
            map.set(file, {
              code: c, subject_slug: slug, subject_name: subjName,
              session: s, year: y, yy, doc_type: t, paper: '', variant: '', pv: '',
              file, filename: file + '.pdf'
            });
          } else {
            for (const p of papers) {
              for (const v of variantsFor(s)) {
                const file = dlBuildStem(c, s, y, t, p, v);
                map.set(file, {
                  code: c, subject_slug: slug, subject_name: subjName,
                  session: s, year: y, yy, doc_type: t, paper: String(p), variant: String(v), pv: '' + p + v,
                  file, filename: file + '.pdf'
                });
              }
            }
          }
        }
      }
    }
  }
  return map;
}

function dlRenderTpl(tpl, spec) {
  return tpl
    .replace(/\{code\}/g, spec.code)
    .replace(/\{session\}/g, spec.session)
    .replace(/\{yy\}/g, spec.yy)
    .replace(/\{year\}/g, String(spec.year))
    .replace(/\{type\}/g, spec.doc_type)
    .replace(/\{paper\}/g, spec.paper)
    .replace(/\{variant\}/g, spec.variant)
    .replace(/\{pv\}/g, spec.pv)
    .replace(/\{file\}/g, spec.file)
    .replace(/\{subject_slug\}/g, spec.subject_slug);
}

function dlClassifySource(line) {
  if (/\{(file|pv|type)\}/i.test(line) || /\.pdf($|\?)/i.test(line)) return 'template';
  return 'page';
}

function dlExtractLinksFromHtml(html, baseUrl) {
  const out = [];
  const seen = new Set();
  const pushLink = (rawHref, text) => {
    const h = (rawHref || '').trim();
    if (!h || h.startsWith('#') || /^(javascript|mailto|tel|data):/i.test(h)) return;
    try {
      const abs = new URL(h, baseUrl);
      if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return;
      abs.hash = '';
      const key = abs.toString();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ href: key, text: (text || '').replace(/\s+/g, ' ').trim() });
    } catch (e) {}
  };
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('a[href]').forEach(a => pushLink(a.getAttribute('href'), a.textContent || ''));
      return out;
    } catch (e) {}
  }
  const re = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const rawHref = m[1] || m[2] || m[3] || '';
    const txt = (m[4] || '').replace(/<[^>]+>/g, ' ');
    pushLink(rawHref, txt);
  }
  return out;
}

function dlParseRetryAfter(val) {
  if (!val) return null;
  const n = Number(val.trim());
  if (Number.isFinite(n) && n >= 0) return n * 1000;
  const t = Date.parse(val);
  return Number.isFinite(t) ? Math.max(0, t - Date.now()) : null;
}

async function dlFetch(url, signal, proxyOverride) {
  const proxy = (proxyOverride !== undefined ? proxyOverride : dlProxyUrl()).trim();
  const targetUrl = proxy
    ? (proxy.includes('{url}') ? proxy.replace(/\{url\}/g, encodeURIComponent(url)) : proxy + (proxy.includes('?') ? '&' : '?') + 'url=' + encodeURIComponent(url))
    : url;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error('timeout')), DL_TIMEOUT_MS);
  const onAbort = () => ac.abort();
  if (signal) {
    if (signal.aborted) { clearTimeout(timer); ac.abort(); }
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await fetch(targetUrl, { signal: ac.signal });
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

async function dlFetchWithPolicy(url, state, opts = {}) {
  let host = 'default';
  try { host = new URL(url).host; } catch (e) {}
  if (state.disabledHosts.has(host)) return { skippedHost: true, status: 403 };
  const delayMs = Math.max(100, Number(opts.delayMs || 1200));

  for (let att = 0; att <= 3; att++) {
    if (state.stop) return { aborted: true };
    const wait = delayMs - (Date.now() - state.lastReqTs);
    if (wait > 0 && state.lastReqTs > 0) await new Promise(r => setTimeout(r, wait));
    state.lastReqTs = Date.now();
    try {
      const res = await dlFetch(url, opts.signal, opts.proxyUrl);
      if (res.status === 403) {
        state.c403[host] = (state.c403[host] || 0) + 1;
        if (state.c403[host] >= 3) state.disabledHosts.add(host);
        return { res, status: 403 };
      }
      state.c403[host] = 0;
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        if (att < 3 && !state.stop) {
          const ra = dlParseRetryAfter(res.headers && res.headers.get ? res.headers.get('Retry-After') : '');
          const backoff = ra !== null ? ra : Math.min(15000, Math.max(delayMs, 1000 * Math.pow(2, att + 1)));
          await new Promise(r => setTimeout(r, Math.min(backoff, 15000)));
          continue;
        }
      }
      return { res, status: res.status };
    } catch (e) {
      if (state.stop || (opts.signal && opts.signal.aborted)) return { aborted: true };
      const msg = String(e && e.message || e);
      if (msg.includes('timeout') && att < 2) {
        await new Promise(r => setTimeout(r, Math.max(delayMs, 1000 * Math.pow(2, att))));
        continue;
      }
      return { corsOrNetErr: true, error: msg };
    }
  }
  return { status: 0 };
}

function dlReadFormOpts() {
  const srcEl = $('#dl-sources'), yrEl = $('#dl-years'), tyEl = $('#dl-types'), dEl = $('#dl-delay'), pxEl = $('#dl-proxy');
  const sessEls = document.querySelectorAll('input[name="dl-sess"]');
  const sessions = sessEls.length ? [...sessEls].filter(x => x.checked).map(x => x.value) : ['s', 'w', 'm'];
  const rawSources = srcEl ? srcEl.value : dlDefaultSources();
  const yearsRaw = yrEl ? yrEl.value : (U.dl.years || '2022-2026');
  const typesRaw = tyEl ? tyEl.value : (U.dl.types || 'qp,ms');
  const delaySec = dEl ? Math.max(0.2, parseFloat(dEl.value) || 1.5) : (U.dl.delay || 1.5);
  const proxy = pxEl ? pxEl.value.trim() : dlProxyUrl();
  U.dl.years = yearsRaw;
  U.dl.types = typesRaw;
  U.dl.sessions = sessions;
  U.dl.delay = delaySec;
  if (srcEl) {
    S.settings.tpl = rawSources.trim();
    if (S.settings.tpl) S.settings.source = 'tpl';
  }
  if (pxEl) S.settings.proxyUrl = proxy;
  save(true);
  return {
    lines: rawSources.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    years: dlParseYears(yearsRaw),
    sessions: sessions.length ? sessions : ['s', 'w', 'm'],
    types: typesRaw.split(',').map(s => s.trim()).filter(Boolean),
    delayMs: Math.round(delaySec * 1000),
    proxyUrl: proxy
  };
}

function dlExpandPageSeeds(line, codes, years, sessions) {
  if (!/\{/.test(line)) return [line];
  const out = new Set();
  const useYears = /\{(year|yy)\}/.test(line) ? years : [years[0] || 2024];
  const useSessions = /\{session\}/.test(line) ? sessions : ['s'];
  for (const c of codes) {
    const slug = dlSubjectSlug(c);
    for (const y of useYears) {
      const yy = z2(y % 100);
      for (const s of useSessions) {
        out.add(
          line.replace(/\{code\}/g, c).replace(/\{subject_slug\}/g, slug)
            .replace(/\{year\}/g, String(y)).replace(/\{yy\}/g, yy).replace(/\{session\}/g, s)
        );
      }
    }
  }
  return [...out];
}

function dlLinkScore(link, codes, years) {
  const hay = (link.href + ' ' + link.text).toLowerCase();
  if (/\.(zip|rar|7z|png|jpe?g|gif|svg|css|js|ico|mp4|mp3|docx?|xlsx?|pptx?)($|\?)/i.test(link.href)) return -1;
  let score = 0;
  for (const c of codes) {
    if (hay.includes(c)) score += 10;
    const words = (SUBJ[c].name || '').toLowerCase().split(/\s+/).filter(w => w.length >= 4);
    if (words.some(w => hay.includes(w))) score += 5;
  }
  if (years.some(y => hay.includes(String(y)))) score += 3;
  if (/(igcse|cambridge|paper|past|exam|syllabus|qp|ms|0\d{3})/.test(hay)) score += 2;
  return score;
}

function dlUpdateLiveUI() {
  const box = $('#dl-live');
  if (box) box.innerHTML = dlLiveSectionHtml();
}

async function dlScanSources(custom) {
  if (U.dl.scanning || U.dl.saving) return;
  const opts = custom || dlReadFormOpts();
  const codes = (custom && custom.codes) || dlSelectedCodes();
  if (!codes.length) { toast('Choose at least one subject first'); return []; }
  if (!opts.lines.length) { toast('Paste at least one paper web page or URL template'); return []; }

  const wantedMap = dlExpectedMap(codes, opts.years, opts.sessions, opts.types);
  const pageSeeds = [];
  const tplLines = [];
  const directPdfs = [];

  for (const line of opts.lines) {
    if (dlClassifySource(line) === 'template') {
      if (/\{/.test(line)) tplLines.push(line);
      else directPdfs.push(line);
    } else {
      dlExpandPageSeeds(line, codes, opts.years, opts.sessions).forEach(u => pageSeeds.push(u));
    }
  }

  U.dl.scanning = true;
  U.dl.stop = false;
  U.dl.discovered = [];
  U.dl.log = [];
  U.dl.summary = null;
  U.dl.pagesCrawled = 0;
  U.dl.corsBlocked = false;
  U.dl.status = pageSeeds.length ? `Scanning ${pageSeeds.length} source page(s)…` : 'Building paper list from URL templates…';
  if (!custom) dlUpdateLiveUI();

  const state = { stop: false, lastReqTs: 0, c403: {}, disabledHosts: new Set() };
  U.dl._state = state;
  const scrapedByStem = new Map();
  const addScraped = (stem, url) => {
    if (!wantedMap.has(stem)) return;
    if (!scrapedByStem.has(stem)) scrapedByStem.set(stem, []);
    const arr = scrapedByStem.get(stem);
    if (!arr.includes(url)) arr.push(url);
  };

  for (const pdfUrl of directPdfs) {
    const stem = dlParseStem(pdfUrl);
    if (stem) addScraped(stem, pdfUrl);
  }

  // BFS crawler across web page sources
  if (pageSeeds.length) {
    const visited = new Set();
    const bfs = pageSeeds.map(u => {
      let host = '';
      try { host = new URL(u).host; } catch (e) {}
      return { url: u, depth: 0, seedHost: host };
    });

    while (bfs.length && visited.size < DL_MAX_PAGES && !U.dl.stop) {
      const { url, depth, seedHost } = bfs.shift();
      if (visited.has(url)) continue;
      visited.add(url);
      U.dl.pagesCrawled = visited.size;
      U.dl.status = `Crawling page ${visited.size}/${DL_MAX_PAGES}: ${url} (${scrapedByStem.size} papers found)`;
      if (!custom) dlUpdateLiveUI();

      const r = await dlFetchWithPolicy(url, state, { delayMs: opts.delayMs, proxyUrl: opts.proxyUrl });
      if (r.aborted) break;
      if (r.corsOrNetErr) {
        U.dl.corsBlocked = true;
        U.dl.log.push(`! Could not reach ${url} directly (${r.error})`);
        continue;
      }
      if (!r.res || !r.res.ok) continue;

      const ct = (r.res.headers && r.res.headers.get ? r.res.headers.get('Content-Type') || '' : '').toLowerCase();
      if (ct.includes('pdf')) {
        const stem = dlParseStem(url);
        if (stem) addScraped(stem, url);
        continue;
      }

      let html = '';
      try { html = await r.res.text(); } catch (e) { continue; }
      const links = dlExtractLinksFromHtml(html, url);
      const nextSubpages = [];

      for (const lk of links) {
        const stem = dlParseStem(lk.href) || dlParseStem(lk.text);
        if (stem && wantedMap.has(stem)) {
          addScraped(stem, lk.href);
          continue;
        }
        if (depth >= DL_MAX_DEPTH || /\.pdf($|\?)/i.test(lk.href)) continue;
        let lkHost = '';
        try { lkHost = new URL(lk.href).host; } catch (e) {}
        if (lkHost !== seedHost || visited.has(lk.href)) continue;
        const sc = dlLinkScore(lk, codes, opts.years);
        if (sc > 0 || (depth === 0 && sc >= 0)) {
          nextSubpages.push({ url: lk.href, depth: depth + 1, seedHost, score: sc });
        }
      }
      nextSubpages.sort((a, b) => b.score - a.score);
      nextSubpages.slice(0, 30).forEach(x => { if (!visited.has(x.url)) bfs.push(x); });
    }
  }

  // Combine scraped links + URL templates
  const discovered = [];
  for (const [stem, spec] of wantedMap.entries()) {
    const urls = [...(scrapedByStem.get(stem) || [])];
    for (const tmpl of tplLines) {
      const rendered = dlRenderTpl(tmpl, spec);
      if (!urls.includes(rendered)) urls.push(rendered);
    }
    const scraped = scrapedByStem.has(stem);
    if (tplLines.length ? urls.length > 0 : scraped) {
      discovered.push({
        spec,
        urls,
        scraped,
        alreadySaved: !!(typeof S !== 'undefined' && S.pdfs && S.pdfs[stem])
      });
    }
  }

  U.dl.scanning = false;
  U.dl._state = null;
  U.dl.discovered = discovered;

  const newCount = discovered.filter(x => !x.alreadySaved).length;
  if (U.dl.corsBlocked && !discovered.length) {
    U.dl.status = 'Browser security (CORS) blocked reading that external site directly. Add a CORS Relay in Advanced settings below, or use Import PDFs or ZIPs.';
  } else if (discovered.length) {
    U.dl.status = `Found ${discovered.length} paper(s) across ${codes.length} syllabus(es) (${newCount} new, ${discovered.length - newCount} already saved).`;
  } else {
    U.dl.status = `Crawled ${U.dl.pagesCrawled} page(s) — no matching papers found for your chosen syllabuses and years.`;
  }
  if (!custom) rerender();
  return discovered;
}

async function dlSaveDiscovered(dest = 'drive', customOpts) {
  if (U.dl.saving || U.dl.scanning) return null;
  if (!U.dl.discovered.length) {
    toast('Click “Scan & Find Papers” first');
    return null;
  }

  if (dest === 'drive' && !gd.isConnected()) {
    const cid = ($('#gd-cid') && $('#gd-cid').value.trim()) || gdClientId();
    if (!cid) {
      const adv = $('#dl-adv');
      if (adv) adv.open = true;
      U.dl.status = 'Enter your Google OAuth Client ID below to link Google Drive.';
      toast(U.dl.status);
      dlUpdateLiveUI();
      return null;
    }
    try {
      U.dl.status = 'Connecting Google Drive…';
      dlUpdateLiveUI();
      await gd.connect(cid);
      await gd.syncState('pull-only').catch(() => {});
      U.dl.discovered.forEach(d => { d.alreadySaved = !!S.pdfs[d.spec.file]; });
    } catch (e) {
      U.dl.status = e.message || 'Could not link Google Drive';
      toast(U.dl.status);
      rerender();
      return null;
    }
  }

  const delayMs = customOpts ? customOpts.delayMs : Math.round((U.dl.delay || 1.5) * 1000);
  const proxyUrl = customOpts ? customOpts.proxyUrl : dlProxyUrl();
  const items = U.dl.discovered;
  const stats = {};
  dlSelectedCodes().forEach(c => { stats[c] = { saved: 0, already: 0, notFound: 0 }; });

  U.dl.saving = true;
  U.dl.stop = false;
  U.dl.done = 0;
  U.dl.total = items.length;
  U.dl.log = [];
  U.dl.summary = null;
  U.dl.corsBlocked = false;
  const state = { stop: false, lastReqTs: 0, c403: {}, disabledHosts: new Set() };
  U.dl._state = state;
  dlUpdateLiveUI();

  for (let i = 0; i < items.length && !U.dl.stop; i++) {
    const it = items[i], spec = it.spec;
    if (!stats[spec.code]) stats[spec.code] = { saved: 0, already: 0, notFound: 0 };
    U.dl.done = i + 1;

    if (S.pdfs[spec.file]) {
      it.alreadySaved = true;
      stats[spec.code].already++;
      U.dl.log.push(`[${i + 1}/${items.length}] ${spec.file} \u2013 already ${dest === 'drive' ? 'on Drive' : 'saved'}`);
      if (i % 5 === 0) dlUpdateLiveUI();
      continue;
    }

    U.dl.status = `[${i + 1}/${items.length}] Fetching ${spec.filename}…`;
    dlUpdateLiveUI();

    let saved = false;
    for (const url of it.urls) {
      if (U.dl.stop) break;
      const r = await dlFetchWithPolicy(url, state, { delayMs, proxyUrl });
      if (r.aborted) break;
      if (r.corsOrNetErr) { U.dl.corsBlocked = true; continue; }
      if (!r.res || !r.res.ok) continue;

      try {
        const buf = await r.res.arrayBuffer();
        const u8 = new Uint8Array(buf);
        if (buf.byteLength > DL_MIN_PDF_BYTES && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) {
          const blob = new Blob([buf], { type: 'application/pdf' });
          if (dest === 'drive') await gd.uploadPdf(spec.file, blob);
          else { await idb.put(spec.file, blob); S.pdfs[spec.file] = 1; }
          it.alreadySaved = true;
          saved = true;
          break;
        }
      } catch (e) {
        U.dl.log.push(`! Error saving ${spec.file}: ${e.message || e}`);
      }
    }

    if (saved) {
      stats[spec.code].saved++;
      U.dl.log.push(`[${i + 1}/${items.length}] ${spec.file} \u2713 saved to ${dest === 'drive' ? 'Google Drive' : 'this device'}`);
    } else if (!U.dl.stop) {
      stats[spec.code].notFound++;
      U.dl.log.push(`[${i + 1}/${items.length}] ${spec.file} \u2717 not found`);
    }
    dlUpdateLiveUI();
  }

  U.dl.saving = false;
  U.dl._state = null;
  U.dl.summary = stats;
  save(dest === 'drive');
  if (dest === 'drive' && gd.isConnected() && S.onboarded) {
    await gd.syncState('push').catch(() => {});
  }
  const totals = Object.values(stats).reduce((a, x) => ({
    saved: a.saved + x.saved, already: a.already + x.already, notFound: a.notFound + x.notFound
  }), { saved: 0, already: 0, notFound: 0 });
  U.dl.status = `${U.dl.stop ? 'Stopped' : 'Done'}: ${totals.saved} saved to ${dest === 'drive' ? 'Google Drive' : 'this device'}, ${totals.already} already had, ${totals.notFound} not available.`;
  rerender();
  return stats;
}

function dlLiveSectionHtml() {
  const d = U.dl;
  const disc = d.discovered || [];
  const toSave = disc.filter(x => !x.alreadySaved).length;
  const connected = gd.isConnected();

  let promptCard = '';
  if (disc.length && !d.scanning && !d.saving) {
    if (!connected) {
      promptCard = `<div class="alert blu col" style="gap:10px">
        <p class="b">Found ${disc.length} paper(s) for your syllabuses${toSave < disc.length ? ` (${toSave} new)` : ''}!</p>
        <p class="sm">Link your Google Drive to automatically save these PDFs privately to your <code>IGCSE-Study/pdfs</code> folder so you can use them on any device.</p>
        <div class="row wrap" style="gap:8px">
          <button class="btn pri" data-act="dlsavedrive">${ic('cloud', 'width="16" height="16"')} Link Google Drive &amp; Save ${toSave || disc.length} Papers</button>
          <button class="btn ghost sm" data-act="dlsavelocal">Save on this device only</button>
        </div>
      </div>`;
    } else {
      promptCard = `<div class="alert blu col" style="gap:10px">
        <p class="b">Google Drive linked ✓ — ${toSave ? `${toSave} new paper(s) ready to save` : 'all discovered papers are already on your Drive'}</p>
        <div class="row wrap" style="gap:8px">
          <button class="btn pri" data-act="dlsavedrive" ${toSave ? '' : 'disabled'}>${ic('cloud', 'width="16" height="16"')} ${toSave ? `Save ${toSave} Papers to Google Drive` : 'All saved on Google Drive ✓'}</button>
        </div>
      </div>`;
    }
  }

  let summaryHtml = '';
  if (d.summary) {
    const rows = Object.entries(d.summary).map(([c, st]) =>
      `<tr><td><b>${esc(SUBJ[c] ? SUBJ[c].name : c)}</b> <span class="mu xs">${c}</span></td><td>${st.saved}</td><td>${st.already}</td><td>${st.notFound}</td></tr>`
    ).join('');
    summaryHtml = `<div class="scroll"><table class="t"><thead><tr><th>Subject</th><th>Saved</th><th>Already had</th><th>Not found</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  const progHtml = d.saving
    ? `<progress style="width:100%;height:8px" value="${d.done}" max="${Math.max(1, d.total)}"></progress>`
    : '';
  const logHtml = d.log.length
    ? `<pre class="xs mu" style="max-height:190px;overflow:auto;background:var(--s2);padding:10px;border-radius:10px;margin:0;white-space:pre-wrap;line-height:1.45">${esc(d.log.slice(-80).join('\n'))}</pre>`
    : '';

  return `<div class="col" style="gap:10px">
    ${d.status ? `<p class="sm ${d.corsBlocked && !disc.length ? '' : 'b'}" style="${d.corsBlocked && !disc.length ? 'color:var(--red)' : ''}">${esc(d.status)}</p>` : ''}
    ${progHtml}
    ${(d.scanning || d.saving) ? `<div class="row"><button class="btn danger sm" data-act="dlstop">Stop</button></div>` : ''}
    ${promptCard}
    ${summaryHtml}
    ${logHtml}
  </div>`;
}

function downloaderPageHtml(isOnboarding = false) {
  const codes = dlSelectedCodes();
  const chips = codes.map(c => {
    const papers = [...new Set(dlCompsFor(c).map(p => p.paper).filter(Boolean))].join(', ');
    return `<span class="tag ac">${esc(SUBJ[c].name)} (${c}${papers ? ' · P' + papers : ''})</span>`;
  }).join('');
  const sessSet = new Set(U.dl.sessions || ['s', 'w', 'm']);
  const typesVal = U.dl.types || 'qp,ms';
  const hasSiteCid = !!(SITE_CFG.googleClientId && SITE_CFG.googleClientId.trim());
  const hasSiteProxy = !!(SITE_CFG.scraperProxyUrl && SITE_CFG.scraperProxyUrl.trim());
  const busy = U.dl.scanning || U.dl.saving;

  return `<div class="col" style="gap:14px">
    <div class="card col" style="gap:12px">
      <div class="row sp wrap"><h2 style="margin:0">Auto Past Paper Scraper &amp; Downloader</h2><span class="tag">${Object.keys(S.pdfs).length} PDFs linked</span></div>
      <p class="sm mu" style="line-height:1.55">Paste your school paper portal page(s) or link templates below. The scraper crawls for past papers matching your chosen syllabuses, then prompts you to link your Google Drive to save them automatically.</p>
      <div class="row wrap" style="gap:6px">${chips || '<span class="xs mu">No subjects selected yet.</span>'}</div>

      <label class="f">Source web page(s) or URL template(s) — one per line
        <textarea class="in" id="dl-sources" rows="3" placeholder="https://papers.example-school.org/igcse/&#10;https://papers.example-school.org/{code}/{file}.pdf">${esc(dlDefaultSources())}</textarea>
      </label>

      <details class="xs mu"><summary style="cursor:pointer">How to add a paper source (web page or URL template) ▾</summary>
        <ul style="padding-left:18px;margin:6px 0 0;line-height:1.55">
          <li><b>Web page / folder scraper:</b> paste any index page URL (e.g. <code>https://papers.example-school.org/igcse/</code> or <code>https://papers.example-school.org/{code}/</code>) — the scraper crawls links for your syllabuses and finds the PDFs automatically.</li>
          <li><b>URL template:</b> open one paper in your browser, copy its link, and replace the changing parts with placeholders: <code>https://papers.example-school.org/{code}/{file}.pdf</code>.</li>
          <li><b>Placeholders:</b> <code>{code}</code> · <code>{file}</code> · <code>{session}</code> · <code>{yy}</code> · <code>{year}</code> · <code>{type}</code> · <code>{paper}</code> · <code>{variant}</code> · <code>{pv}</code> · <code>{subject_slug}</code>.</li>
        </ul>
      </details>

      <div class="row wrap" style="gap:10px">
        <label class="f grow">Years<input class="in" id="dl-years" value="${esc(U.dl.years || '2022-2026')}"></label>
        <label class="f grow">Types<select class="in" id="dl-types">
          <option value="qp,ms" ${typesVal === 'qp,ms' ? 'selected' : ''}>Question papers + Mark schemes</option>
          <option value="qp,ms,er" ${typesVal === 'qp,ms,er' ? 'selected' : ''}>QP + MS + Examiner reports</option>
          <option value="qp,ms,in,er,gt" ${typesVal === 'qp,ms,in,er,gt' ? 'selected' : ''}>All (QP, MS, Inserts, ER, GT)</option>
        </select></label>
        <label class="f" style="width:110px">Delay (s)<input class="in" id="dl-delay" type="number" step="0.2" min="0.2" max="10" value="${esc(String(U.dl.delay || 1.5))}"></label>
      </div>

      <div class="row wrap" style="gap:12px">
        <span class="xs mu">Sessions:</span>
        <label class="row sm" style="gap:5px"><input type="checkbox" name="dl-sess" value="s" ${sessSet.has('s') ? 'checked' : ''}> May/June (s)</label>
        <label class="row sm" style="gap:5px"><input type="checkbox" name="dl-sess" value="w" ${sessSet.has('w') ? 'checked' : ''}> Oct/Nov (w)</label>
        <label class="row sm" style="gap:5px"><input type="checkbox" name="dl-sess" value="m" ${sessSet.has('m') ? 'checked' : ''}> Feb/March (m)</label>
      </div>

      <div class="row wrap" style="gap:8px">
        <button class="btn pri" data-act="dlscan" ${busy ? 'disabled' : ''}>${ic('dl', 'width="16" height="16"')} ${U.dl.scanning ? 'Scanning…' : 'Scan & Find Papers'}</button>
        <button class="btn" data-act="import">${ic('up', 'width="16" height="16"')} Import PDFs or ZIPs</button>
      </div>

      <div id="dl-live">${dlLiveSectionHtml()}</div>
    </div>

    <details id="dl-adv" class="card">
      <summary class="row sp"><span class="b sm">Google Drive &amp; CORS Relay settings</span><span class="tag ${gd.isConnected() ? 'grn' : ''}">${gd.isConnected() ? 'Drive connected ✓' : 'Configure / Advanced'} ▾</span></summary>
      <div class="col" style="gap:12px;margin-top:12px">
        ${gdCardHtml(isOnboarding)}
        <div class="col" style="gap:6px">
          <label class="f">Optional CORS Relay URL (lets the browser scrape sites that block cross-origin fetch)<input class="in" id="dl-proxy" placeholder="https://your-worker.workers.dev/?url={url}" value="${esc(S.settings.proxyUrl || '')}"></label>
          <p class="xs mu" style="line-height:1.45">${hasSiteProxy ? 'Site relay pre-configured; leave blank to use it or enter your own.' : 'Deploy <code>worker/cors-relay.js</code> to Cloudflare Workers (free) and paste its URL here if a source blocks direct browser scraping.'}</p>
        </div>
      </div>
    </details>

    <p class="xs mu" style="line-height:1.5">Personal revision only: Cambridge past papers are © Cambridge University Press &amp; Assessment. Files are saved privately to your own Google Drive (or local browser storage), never committed to GitHub.</p>
  </div>`;
}

function vDownloader() {
  return `${gdReconnectBanner()}${head('Auto Paper Downloader', 'Scrape sources & save straight to Google Drive', `<a class="btn" href="#papers">Back to papers</a>`)}${downloaderPageHtml(false)}`;
}

Object.assign(ACT, {
  gdconnect: async el => {
    const cid = $('#gd-cid') ? $('#gd-cid').value.trim() : gdClientId();
    const isRestore = el && el.dataset && el.dataset.mode === 'restore';
    try {
      await gd.connect(cid);
      if (isRestore) {
        const res = await gd.syncState('pull-only');
        if (res === 'empty') {
          toast('Google Drive linked, but no saved IGCSE-Study backup was found yet');
        } else {
          toast('Restored your data & PDFs from Google Drive ✓');
          if (S.onboarded) { U.pick = null; location.hash = '#home'; }
        }
      } else if (S.onboarded) {
        const res = await gd.syncState('auto');
        toast(res === 'pulled' ? 'Synced latest from Google Drive ✓' : 'Google Drive connected ✓');
      } else {
        toast('Google Drive connected ✓');
      }
      rerender();
    } catch (e) { toast(e.message || 'Could not connect Google Drive'); }
  },
  gdsync: async () => { try { await gd.listPdfs(); await gd.syncState('auto'); toast('Synced with Google Drive ✓'); rerender(); } catch (e) { toast(e.message || 'Sync failed'); } },
  gdpull: async () => { try { await gd.listPdfs(); await gd.syncState('pull'); toast('Pulled latest from Google Drive ✓'); rerender(); } catch (e) { toast(e.message || 'Pull failed'); } },
  dlscan: () => { dlScanSources(); },
  dlsavedrive: () => { dlSaveDiscovered('drive'); },
  dlsavelocal: () => { dlSaveDiscovered('local'); },
  dlstop: () => {
    U.dl.stop = true;
    if (U.dl._state) U.dl._state.stop = true;
    U.dl.status = 'Stopping safely after current file…';
    dlUpdateLiveUI();
  }
});
