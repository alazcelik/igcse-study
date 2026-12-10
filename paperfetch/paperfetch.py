#!/usr/bin/env python3
"""
paperfetch: download Cambridge IGCSE past papers and mark schemes for your own
private revision.

A rewrite of salasaurusrex/PastPapersDownloader (2020), whose links to the paper
site stopped working when the site changed. It reads the same site's current
pages, keeps Cambridge's exact file names (0580_s24_qp_42.pdf) so the IGCSE Study
app files every paper automatically on import, and only fetches what you're missing.

Past papers are (c) Cambridge University Press & Assessment. Keep the files
private (your computer, your own Google Drive). Don't put them in a public repo
or website.

Usage:  ./paperfetch                    # all your subjects, 2018-2026, QP + MS + inserts
        ./paperfetch --only 0580,0610 --years 2022-2026
        ./paperfetch --list             # list every IGCSE subject code on the site
        ./paperfetch --help
"""
import argparse, csv, html, os, re, sys, time, urllib.parse, zipfile
from datetime import datetime

try:
    import requests
except ImportError:
    sys.exit("This needs the 'requests' package:  pip install requests")

SITE = "https://pastpapers.papacambridge.com/"
INDEX = SITE + "papers/caie/igcse"
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

# Your 17 subjects. Business 0450 is replaced by 0264 from 2027; papers so far are 0450.
DEFAULT_SUBJECTS = ["0580", "0606", "0610", "0620", "0625", "0654", "0500", "0510",
                    "0475", "0478", "0417", "0450", "0455", "0452", "0460", "0470", "0457"]
SESSION_WORDS = {"m": ("march", "feb"), "s": ("may-june", "jun"), "w": ("oct-nov", "nov")}
FILE_RE = re.compile(r"^(\d{4})_([msw])(\d{2})_([a-z]{2})(?:_(\d{1,2}))?\.pdf$", re.I)


class Fetcher:
    def __init__(self, delay):
        self.s = requests.Session()
        self.s.headers["User-Agent"] = UA
        self.delay = delay
        self.last = 0.0

    def get(self, url, tries=4):
        for attempt in range(tries):
            wait = self.delay - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            try:
                r = self.s.get(url, timeout=30)
            except requests.RequestException as e:
                err = str(e)
            else:
                if r.status_code == 200:
                    return r
                if r.status_code == 404:
                    return None
                err = f"HTTP {r.status_code}"
                if r.status_code in (429, 503) and r.headers.get("Retry-After", "").isdigit():
                    time.sleep(min(int(r.headers["Retry-After"]), 120))
                    continue
                if r.status_code == 403 and attempt >= 1:
                    raise RuntimeError("the site refused access (403). Try again later or with a bigger --delay.")
            time.sleep(2 ** attempt * 2)
        print(f"   ! gave up on {url}: {err}")
        return None


def hrefs(page):
    return [html.unescape(h) for h in re.findall(r'href="([^"]+)"', page)]


def subject_pages(f):
    r = f.get(INDEX)
    if not r:
        sys.exit("Couldn't open the IGCSE subject list. Check your internet connection.")
    subs = {}
    for h in hrefs(r.text):
        m = re.search(r"papers/caie/(igcse-[a-z0-9-]+?-(\d{4}))$", h)
        if m:
            subs.setdefault(m.group(2), m.group(1))
    return subs


def session_pages(f, slug):
    r = f.get(SITE + "papers/caie/" + slug)
    if not r:
        return []
    out = {}
    for h in hrefs(r.text):
        m = re.search(r"papers/caie/(" + re.escape(slug) + r"-(\d{4})-([a-z-]+))$", h)
        if m:
            out[m.group(1)] = (int(m.group(2)), m.group(3))
    return [(p, y, w) for p, (y, w) in out.items()]


def session_code(word):
    for code, words in SESSION_WORDS.items():
        if any(w in word for w in words):
            return code
    return None


def pdf_links(f, page):
    r = f.get(SITE + "papers/caie/" + page)
    if not r:
        return []
    out = {}
    for h in hrefs(r.text):
        if "download_file.php?files=" in h:
            url = urllib.parse.unquote(h.split("files=", 1)[1])
        elif h.lower().endswith(".pdf"):
            url = urllib.parse.urljoin(SITE, h)
        else:
            continue
        name = url.rsplit("/", 1)[-1]
        if FILE_RE.match(name):
            out[name.lower()] = url
    return sorted(out.items())


def wanted(name, types, papers):
    m = FILE_RE.match(name)
    if not m:
        return False
    kind, pv = m.group(4).lower(), m.group(5)
    if kind not in types:
        return False
    if papers and pv and int(pv[0]) not in papers:
        return False
    return True


