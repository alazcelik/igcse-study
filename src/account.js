/* =====================================================================
   Account: Sign in with Google, cross-device sync, papers from Google Drive

   - Signing in is the login. Progress is saved to IGCSE-Study/igcse-study-sync.json
     in the user's own Google Drive and merged (never blindly overwritten) on every device.
   - Past papers stay in the user's Drive. Zips chosen with the Google Picker (or imported
     from the device while signed in) are indexed, and each paper is read straight out of
     its zip with a ranged download when opened, then kept on the device for offline use.
   - Scope is drive.file: the app only sees files it created or that the user picked.
   ===================================================================== */
const ACC_KEY = 'igcse-account', GCFG_KEY = 'igcse-gcfg', SYNC_NAME = 'igcse-study-sync.json';
const DRIVE = 'https://www.googleapis.com/drive/v3/', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SCOPE_RO = 'https://www.googleapis.com/auth/drive.readonly'; // only once a papers folder is chosen
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
let ACC = lsGet(ACC_KEY, null);
let GCFG = lsGet(GCFG_KEY, {});
function accSave() { try { ACC ? localStorage.setItem(ACC_KEY, JSON.stringify(ACC)) : localStorage.removeItem(ACC_KEY); } catch (e) {} }
const cfgVal = k => String(GCFG[k] || (SITE_CFG && SITE_CFG[k]) || '').trim();
const signedIn = () => !!(ACC && ACC.email);
const canSignIn = () => !!cfgVal('googleClientId');
const canPick = () => canSignIn() && !!cfgVal('googleApiKey') && !!cfgVal('googleProjectNumber');
S.dfiles = S.dfiles || {};
Object.keys(S.dfiles).forEach(k => { S.pdfs[k] = 1; });

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = res;
    s.onerror = () => rej(new Error('Couldn\'t reach Google. Check your internet connection.'));
    document.head.appendChild(s);
  });
}
function authErr(msg) { const e = new Error(msg || 'Your Google sign-in has expired. Tap Sync to reconnect.'); e.auth = true; return e; }

/* ---------------- Google Drive client ---------------- */
const gd = {
  _gis: null, _picker: null,
  isConnected() { return !!(ACC && ACC.token && Date.now() < (ACC.exp || 0) - 60000); },
  loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return this._gis || (this._gis = loadScript('https://accounts.google.com/gsi/client').catch(e => { this._gis = null; throw e; }));
  },
  async signIn(wantRO) {
    const cid = cfgVal('googleClientId');
    if (!cid) throw new Error('Google sign-in isn\'t set up for this site yet. See Settings → Account.');
    await this.loadGis();
    const known = signedIn() ? ACC.email : '';
    const ro = !!(wantRO || S.paperFolder), scope = ro ? SCOPE + ' ' + SCOPE_RO : SCOPE;
    const r = await new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: cid, scope, callback: res, include_granted_scopes: true,
        error_callback: e => rej(new Error(
          e && e.type === 'popup_closed' ? 'Sign-in was cancelled.' :
          e && e.type === 'popup_failed_to_open' ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.' :
          'Sign-in didn\'t work. Try again.'))
      });
      const o = { prompt: known ? '' : 'select_account' };
      if (known) o.login_hint = known;
      tc.requestAccessToken(o);
    });
    if (r.error) throw new Error(r.error === 'access_denied' ? 'You need to allow access to Google Drive to sign in.' : (r.error_description || r.error));
    if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) throw new Error('Tick the Google Drive box on the Google screen so the app can save your progress.');
    const gotRO = ro && google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE_RO);
    if (wantRO && !gotRO) throw new Error('To use a folder, tick “See and download all your Google Drive files” on the Google screen.');
    const prev = ACC || {};
    ACC = { token: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 };
    const u = (await (await this.api('about?fields=user(displayName,emailAddress,photoLink)')).json()).user || {};
    if (prev.email && prev.email === u.emailAddress) ACC = Object.assign({}, prev, ACC);
    Object.assign(ACC, { email: u.emailAddress || 'Google account', name: u.displayName || '', photo: u.photoLink || '', ro: gotRO });
    accSave();
  },
  signOut() {
    try { if (ACC && ACC.token && window.google && google.accounts) google.accounts.oauth2.revoke(ACC.token, () => {}); } catch (e) {}
    ACC = null; accSave(); SYNC.state = ''; SYNC.msg = '';
  },
  async fetch(url, opts = {}) {
    if (!this.isConnected()) throw authErr();
    const headers = Object.assign({ Authorization: 'Bearer ' + ACC.token }, opts.headers || {});
    let res;
    try { res = await fetch(url, Object.assign({}, opts, { headers })); }
    catch (e) { throw new Error('No internet connection.'); }
    if (res.status === 401) { ACC.token = ''; accSave(); throw authErr(); }
    if (!res.ok && res.status !== 206) {
      let msg = ''; try { msg = (await res.json()).error.message; } catch (e) {}
      throw new Error(res.status === 404 ? 'That file is no longer in your Google Drive.' : `Google Drive error ${res.status}${msg ? ': ' + msg : ''}`);
    }
    return res;
  },
  api(path, opts) { return this.fetch(DRIVE + path, opts); },
  async folder(name, parent) {
    const q = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${name}' and trashed=false and '${parent || 'root'}' in parents`);
    const d = await (await this.api(`files?q=${q}&fields=files(id)&spaces=drive`)).json();
    if (d.files && d.files.length) return d.files[0].id;
    const body = { name, mimeType: 'application/vnd.google-apps.folder' };
    if (parent) body.parents = [parent];
    return (await (await this.api('files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).id;
  },
  async appFolder() { if (!ACC.folderId) { ACC.folderId = await this.folder('IGCSE-Study'); accSave(); } return ACC.folderId; },
  async pdfFolder() { if (!ACC.pdfsId) { ACC.pdfsId = await this.folder('pdfs', await this.appFolder()); accSave(); } return ACC.pdfsId; },
  async upload(blob, name, mime, parent, id) {
    if (id) return (await (await this.fetch(`${UPLOAD}files/${id}?uploadType=media&fields=id,version`, { method: 'PATCH', headers: { 'Content-Type': mime }, body: blob })).json());
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify({ name, parents: [parent] })], { type: 'application/json' }));
    form.append('file', new Blob([blob], { type: mime }), name);
    return (await (await this.fetch(`${UPLOAD}files?uploadType=multipart&fields=id,version`, { method: 'POST', body: form })).json());
  },
  async uploadPdf(stem, blob) {
    const r = await this.upload(blob, stem + '.pdf', 'application/pdf', await this.pdfFolder(), S.dfiles[stem] && S.dfiles[stem].length === 1 ? S.dfiles[stem][0] : null);
    S.dfiles[stem] = [r.id]; S.pdfs[stem] = 1;
    return r.id;
  },
  async media(id) { return (await this.fetch(`${DRIVE}files/${id}?alt=media`)).blob(); },
  // Ranged download; falls back to slicing the whole file if the server ignores Range.
  async range(id, start, end) {
    const res = await this.fetch(`${DRIVE}files/${id}?alt=media`, { headers: { Range: `bytes=${start}-${end}` } });
    const buf = await res.arrayBuffer();
    return res.status === 206 ? buf : buf.slice(start, end + 1);
  },
  async size(id) { return +(await (await this.api(`files/${id}?fields=size`)).json()).size; },
  // compatibility with the web-scraper page
  async listPdfs() { return {}; },
  syncState() { return syncNow(); }
};
U.gd = U.gd || {}; U.gd.files = U.gd.files || {};

