#!/usr/bin/env python3
"""Build the IGCSE Study app.

Outputs:
  IGCSE-Study.html          one self-contained file (open on any device)
  docs/                      the same app plus manifest + offline service worker, for hosting
"""
import shutil
import json, glob, os, base64, datetime, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
ORDER = ["0580", "0606", "0610", "0620", "0625", "0654", "0500", "0510", "0475", "0478",
         "0417", "0450", "0455", "0452", "0460", "0470", "0457"]

subjects, problems = {}, []
for path in sorted(glob.glob(os.path.join(ROOT, "data", "[0-9]*.json"))):
    try:
        d = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        problems.append(f"{path}: {e}")
        continue
    for k in ("code", "name", "tiers", "components", "topics", "cards"):
        if k not in d:
            problems.append(f"{path}: missing {k}")
    ids = {str(t["id"]) for t in d.get("topics", [])}
    d["cards"] = [c for c in d.get("cards", []) if str(c.get("t")) in ids and c.get("q") and c.get("a")]
    d.setdefault("legacyComponents", [])
    d.setdefault("changes", [])
    d.setdefault("unverified", [])
    d.setdefault("sources", [])
    # era-aware legacy components: pull "2018-2019" style ranges out of names
    import re
    for comp in d["legacyComponents"]:
        nm = comp.get("name") or ""
        m = re.search(r"(20\d\d)\s*[-–]\s*(20\d\d)", nm)
        if m and "from" not in comp:
            comp["from"], comp["to"] = int(m.group(1)), int(m.group(2))
        br = re.search(r"\s*[\[(]([^\])]*)[\])]\s*$", nm)
        if br:
            comp["name"] = nm[:br.start()].strip()
            inner = re.sub(r"^\s*(0\d{3},\s*)?20\d\d\s*[-–]\s*20\d\d\s*[:,]?\s*", "", br.group(1)).strip()
            if inner and not comp.get("note"):
                comp["note"] = inner
    # minutes fallback from duration text
    for comp in d["components"] + d["legacyComponents"]:
        if not comp.get("minutes") and comp.get("duration"):
            txt = comp["duration"].replace(" ", "")
            h = int(txt.split("h")[0]) if "h" in txt else 0
            m = txt.split("h")[-1].replace("m", "")
            comp["minutes"] = h * 60 + (int(m) if m.isdigit() else 0) or None
    SHORT = {"0450": "Business (0264)"}
    if d["code"] in SHORT:
        d["fullName"], d["name"] = d["name"], SHORT[d["code"]]
    subjects[d["code"]] = d

qbank = {}
for path in sorted(glob.glob(os.path.join(ROOT, "data", "q", "*.json"))):
    try:
        qd = json.load(open(path, encoding="utf-8"))
    except Exception as e:
        problems.append(f"{path}: {e}")
        continue
    code = qd.get("code")
    if code not in subjects:
        continue
    ids = {str(t["id"]) for t in subjects[code]["topics"]}
    good = []
    for i, q in enumerate(qd.get("questions", [])):
        q["t"] = str(q.get("t"))
        q["id"] = f"{code}-{i}"
        if q["t"] not in ids or not q.get("q"):
            continue
        ty = q.get("type")
        if ty == "mcq" and not (isinstance(q.get("options"), list) and len(q["options"]) >= 2 and isinstance(q.get("answer"), int) and 0 <= q["answer"] < len(q["options"])):
            continue
        if ty == "num" and not isinstance(q.get("answer"), (int, float)):
            continue
        if ty == "text" and not q.get("points"):
            continue
        if ty not in ("mcq", "num", "text"):
            continue
        q["marks"] = int(q.get("marks") or 1)
        good.append(q)
    qbank[code] = good
extra = json.load(open(os.path.join(ROOT, "data", "_extra.json"), encoding="utf-8"))
site_cfg_path = os.path.join(ROOT, "site-config.json")
site_cfg = {"googleClientId": "", "googleApiKey": "", "googleProjectNumber": "", "scraperProxyUrl": "", "defaultSources": []}
if os.path.exists(site_cfg_path):
    try:
        site_cfg.update(json.load(open(site_cfg_path, encoding="utf-8")))
    except Exception as e:
        problems.append(f"{site_cfg_path}: {e}")
data = {
    "subjects": subjects,
    "order": ORDER,
    "commandWords": extra["commandWords"],
    "q": qbank,
    "siteConfig": site_cfg,
    "built": datetime.date.today().isoformat(),
}
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
tpl = open(os.path.join(ROOT, "src", "app.html"), encoding="utf-8").read()
for mark, fn in (("/*__WORKSPACE__*/", "workspace.js"), ("/*__AUTOMARK__*/", "automark.js"), ("/*__LOOK__*/", "look.js"), ("/*__LEARN__*/", "learn.js"), ("/*__PRACTICE__*/", "practice.js"), ("/*__DOWNLOADER__*/", "downloader.js"), ("/*__ACCOUNT__*/", "account.js")):
    tpl = tpl.replace(mark, open(os.path.join(ROOT, "src", fn), encoding="utf-8").read())