def download(f, url, dest):
    r = f.get(url)
    if not r:
        return "not found", 0
    data = r.content
    if not data.startswith(b"%PDF") or len(data) < 2000:
        return "not a PDF", 0
    part = dest + ".part"
    with open(part, "wb") as fh:
        fh.write(data)
    os.replace(part, dest)
    return "downloaded", len(data)


def parse_years(s):
    a, _, b = s.partition("-")
    return range(int(a), int(b or a) + 1)


def main():
    ap = argparse.ArgumentParser(description="Download IGCSE past papers for private revision.")
    ap.add_argument("--only", help="subject codes, comma separated (default: your 17 subjects)")
    ap.add_argument("--years", default="2018-2026", help="e.g. 2022-2026 (default 2018-2026)")
    ap.add_argument("--sessions", default="msw", help="m = Feb/March, s = May/June, w = Oct/Nov (default msw)")
    ap.add_argument("--types", default="qp,ms,in",
                    help="qp,ms,in,er,gt,ci,ir,pm (default qp,ms,in)")
    ap.add_argument("--papers", help="paper numbers to keep, e.g. 2,4 (default: all)")
    ap.add_argument("--out", default="past-papers", help="output folder (default ./past-papers)")
    ap.add_argument("--delay", type=float, default=1.0, help="seconds between requests (default 1)")
    ap.add_argument("--dry-run", action="store_true", help="list what would be downloaded, download nothing")
    ap.add_argument("--no-zip", action="store_true", help="don't make the per-subject zip files")
    ap.add_argument("--list", action="store_true", help="list all IGCSE subjects on the site and exit")
    a = ap.parse_args()

    f = Fetcher(a.delay)
    subs = subject_pages(f)
    if a.list:
        for code, slug in sorted(subs.items()):
            print(code, slug)
        return
    codes = [c.strip() for c in a.only.split(",")] if a.only else DEFAULT_SUBJECTS
    years = set(parse_years(a.years))
    sessions = set(a.sessions.lower())
    types = {t.strip().lower() for t in a.types.split(",")}
    papers = {int(p) for p in a.papers.split(",")} if a.papers else set()

    os.makedirs(a.out, exist_ok=True)
    report_path = os.path.join(a.out, "report.csv")
    new_report = not os.path.exists(report_path)
    rep = open(report_path, "a", newline="")
    w = csv.writer(rep)
    if new_report:
        w.writerow(["file", "status", "bytes", "url", "time"])
    totals = {}
    try:
        for code in codes:
            slug = subs.get(code)
            if not slug:
                print(f"\n{code}: not on the site (run --list to see codes)")
                continue
            print(f"\n== {code} {slug}")
            folder = os.path.join(a.out, code)
            os.makedirs(folder, exist_ok=True)
            t = totals[code] = {"downloaded": 0, "already had": 0, "failed": 0}
            for page, year, word in sorted(session_pages(f, slug), key=lambda x: (x[1], x[0])):
                sc = session_code(word)
                if year not in years or sc not in sessions:
                    continue
                files = [(n, u) for n, u in pdf_links(f, page) if wanted(n, types, papers)]
                print(f"   {year} {word}: {len(files)} files")
                for name, url in files:
                    dest = os.path.join(folder, name)
                    if os.path.exists(dest):
                        t["already had"] += 1
                        continue
                    if a.dry_run:
                        print(f"      would get {name}")
                        continue
                    status, size = download(f, url, dest)
                    mark = "✓" if status == "downloaded" else "✗"
                    print(f"      {mark} {name} {status}")
                    t["downloaded" if status == "downloaded" else "failed"] += 1
                    w.writerow([name, status, size, url, datetime.now().isoformat(timespec="seconds")])
                    rep.flush()
    except KeyboardInterrupt:
        print("\nStopped. Run the same command again to carry on where you left off.")
    except RuntimeError as e:
        print(f"\nStopped: {e}")
    finally:
        rep.close()

    if not a.dry_run and not a.no_zip:
        zdir = os.path.join(a.out, "zips")
        os.makedirs(zdir, exist_ok=True)
        # One zip per subject per year keeps each import small enough for a phone or iPad.
        for code in totals:
            folder = os.path.join(a.out, code)
            by_year = {}
            for p in sorted(os.listdir(folder)):
                m = FILE_RE.match(p)
                if m:
                    by_year.setdefault("20" + m.group(3), []).append(p)
            for year, pdfs in by_year.items():
                zpath = os.path.join(zdir, f"{code}_{year}.zip")
                with zipfile.ZipFile(zpath + ".part", "w", zipfile.ZIP_STORED) as z:
                    for p in pdfs:
                        z.write(os.path.join(folder, p), p)
                os.replace(zpath + ".part", zpath)

    print("\nSummary")
    for code, t in totals.items():
        print(f"  {code}: {t['downloaded']} downloaded, {t['already had']} already had, {t['failed']} failed")
    print(f"\nFiles are in {os.path.abspath(a.out)}  (zips/ has one zip per subject per year)")


if __name__ == "__main__":
    main()