/* ---------------- merging progress from two devices ---------------- */
function mergeState(L, R) {
  if (!R || typeof R !== 'object') return L;
  const lNew = (L.updatedAt || 0) >= (R.updatedAt || 0), A = lNew ? L : R, B = lNew ? R : L; // A = newer
  const o = Object.assign(defaults(), B, A);
  o.settings = Object.assign(defaults().settings, B.settings || {}, A.settings || {});
  const later = (x, y) => (x.at || 0) !== (y.at || 0) ? ((x.at || 0) > (y.at || 0) ? x : y) : ((x.due || 0) >= (y.due || 0) ? x : y);
  o.cards = Object.assign({}, B.cards);
  Object.entries(A.cards || {}).forEach(([k, v]) => { o.cards[k] = o.cards[k] ? later(v, o.cards[k]) : v; });
  o.pq = Object.assign({}, B.pq);
  Object.entries(A.pq || {}).forEach(([k, v]) => { const w = o.pq[k]; o.pq[k] = w && (w.d || '') > (v.d || '') ? w : v; });
  const cu = {}; (B.custom || []).concat(A.custom || []).forEach(x => { cu[x.id] = x; }); o.custom = Object.values(cu);
  o.papers = {};
  new Set(Object.keys(B.papers || {}).concat(Object.keys(A.papers || {}))).forEach(k => {
    const a = (A.papers || {})[k] || {}, b = (B.papers || {})[k] || {}, seen = new Set(), at = [];
    (b.attempts || []).concat(a.attempts || []).forEach(x => { const id = JSON.stringify(x); if (!seen.has(id)) { seen.add(id); at.push(x); } });
    o.papers[k] = Object.assign({}, b, a, { attempts: at.sort((x, y) => String(x.date).localeCompare(String(y.date))), work: a.work !== undefined ? a.work : b.work });
  });
  o.log = JSON.parse(JSON.stringify(B.log || {}));
  Object.entries(A.log || {}).forEach(([d, v]) => { o.log[d] = o.log[d] || {}; Object.entries(v).forEach(([k, n]) => { o.log[d][k] = Math.max(o.log[d][k] || 0, n); }); });
  o.topics = Object.assign({}, B.topics);
  Object.entries(A.topics || {}).forEach(([k, v]) => { const w = o.topics[k] || { r: 0, w: 0 }; o.topics[k] = { r: Math.max(w.r, v.r || 0), w: Math.max(w.w, v.w || 0) }; });
  o.dfiles = Object.assign({}, B.dfiles, A.dfiles);
  o.indexed = Object.assign({}, B.indexed, A.indexed);
  o.notes = Object.assign({}, B.notes, A.notes);
  o.exams = Object.assign({}, B.exams, A.exams);
  if ((B.newToday || {}).d === (A.newToday || {}).d) o.newToday = { d: A.newToday.d, n: Math.max(A.newToday.n || 0, B.newToday.n || 0) };
  o.onboarded = !!(A.onboarded || B.onboarded);
  if (!A.onboarded && B.onboarded) { o.subjects = B.subjects; o.name = B.name || A.name; }
  o.pdfs = Object.assign({}, L.pdfs || {}); // which PDFs are on this device stays per device
  Object.keys(o.dfiles).forEach(k => { o.pdfs[k] = 1; });
  o.active = null;
  o.updatedAt = Math.max(L.updatedAt || 0, R.updatedAt || 0);
  return o;
}
const syncPayload = () => { const o = Object.assign({}, S); delete o.pdfs; delete o.active; o.settings = Object.assign({}, S.settings); delete o.settings.gdClientId; delete o.settings.proxyUrl; return o; };