pdf_lib = open(os.path.join(ROOT, "src", "pdf.min.mjs"), encoding="utf-8").read()
pdf_wk = open(os.path.join(ROOT, "src", "pdf.worker.min.mjs"), encoding="utf-8").read()
assert "</script" not in pdf_lib.lower() and "</script" not in pdf_wk.lower()
tpl = tpl.replace("<!--__PDFJS__-->", f'<script type="text/x-pdfjs" id="pdfjs-lib">{pdf_lib}</script>\n<script type="text/x-pdfjs" id="pdfjs-worker">{pdf_wk}</script>')
html = tpl.replace("/*__DATA__*/", blob)

icon_png = os.path.join(ROOT, "src", "icon-512.png")
icon180 = os.path.join(ROOT, "src", "icon-180.png")
head_single = ""
if os.path.exists(icon180):
    b64 = base64.b64encode(open(icon180, "rb").read()).decode()
    head_single = f'<link rel="apple-touch-icon" href="data:image/png;base64,{b64}">\n<link rel="icon" href="data:image/png;base64,{b64}">'
open(os.path.join(ROOT, "IGCSE-Study.html"), "w", encoding="utf-8").write(html.replace("<!--__HEAD__-->", head_single))

site = os.path.join(ROOT, "docs")

# privacy policy, terms of service and the 120x120 logo for the Google sign-in screen
_css = open(os.path.join(ROOT, "src", "legal", "_style.css"), encoding="utf-8").read()
for _n in ("privacy.html", "terms.html"):
    _h = open(os.path.join(ROOT, "src", "legal", _n), encoding="utf-8").read().replace("/*CSS*/", _css)
    os.makedirs(site, exist_ok=True)
    open(os.path.join(site, _n), "w", encoding="utf-8").write(_h)
shutil.copy(os.path.join(ROOT, "src", "logo-120.png"), os.path.join(site, "logo-120.png"))
_apk = os.path.join(ROOT, "android", "dist", "IGCSE-Study.apk")
if os.path.exists(_apk):
    shutil.copy(_apk, os.path.join(site, "IGCSE-Study.apk"))
os.makedirs(site, exist_ok=True)
head_site = ('<link rel="manifest" href="manifest.webmanifest">\n'
             '<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="icon" href="icon-192.png">')
open(os.path.join(site, "index.html"), "w", encoding="utf-8").write(html.replace("<!--__HEAD__-->", head_site))
json.dump({
    "name": "IGCSE Study", "short_name": "IGCSE", "start_url": "./", "scope": "./",
    "display": "standalone", "shortcuts": [{"name": "Learn", "url": "./?go=learn", "icons": [{"src": "icon-192.png", "sizes": "192x192"}]}, {"name": "Past papers", "url": "./?go=papers", "icons": [{"src": "icon-192.png", "sizes": "192x192"}]}, {"name": "Flashcards", "url": "./?go=review", "icons": [{"src": "icon-192.png", "sizes": "192x192"}]}], "background_color": "#0e1116", "theme_color": "#0e1116",
    "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
              {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]
}, open(os.path.join(site, "manifest.webmanifest"), "w"), indent=1)
ver = datetime.datetime.now().strftime("%Y%m%d%H%M")
open(os.path.join(site, "sw.js"), "w").write(f"""const C='igcse-{ver}';
const FILES=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting();}});
self.addEventListener('activate',e=>{{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))));self.clients.claim();}});
self.addEventListener('fetch',e=>{{const u=new URL(e.request.url);
  if(e.request.method!=='GET')return;
  if(u.origin===location.origin&&u.pathname.endsWith('.apk'))return;
  if(u.origin===location.origin){{e.respondWith(fetch(e.request).then(r=>{{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r;}}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));}}
  else if(u.host.includes('fonts.g')){{e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{{const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp));return res;}})));}}
}});
""")
for n in ("icon-180.png", "icon-192.png", "icon-512.png"):
    src = os.path.join(ROOT, "src", n)
    if os.path.exists(src):
        open(os.path.join(site, n), "wb").write(open(src, "rb").read())

total = sum(len(s["cards"]) for s in subjects.values())
print(f"questions: {sum(len(v) for v in qbank.values())} ({len(qbank)} subjects)")
print(f"subjects: {len(subjects)} ({', '.join(sorted(subjects))}) · cards: {total} · size: {len(html)//1024} KB")
for p in problems:
    print("PROBLEM:", p)
sys.exit(1 if problems else 0)
