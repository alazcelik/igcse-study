# Prompt: personal IGCSE past-paper downloader

Copy everything below the line into Gemini.

---

Build me a small, standalone **Python 3 command-line tool** called `paperfetch` that downloads Cambridge IGCSE past papers and mark schemes **for my own private revision**, into a folder on my computer. It is completely separate from any other app. Give me the full code in one file (`paperfetch.py`), a `config.json` example, and short setup/usage instructions for Windows and macOS.

## Ground rules (follow these in the code and the README)
- The files are for **personal study only**. Save them locally. Do not upload them anywhere, and the README must say not to put them in a public repo or website, because past papers are © Cambridge University Press & Assessment.
- **Do not hard-code any website.** I will put the source address(es) in `config.json` as URL templates, for example my school's paper portal or a shared drive link my teacher gives me. Support several templates, tried in order, so if one source doesn't have a file the next one is tried.
- Be polite to servers: one download at a time, a configurable delay between requests (default 1.5 s), a normal browser-like User-Agent with **no personal details in it**, retries with backoff on 429/5xx, and honour `Retry-After`. Stop that source if it returns 403 repeatedly.

## File naming (must be exact)
Cambridge files are named `{code}_{session}{yy}_{type}_{paper}{variant}.pdf`:
- `code` is the 4-digit syllabus code, e.g. `0580`.
- `session` is `m` (Feb/March), `s` (May/June) or `w` (Oct/Nov).
- `yy` is the 2-digit year, e.g. `24`.
- `type` is `qp` (question paper), `ms` (mark scheme), `in` (insert) or `ci` (confidential instructions).
- `paper` + `variant`, e.g. `42` = Paper 4, variant 2.
- Examiner reports and grade thresholds have no paper number: `{code}_{session}{yy}_er.pdf` and `{code}_{session}{yy}_gt.pdf`.

Examples: `0580_s24_qp_42.pdf`, `0580_s24_ms_42.pdf`, `0610_w23_qp_22.pdf`, `0620_s24_er.pdf`.

URL templates use these placeholders: `{code}`, `{session}` (m/s/w), `{yy}`, `{year}` (4-digit), `{type}`, `{paper}`, `{variant}`, `{pv}` (paper+variant, e.g. 42), `{file}` (full name without `.pdf`), `{subject_slug}` (from config, e.g. `mathematics-0580`).

## What to download (driven by config.json)
- `subjects`: a list of `{ "code": "0580", "slug": "mathematics-0580", "papers": [2, 4] }`. Only the paper numbers I list.
- `years`: e.g. 2018–2026.
- `sessions`: default `["s", "w", "m"]`. Feb/March has only variant 2. May/June and Oct/Nov have variants 1, 2 and 3.
- `types`: default `["qp", "ms"]`. Optional: `"in"` for inserts and `"er"`/`"gt"` once per session.
- Pre-fill `config.json` with these subjects and their paper numbers (I'll delete the ones I don't take):

| Code | Subject | Papers |
|---|---|---|
| 0580 | Mathematics | Core 1, 3 · Extended 2, 4 |
| 0606 | Additional Mathematics | 1, 2 |
| 0610 | Biology | Core 1, 3 · Extended 2, 4 · Practical 5 or 6 |
| 0620 | Chemistry | Core 1, 3 · Extended 2, 4 · Practical 5 or 6 |
| 0625 | Physics | Core 1, 3 · Extended 2, 4 · Practical 5 or 6 |
| 0654 | Co-ordinated Sciences | Core 1, 3 · Extended 2, 4 · Practical 5 or 6 |
| 0500 | First Language English | 1, 2 (older years also 3) |
| 0510 | English as a Second Language | 1, 2 (before 2024 papers 1–4 were tiered) |
| 0475 | Literature in English | 1, 2, 3, 4 |
| 0478 | Computer Science | 1, 2 |
| 0417 | ICT | 1, 2, 3 |
| 0450 | Business Studies (0264 from 2027; older papers are 0450) | 1, 2 |
| 0455 | Economics | 1, 2 |
| 0452 | Accounting | 1, 2 |
| 0460 | Geography | 1, 2, 4 |
| 0470 | History | 1, 2, 4 |
| 0457 | Global Perspectives | 1 |

## Behaviour
1. Work out every wanted file name from the config, then for each one try the URL templates in order.
2. **Check that each download is a real PDF**: the first bytes are `%PDF` and it's bigger than 10 KB. Sources often return an HTML "not found" page with status 200, so discard those and try the next template.
3. Save to `output/{code}/{file}.pdf`. **Skip files that already exist**, so re-running only fetches what's missing and the tool can resume after interruption.
4. Treat a 404 or non-PDF from every source as "not available". Many variants genuinely don't exist. Log it and move on without crashing.
5. Show a progress line (`[123/980] 0580_s24_qp_42 ✓ downloaded` / `– skipped` / `✗ not found`) and a summary at the end per subject: downloaded, already had, not found.
6. Write `output/report.csv` with columns file, status, source_used, bytes, timestamp.
7. Also produce one **zip per subject** (`output/zips/0580.zip`) containing just that subject's PDFs with their exact Cambridge file names, ready to import into my study app.
8. Command-line options:
   - `--config`
   - `--only 0580,0610`
   - `--years 2022-2026`
   - `--dry-run` (print the files and URLs it would try, download nothing)
   - `--delay`
   - `--types qp,ms`
9. Use only `requests` plus the standard library. List it in a `requirements.txt`. Handle timeouts (30 s) and Ctrl+C gracefully: finish writing the current file safely, and never leave half-written PDFs (download to `.part`, then rename).

## Also include
- A `--test` mode that runs the file-name generator on a few examples and asserts the names above are produced exactly.
- Clear comments, and a README section **"How to fill in the URL template"**: open one paper in your browser, copy its address, and replace the parts that change with placeholders. Use a made-up example domain such as `https://papers.example-school.org/{code}/{file}.pdf`.