/* ---------------- sync ---------------- */
const SYNC = { busy: null, again: false, t: null, state: '', msg: '' };
function persist() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save. Device storage is full.'); } }
function queueSync() {
  if (!signedIn()) return;
  clearTimeout(SYNC.t);
  if (!gd.isConnected()) { if (SYNC.state !== 'expired') { SYNC.state = 'expired'; paintSync(); } return; }
  SYNC.t = setTimeout(() => syncNow(), 4000);
}
async function syncNow(opts = {}) {
  if (!signedIn()) return 'off';
  clearTimeout(SYNC.t);
  if (!gd.isConnected()) { SYNC.state = 'expired'; paintSync(); return 'expired'; }
  if (SYNC.busy) { SYNC.again = true; return SYNC.busy; }
  SYNC.busy = (async () => {
    SYNC.state = 'syncing'; paintSync();
    let result = 'ok';
    try {
      const folder = await gd.appFolder();
      if (!ACC.syncId) {
        const q = encodeURIComponent(`'${folder}' in parents and name='${SYNC_NAME}' and trashed=false`);
        const d = await (await gd.api(`files?q=${q}&fields=files(id)&orderBy=modifiedTime desc`)).json();
        if (d.files && d.files.length) ACC.syncId = d.files[0].id;
      }
      let remote = null;
      if (ACC.syncId) {
        const meta = await (await gd.api(`files/${ACC.syncId}?fields=version`)).json();
        if (opts.full || meta.version !== ACC.syncVer) remote = await (await gd.api(`files/${ACC.syncId}?alt=media`)).json();
      }
      if (remote) {
        const before = JSON.stringify(syncPayload());
        S = mergeState(S, remote);
        if (JSON.stringify(syncPayload()) !== before) { persist(); bust(); result = 'pulled'; rerender(); }
      }
      const payload = JSON.stringify(syncPayload());
      if (!ACC.syncId || !remote && S.updatedAt > (ACC.pushedAt || 0) || remote && payload !== JSON.stringify(Object.assign({}, remote, { pdfs: undefined, active: undefined }))) {
        const r = await gd.upload(new Blob([payload]), SYNC_NAME, 'application/json', folder, ACC.syncId);
        ACC.syncId = r.id; ACC.syncVer = r.version;
      } else if (remote) {
        ACC.syncVer = (await (await gd.api(`files/${ACC.syncId}?fields=version`)).json()).version;
      }
      ACC.pushedAt = S.updatedAt; ACC.lastSync = Date.now(); accSave();
      SYNC.state = 'ok'; SYNC.msg = '';
    } catch (e) {
      SYNC.state = e.auth ? 'expired' : 'error'; SYNC.msg = e.message; result = SYNC.state;
    }
    SYNC.busy = null; paintSync();
    if (SYNC.again) { SYNC.again = false; syncNow(); }
    return result;
  })();
  return SYNC.busy;
}
function ago(t) {
  if (!t) return 'never';
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleDateString();
}
function syncLine() {
  if (!signedIn()) return '';
  return SYNC.state === 'syncing' ? 'Syncing…' : SYNC.state === 'expired' ? 'Sign-in expired: tap Sync to reconnect' :
    SYNC.state === 'error' ? 'Sync problem: ' + (SYNC.msg || 'try again') : 'Synced ' + ago(ACC.lastSync);
}
function paintSync() {
  document.querySelectorAll('[data-syncline]').forEach(el => { el.textContent = syncLine(); });
  const bar = document.getElementById('syncbar');
  if (bar) bar.outerHTML = gdReconnectBanner();
}

/* ---------------- reading papers from Drive ---------------- */
const STEM_RE = /(\d{4})[_\-. ]+([msw])(\d{2})[_\-. ]+(qp|ms|er|in|gt|ci)(?:[_\-. ]*(\d{1,2}))?/;
function stemOf(name) {
  const m = String(name).toLowerCase().match(STEM_RE);
  if (!m) return null;
  return m[4] === 'er' || m[4] === 'gt' ? `${m[1]}_${m[2]}${m[3]}_${m[4]}` : `${m[1]}_${m[2]}${m[3]}_${m[4]}_${m[5] || ''}`;
}
function zipDir(buf, base) { // parse a zip's central directory held in buf (base = file offset of buf[0])
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  return { total: v.getUint16(e + 10, true), size: v.getUint32(e + 12, true), off: v.getUint32(e + 16, true) };
}
function zipEntries(buf, cdOff, base, total) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder(), out = [];
  let p = cdOff - base;
  for (let i = 0; i < total && p + 46 <= buf.byteLength; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const m = v.getUint16(p + 10, true), n = v.getUint32(p + 20, true), fl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), o = v.getUint32(p + 42, true);
    out.push({ name: dec.decode(u8.subarray(p + 46, p + 46 + fl)).split('/').pop(), m, n, o, fl });
    p += 46 + fl + xl + cl;
  }
  return out;
}
async function indexDriveZip(id, size) {
  size = size || await gd.size(id);
  const tail = Math.max(0, size - 65557), tb = await gd.range(id, tail, size - 1), d = zipDir(tb, tail);
  if (!d) throw new Error('not a zip file');
  const cd = d.off >= tail ? tb : await gd.range(id, d.off, d.off + d.size - 1);
  let n = 0;
  zipEntries(cd, d.off, d.off >= tail ? tail : d.off, d.total).forEach(x => {
    const st = x.name.toLowerCase().endsWith('.pdf') && stemOf(x.name);
    if (!st && U.scan && /\.pdf$/i.test(x.name)) U.scan.bad.push(x.name);
    const cur = S.dfiles[st];
    if (st && (x.m === 0 || x.m === 8) && !(cur && cur.length === 1)) { S.dfiles[st] = [id, x.o, x.n, x.m, x.fl]; S.pdfs[st] = 1; n++; } // a separate PDF wins over a copy in a zip
  });
  return n;
}
async function inflateRaw(u8) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Update your browser to open compressed zips.');
  return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
async function driveBlob(stem) {
  const d = S.dfiles[stem];
  if (!d) return null;
  if (d.length === 1) return gd.media(d[0]);
  const [id, o, n, m, fl] = d;
  let buf = await gd.range(id, o, o + 30 + fl + 512 + n);
  const v = new DataView(buf), start = 30 + v.getUint16(26, true) + v.getUint16(28, true);
  if (v.getUint32(0, true) !== 0x04034b50) throw new Error('The zip in your Drive has changed. Add it again.');
  if (start + n > buf.byteLength) buf = await gd.range(id, o, o + start + n - 1);
  const raw = new Uint8Array(buf, start, n);
  return new Blob([m === 8 ? await inflateRaw(raw) : raw], { type: 'application/pdf' });
}
async function getPdfBlob(file) {
  if (U.pdfMem.has(file)) return U.pdfMem.get(file);
  try { const b = await idb.get(file); if (b) return b; } catch (e) {}
  if (!S.dfiles[file]) return null;
  let b;
  try { b = await driveBlob(file); } // throws authErr when the sign-in has expired
  catch (e) { if (!e.auth && S.paperFolder && !ACC.ro) throw authErr('Tap “Allow access” at the top of the page to open papers from your Drive folder.'); throw e; }
  if (b) { U.pdfMem.set(file, b); idb.put(file, b).catch(() => {}); }
  return b;
}
async function savePdfTarget(target, blob) {
  await idb.put(target, blob);
  S.pdfs[target] = 1; U.pdfMem.delete(target);
  if (gd.isConnected()) await gd.uploadPdf(target, blob).catch(() => {});
}
// Zip imported from the device while signed in: upload the zip once, index it for other devices.
async function uploadZipToDrive(file, entries) {
  if (!gd.isConnected()) return 0;
  const r = await gd.upload(file, file.name, 'application/zip', await gd.pdfFolder());
  let n = 0;
  entries.forEach(x => { const st = stemOf(x.name); if (st && x.o !== undefined) { S.dfiles[st] = [r.id, x.o, x.n, x.m, x.fl]; n++; } });
  return n;
}

/* ---------------- papers folder in Google Drive ---------------- */
async function listChildren(id, foldersOnly) {
  const out = []; let pt = '';
  do {
    const q = encodeURIComponent(`'${id}' in parents and trashed=false` + (foldersOnly ? ` and mimeType='${FOLDER_MIME}'` : ''));
    const d = await (await gd.api(`files?q=${q}&fields=nextPageToken,files(id,name,mimeType,size,modifiedTime)&orderBy=folder,name&pageSize=1000${pt ? '&pageToken=' + encodeURIComponent(pt) : ''}`)).json();
    out.push(...(d.files || [])); pt = d.nextPageToken || '';
  } while (pt);
  return out;
}
const FB = { path: [], items: null, err: '' };
function folderModalHtml() {
  const cur = FB.path[FB.path.length - 1];
  const crumbs = [{ id: 'root', name: 'My Drive' }].concat(FB.path).map((f, i) => i === FB.path.length ? `<b>${esc(f.name)}</b>` : `<button class="btn sm ghost" data-act="fbup" data-i="${i}">${esc(f.name)}</button>`).join(' › ');
  const list = FB.err ? `<p class="sm" style="color:var(--red)">${esc(FB.err)}</p>` : !FB.items ? '<p class="mu sm">Loading…</p>' :
    FB.items.length ? `<div class="list">${FB.items.map(f => f.mimeType === FOLDER_MIME
      ? `<button class="li" style="width:100%;text-align:left;background:none;border:0;cursor:pointer" data-act="fbopen" data-id="${f.id}" data-n="${esc(f.name)}">📁 <span class="grow">${esc(f.name)}</span> ›</button>`
      : `<button class="li" style="width:100%;text-align:left;background:none;border:0;cursor:pointer" data-act="fbzip" data-id="${f.id}" data-n="${esc(f.name)}">🗜️ <span class="grow">${esc(f.name)}</span><span class="tag ac">Use this zip</span></button>`).join('')}</div>` : '<p class="mu sm">No folders or zip files in here.</p>';
  return `<div class="row sp" style="margin-bottom:10px"><h2>Choose your papers folder or zip</h2><button class="ib" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <p class="xs mu" style="margin-bottom:8px">${crumbs}</p>
    ${cur ? `<button class="btn pri blk" data-act="fbuse" style="margin-bottom:12px">Use “${esc(cur.name)}”</button>` : '<p class="sm mu" style="margin-bottom:10px">Open the folder that holds your papers (subfolders are included), or tap a single zip file to use just that zip.</p>'}
    <div style="max-height:55vh;overflow:auto">${list}</div>`;
}
async function fbLoad() {
  FB.items = null; FB.err = ''; modal(folderModalHtml());
  try { const cur = FB.path[FB.path.length - 1]; FB.items = (await listChildren(cur ? cur.id : 'root')).filter(f => f.mimeType === FOLDER_MIME || /\.zip$/i.test(f.name) || /zip/.test(f.mimeType || '')); }
  catch (e) { FB.err = e.message; }
  modal(folderModalHtml());
}
// run fn over items, `n` at a time
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
async function scanFolder(quiet) {
  const F = S.paperFolder; if (!F) return;
  S.indexed = S.indexed || {};
  let added = 0;
  U.scan = { files: 0, zipsDone: 0, zips: 0, bad: [] }; paintScan();
  // 1. list every folder (several at a time)
  const files = [];
  let level = F.zip ? [] : [F.id];
  if (F.zip) files.push(await (await gd.api(`files/${F.id}?fields=id,name,mimeType,size,modifiedTime`)).json());
  for (let depth = 0; level.length && depth <= 5; depth++) {
    const next = [];
    await pool(level, 6, async id => {
      for (const f of await listChildren(id)) {
        if (f.mimeType === FOLDER_MIME) next.push(f.id); else files.push(f);
      }
      U.scan.files = files.length; paintScan();
    });
    level = next;
  }
  // 2. loose PDFs: no download needed
  files.filter(f => /\.pdf$/i.test(f.name)).forEach(f => {
    const st = stemOf(f.name); if (!st) { U.scan.bad.push(f.name); return; }
    const cur = S.dfiles[st];
    if (!cur) added++;
    if (!cur || cur.length > 1) { S.dfiles[st] = [f.id]; S.pdfs[st] = 1; }
  });
  // 3. zips not read before (each needs one small download of the zip's table of contents)
  const zips = files.filter(f => /\.zip$/i.test(f.name) && S.indexed[f.id] !== f.id + '@' + (f.modifiedTime || ''));
  U.scan.zips = zips.length; paintScan();
  await pool(zips, 6, async f => {
    try {
      const before = Object.keys(S.dfiles).length;
      await indexDriveZip(f.id, +f.size || 0);
      added += Object.keys(S.dfiles).length - before;
      S.indexed[f.id] = f.id + '@' + (f.modifiedTime || '');
    } catch (e) { if (e.auth) throw e; }
    U.scan.zipsDone++; paintScan();
  });
  const others = files.filter(f => !/\.(pdf|zip)$/i.test(f.name)).map(f => f.name);
  S.paperFolder.scanned = Date.now();
  S.paperFolder.report = { files: files.length, bad: U.scan.bad.length + others.length, examples: U.scan.bad.concat(others).slice(0, 6) };
  U.scan = null; paintScan();
  save(); rerender();
  if (!quiet || added) toast(added ? `Found ${added} new papers in “${F.name}”` : `No new papers in “${F.name}”`);
  return added;
}
function paintScan() {
  const t = !U.scan ? '' : U.scan.zips ? `Reading zips… ${U.scan.zipsDone} of ${U.scan.zips}` : `Looking through your folder… ${U.scan.files} files found`;
  document.querySelectorAll('[data-scanline]').forEach(el => { el.textContent = t; });
}

/* ---------------- Google Picker ---------------- */
async function loadPicker() {
  if (window.google && google.picker) return;
  if (!window.gapi) await loadScript('https://apis.google.com/js/api.js');
  await new Promise(res => gapi.load('picker', res));
}
async function pickFromDrive() {
  await loadPicker();
  const docs = await new Promise(res => {
    const P = google.picker;
    const view = new P.DocsView(P.ViewId.DOCS).setIncludeFolders(true).setMode(P.DocsViewMode.LIST)
      .setMimeTypes('application/zip,application/x-zip-compressed,application/x-zip,application/octet-stream,application/pdf');
    new P.PickerBuilder().addView(view).enableFeature(P.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(ACC.token).setDeveloperKey(cfgVal('googleApiKey')).setAppId(cfgVal('googleProjectNumber'))
      .setTitle('Choose your past paper zips or PDFs').setOrigin(location.origin)
      .setCallback(d => { const a = d[P.Response.ACTION]; if (a === P.Action.PICKED) res(d[P.Response.DOCUMENTS] || []); else if (a === P.Action.CANCEL) res([]); })
      .build().setVisible(true);
  });
  if (!docs.length) return;
  let n = 0, bad = [];
  for (let i = 0; i < docs.length; i++) {
    const f = docs[i], name = f[google.picker.Document.NAME] || '', id = f[google.picker.Document.ID];
    toast(`Adding ${name} (${i + 1} of ${docs.length})…`);
    try {
      if (/\.pdf$/i.test(name)) { const st = stemOf(name); if (st) { S.dfiles[st] = [id]; S.pdfs[st] = 1; n++; } else bad.push(name); }
      else { const k = await indexDriveZip(id, +f.sizeBytes || 0); if (k) n += k; else bad.push(name); }
    } catch (e) { if (e.auth) throw e; bad.push(name); }
  }
  save(); rerender();
  toast(n ? `Added ${n} papers from Google Drive` + (bad.length ? ` · ${bad.length} file${bad.length > 1 ? 's' : ''} not recognised` : '') : 'No Cambridge-named papers found in those files');
}

/* ---------------- offline copies ---------------- */
async function saveOffline() {
  const want = Object.keys(S.dfiles).filter(k => my().includes(k.slice(0, 4)));
  let have = 0, got = 0;
  const todo = [];
  for (const k of want) { if (await idb.get(k).catch(() => null)) have++; else todo.push(k); }
  if (!todo.length) { toast(`All ${have} papers for your subjects are already on this device`); return; }
  U.offline = { done: 0, total: todo.length }; paintOffline();
  for (const k of todo) {
    if (!U.offline) break;
    try { const b = await driveBlob(k); if (b) { await idb.put(k, b); got++; } } catch (e) { if (e.auth) { toast(e.message); break; } }
    U.offline.done++; paintOffline();
  }
  U.offline = null; paintOffline();
  toast(`Saved ${got} papers on this device for offline use`);
}
function paintOffline() { const el = document.getElementById('offline-prog'); if (el) el.textContent = U.offline ? `Saving… ${U.offline.done} of ${U.offline.total}` : ''; }

/* ---------------- UI ---------------- */
function gdReconnectBanner() {
  if (signedIn() && S.paperFolder && !ACC.ro && SYNC.state !== 'expired') return `<div id="syncbar" class="alert blu row sp wrap" style="margin-bottom:14px"><span class="sm">Your past papers are in the Drive folder <b>${esc(S.paperFolder.name)}</b>. Allow access once on this device to open them.</span><button class="btn sm pri" data-act="accrescan">Allow access</button></div>`;
  if (!signedIn() || SYNC.state !== 'expired') return '<span id="syncbar" class="hide"></span>';
  return `<div id="syncbar" class="alert blu row sp wrap" style="margin-bottom:14px"><span class="sm">Signed in as <b>${esc(ACC.name || ACC.email)}</b>. Tap Sync to get your latest progress from your other devices.</span><button class="btn sm pri" data-act="accsync">${ic('cloud', 'width="16" height="16"')} Sync</button></div>`;
}
function googleBtn(label, extra = '') {
  return `<button class="btn blk gbtn" data-act="accsignin" ${extra}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6C12.3 13.4 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.8c-.5-1.4-.8-3-.8-4.8s.3-3.3.8-4.8l-7.8-6C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4-13.6-9.7l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg> ${label}</button>`;
}
function folderReportHtml() {
  const cs = my().length ? my() : Object.keys(U.pick || {});
  const k = Object.keys(S.pdfs).filter(x => cs.includes(x.slice(0, 4)));
  const qp = k.filter(x => x.includes('_qp_')).length, ms = k.filter(x => x.includes('_ms_')).length;
  const r = S.paperFolder.report;
  return `<p class="sm">For your subjects: <b>${qp}</b> question papers · <b>${ms}</b> mark schemes</p>
    ${qp && ms < qp / 2 ? '<p class="xs" style="color:var(--amb);line-height:1.5">Most mark schemes are missing. They should be named like <code>0580_s24_ms_42.pdf</code> and be in the same folder (or a subfolder of it).</p>' : ''}
    ${r && r.bad ? `<p class="xs mu" style="line-height:1.5">${r.bad} file${r.bad > 1 ? 's' : ''} in the folder weren't recognised as Cambridge papers, e.g. ${r.examples.map(n => `<code>${esc(n)}</code>`).join(', ')}</p>` : ''}`;
}
function paperCount() { const cs = U.pick && !S.onboarded ? Object.keys(U.pick) : my(); return Object.keys(S.pdfs).filter(k => cs.includes(k.slice(0, 4))).length; }
function addPapersHtml() {
  const tool = '<a href="https://github.com/alazcelik/igcse-study/tree/main/paperfetch" target="_blank" rel="noopener">paperfetch</a>';
  if (signedIn()) {
    const F = S.paperFolder;
    return `${F ? `<div class="row sp wrap" style="gap:8px"><p class="sm">${F.zip ? "🗜️" : "📁"} <b>${esc(F.name)}</b> <span class="xs mu">· checked ${ago(F.scanned)}</span></p><div class="row" style="gap:6px"><button class="btn sm" data-act="accrescan">Check for new papers</button><button class="btn sm ghost" data-act="accfolder">Change</button></div></div>`
      : `<button class="btn pri blk" data-act="accfolder">${ic('cloud', 'width="18" height="18"')} Choose your papers folder in Google Drive</button>`}
    <p class="xs mu" data-scanline></p>${F ? folderReportHtml() : ''}
    <p class="xs mu" style="line-height:1.5">${F ? 'Papers you add to this folder later appear automatically.' : `Pick the folder where you keep the zips or PDFs from ${tool}. Every paper inside it, including in subfolders, is added. Google will ask to let the app <b>see</b> your Drive files; it only reads that folder and never changes anything.`}</p>
    <details class="xs mu"><summary style="cursor:pointer">Other ways to add papers ▾</summary><div class="row wrap" style="gap:8px;margin-top:8px">${canPick() ? '<button class="btn sm" data-act="accpick">Pick individual files</button>' : ''}<button class="btn sm" data-act="import">Import from this device</button></div></details>`;
  }
  if (signedIn() && canPick()) return `<button class="btn pri blk" data-act="accpick">${ic('cloud', 'width="18" height="18"')} Choose zips from Google Drive</button>
    <p class="xs mu" style="line-height:1.5">Pick the zips that ${tool} made (you can select several at once). Papers stay in your Drive and open on every device you sign in on.</p>`;
  if (signedIn()) return `<button class="btn pri blk" data-act="import">${ic('up', 'width="18" height="18"')} Import zips or PDFs</button>
    <p class="xs mu" style="line-height:1.5">In the file picker, choose <b>Google Drive</b> and pick the zips that ${tool} made. They're copied into your app folder in Drive so your other devices get them too.</p>`;
  return `<button class="btn pri blk" data-act="import">${ic('up', 'width="18" height="18"')} Import zips or PDFs</button>
    <p class="xs mu" style="line-height:1.5">In the file picker you can choose Google Drive or Files. Papers are kept on this device. Sign in with Google to have them on all your devices.</p>`;
}
function gcfgHtml() {
  return `<details class="xs mu"${canSignIn() ? '' : ' open'}><summary style="cursor:pointer" class="sm b">${canSignIn() ? 'Advanced: Google keys for this device' : 'Set up Google sign-in (one time)'} ▾</summary>
    <div class="col" style="gap:8px;margin-top:10px">
      <p class="xs mu" style="line-height:1.55">Follow “Set up Google sign-in” in the README on GitHub. It takes about 10 minutes and is free. Then paste the three values here, or send them to whoever looks after the site so every device gets them.</p>
      <label class="f">OAuth Client ID<input class="in" id="g-cid" placeholder="1234-abc.apps.googleusercontent.com" value="${esc(GCFG.googleClientId || '')}"></label>
      <label class="f">API key<input class="in" id="g-key" placeholder="AIza…" value="${esc(GCFG.googleApiKey || '')}"></label>
      <label class="f">Project number<input class="in" id="g-num" inputmode="numeric" placeholder="123456789012" value="${esc(GCFG.googleProjectNumber || '')}"></label>
      <button class="btn sm" data-act="accsavecfg">Save keys</button>
    </div></details>`;
}
function gdCardHtml() {
  const on = signedIn();
  const who = on ? `<div class="row" style="gap:12px">${ACC.photo ? `<img src="${esc(ACC.photo)}" alt="" width="40" height="40" style="border-radius:50%" referrerpolicy="no-referrer">` : `<div class="avatar">${esc((ACC.name || ACC.email || '?')[0].toUpperCase())}</div>`}<div class="grow"><p class="b">${esc(ACC.name || 'Signed in')}</p><p class="xs mu">${esc(ACC.email)}</p></div></div>` : '';
  return `<div class="card col" style="gap:12px">
    <div class="row sp wrap"><h2 style="margin:0">Account &amp; sync</h2>${on ? `<span class="tag ${SYNC.state === 'ok' ? 'grn' : SYNC.state === 'error' ? 'red' : ''}">${SYNC.state === 'expired' ? 'Reconnect' : SYNC.state === 'error' ? 'Problem' : 'Signed in'}</span>` : ''}</div>
    ${on ? `${who}<p class="xs mu" data-syncline>${esc(syncLine())}</p>
      <div class="row wrap" style="gap:8px"><button class="btn pri" data-act="accsync">${ic('cloud', 'width="16" height="16"')} Sync now</button><button class="btn" data-act="accsignout">Sign out</button></div>
      <h3 style="margin-top:6px">Past papers</h3><p class="sm mu">${paperCount()} papers for your subjects are linked.</p>${addPapersHtml()}
      <div class="row wrap" style="gap:8px;align-items:center"><button class="btn sm" data-act="accoffline">Save my papers on this device for offline</button><span class="xs mu" id="offline-prog"></span></div>`
    : canSignIn() ? `<p class="sm mu" style="line-height:1.55">Sign in to keep your progress, flashcards and past papers in sync on your phone, tablet and iPad. Everything is saved in your own Google Drive, in a folder called <b>IGCSE-Study</b>.</p>${googleBtn('Sign in with Google')}`
    : `<p class="sm mu" style="line-height:1.55">Google sign-in isn't set up for this site yet. Until it is, your progress is saved on this device only. Use Export backup to move it.</p>`}
    ${gcfgHtml()}
  </div>`;
}
function obPapersStep() {
  return `<div class="col" style="gap:16px;max-width:620px"><p class="b" style="color:var(--ac)">Step 3 of 3</p><h1>Add your past papers</h1>
    <p class="mu" style="line-height:1.6">Make the zips once on a computer with paperfetch, put them in Google Drive, then add them here.</p>
    <div class="card col" style="gap:10px">${paperCount() ? `<p class="b">${paperCount()} papers added ✓</p>` : ''}${addPapersHtml()}</div>
    ${!signedIn() && canSignIn() ? `<div class="card col" style="gap:10px"><p class="sm">Want your papers and progress on all your devices?</p>${googleBtn('Sign in with Google')}</div>` : ''}
    <div class="row"><button class="btn" data-act="ob" data-to="2">Back</button><button class="btn pri grow" data-act="obdone">${paperCount() ? 'Start studying' : 'Skip for now'}</button></div></div>`;
}
function obWelcome() {
  return `<div class="col" style="gap:18px;max-width:560px"><p class="b" style="color:var(--ac)">Welcome</p><h1>Your IGCSE study app</h1>
    <p class="mu" style="line-height:1.6">Past papers, flashcards that adapt to you, notes for every topic and a plan that counts down to May/June 2027.</p>
    ${canSignIn() ? `<div class="card col" style="gap:10px">${googleBtn('Sign in with Google', 'data-ob="1"')}<p class="xs mu" style="line-height:1.5">Keeps your progress and papers in sync on all your devices. Used it before? Signing in brings everything back. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms</a></p></div>` : ''}
    <label class="f">What should we call you? (optional)<input class="in" id="ob-name" value="${esc(S.name)}" autocomplete="given-name"></label>
    <button class="btn ${canSignIn() ? '' : 'pri'}" data-act="ob" data-to="1">${canSignIn() ? 'Continue without signing in' : 'Choose my subjects'}</button></div>`;
}

Object.assign(ACT, {
  accsignin: async el => {
    const fromOb = el && el.dataset.ob;
    try {
      await gd.signIn();
      toast(`Signed in as ${ACC.name || ACC.email}`);
      const r = await syncNow({ full: true });
      if (r === 'error') toast(SYNC.msg);
      if (!S.onboarded && fromOb) {
        if (!S.name && ACC.name) S.name = ACC.name.split(' ')[0];
        U.obStep = 1; persist();
      } else if (S.onboarded && !location.hash.includes('settings')) {
        U.pick = null; location.hash = '#home';
        if (r === 'pulled') toast(`Welcome back${S.name ? ', ' + S.name : ''}. Your progress is restored.`);
      }
      rerender();
    } catch (e) { toast(e.message); rerender(); }
  },
  accsync: async () => {
    try {
      if (!gd.isConnected()) await gd.signIn();
      const r = await syncNow({ full: true });
      toast(r === 'error' ? SYNC.msg : r === 'pulled' ? 'Synced: got your latest progress' : 'Synced ✓');
      rerender();
    } catch (e) { toast(e.message); }
  },
  accsignout: () => {
    if (!confirm('Sign out of Google on this device? Your progress stays on this device, and it\'s also saved in your Google Drive.')) return;
    gd.signOut(); rerender(); toast('Signed out');
  },
  accfolder: async () => {
    try {
      if (!gd.isConnected() || !ACC.ro) { await gd.signIn(true); }
      FB.path = []; fbLoad();
    } catch (e) { toast(e.message); }
  },
  fbopen: el => { FB.path.push({ id: el.dataset.id, name: el.dataset.n }); fbLoad(); },
  fbup: el => { FB.path = FB.path.slice(0, +el.dataset.i); fbLoad(); },
  fbzip: async el => {
    S.paperFolder = { id: el.dataset.id, name: el.dataset.n, zip: true, scanned: 0 }; S.indexed = {};
    closeModal(); save(); rerender();
    try { await scanFolder(); } catch (e) { toast(e.message); }
  },
  fbuse: async () => {
    const cur = FB.path[FB.path.length - 1]; if (!cur) return;
    S.paperFolder = { id: cur.id, name: cur.name, scanned: 0 }; S.indexed = {};
    closeModal(); save(); rerender();
    try { await scanFolder(); } catch (e) { toast(e.message); }
  },
  accrescan: async () => {
    try { if (!gd.isConnected() || !ACC.ro) await gd.signIn(true); await scanFolder(); } catch (e) { toast(e.message); }
  },
  accpick: async () => {
    try {
      if (!canPick()) { $('#fileIn').click(); return; }
      if (!gd.isConnected()) { await gd.signIn(); toast('Connected. Tap the button again to choose your zips.'); rerender(); return; }
      await pickFromDrive();
    } catch (e) { toast(e.message); }
  },
  accoffline: async () => {
    if (U.offline) { U.offline = null; return; }
    try { if (!gd.isConnected()) { await gd.signIn(); } await saveOffline(); } catch (e) { toast(e.message); }
  },
  accsavecfg: () => {
    GCFG = { googleClientId: ($('#g-cid') || {}).value || '', googleApiKey: ($('#g-key') || {}).value || '', googleProjectNumber: ($('#g-num') || {}).value || '' };
    Object.keys(GCFG).forEach(k => { GCFG[k] = GCFG[k].trim(); if (!GCFG[k]) delete GCFG[k]; });
    try { localStorage.setItem(GCFG_KEY, JSON.stringify(GCFG)); } catch (e) {}
    toast(canSignIn() ? 'Saved. You can sign in now.' : 'Saved'); rerender();
  },
  // old button names from earlier versions
  gdconnect: el => ACT.accsignin(el),
  gdsync: () => ACT.accsync(),
  gdpull: () => ACT.accsync()
});

/* ---------------- start-up ---------------- */
if (signedIn()) {
  gd.loadGis().catch(() => {});
  if (gd.isConnected()) setTimeout(async () => {
    await syncNow({ full: true });
    if (S.paperFolder && ACC.ro && Date.now() - (S.paperFolder.scanned || 0) > 12 * 3600e3) scanFolder(true).catch(() => {});
  }, 300);
  else SYNC.state = 'expired';
}
document.addEventListener('visibilitychange', () => {
  if (!signedIn() || !gd.isConnected()) return;
  if (document.visibilityState === 'hidden') { if (S.updatedAt > (ACC.pushedAt || 0)) syncNow(); }
  else if (Date.now() - (ACC.lastSync || 0) > 30000) syncNow();
});
