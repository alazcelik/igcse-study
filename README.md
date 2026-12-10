# IGCSE Study — how to use it

A Cambridge IGCSE revision app for May/June 2027 covering 17 subjects. It includes:
- interactive past papers
- auto-marked practice questions
- Anki-style flashcards, notes for every topic
- a study plan and a focus timer

It runs in the browser and saves everything on your device. The design is the light "Calm Focus" look; you can switch to dark mode in Settings.

## What's in this folder

| File | What it's for |
|---|---|
| `IGCSE-Study.html` | The whole app in one file. Open it in Chrome or Safari. |
| `IGCSE-Study-site.zip` / `docs/` | The same app plus what it needs to **install and work offline** when it's online. Put this folder online. |
| `data/` | The syllabus, notes and flashcards for each subject. `data/q/` holds the practice questions. |
| `src/`, `build.py` | The source. Run `python3 build.py` after editing anything. |

## Getting it onto your devices

### Put it online once, then install it like an app (recommended, and needed for the iPad)

1. On a computer, go to **https://app.netlify.com/drop** (free account) and drag in the **`docs`** folder (unzip `IGCSE-Study-site.zip` first). You'll get an address like `https://something.netlify.app`.
2. **Android phone or tablet:** open the address in Chrome, tap ⋮, then **Install app**.
3. **iPad:** open the address in Safari, tap Share, then **Add to Home Screen**.

It opens full-screen with its own icon and works offline. On Android you can also just open `IGCSE-Study.html` in Chrome.

**Moving progress between devices:** link your Google Drive during setup or in **Settings** (`IGCSE-Study/`), or use Settings → Export backup file / Restore.

## Auto Paper Downloader, Web Scraper & Google Drive Sync

During startup setup (**Step 3: Auto Paper Downloader**) or anytime from **Papers → Auto-download** (`#downloader`):

1. **Choose your syllabuses and tiers** in setup (e.g. `0580` Extended, `0610` Extended).
2. **Paste your paper sources** (such as your school's paper portal page `https://papers.example-school.org/igcse/` or URL templates like `https://papers.example-school.org/{code}/{file}.pdf`) and click **Scan & Find Papers**.
   - The built-in scraper crawls matching links for your chosen syllabuses, tiers, years, and sessions, verifying real `%PDF` files (`> 10 KB`).
3. **Link Google Drive to save automatically:** once papers are found, the app prompts you to link your Google Drive so every PDF is saved straight into your private **`IGCSE-Study/pdfs/`** folder (alongside `igcse-study-sync.json` for your progress). Other devices stream those PDFs directly from your Drive without storing copyrighted files in GitHub or taking up phone storage.

> **Copyright Notice:** Cambridge IGCSE past papers and mark schemes are **© Cambridge University Press & Assessment**. This repository contains **zero** copyrighted PDFs and no hard-coded third-party paper sites—all scraped PDFs stay privately in each student's own Google Drive (or local device).

### One-time site-owner setup (optional, recommended for hosted sites)

Before running `python3 build.py` and publishing `docs/`, you can pre-configure [site-config.json](site-config.json) so visitors get 1-click Google Drive linking and cross-origin web scraping without entering any advanced IDs:

1. **`googleClientId` (Google Cloud Console, free):**
   - Create a project → enable **Google Drive API**.
   - Create an **OAuth client ID → Web application** (`drive.file` scope).
   - Add your hosted origin (e.g. `https://yourusername.github.io`) to **Authorized JavaScript origins** and put the Client ID into `site-config.json`.
2. **`scraperProxyUrl` (Cloudflare Workers free tier, optional):**
   - Browsers block direct `fetch()` to external domains that don't send CORS headers. Deploy [worker/cors-relay.js](worker/cors-relay.js) as a Cloudflare Worker and put its URL (e.g. `https://your-relay.workers.dev/?url={url}`) into `site-config.json`. The worker is stateless and blocks private/internal IP ranges.
3. Rebuild with `python3 build.py`.

## Interactive past papers

1. Go to **Papers**, pick a subject and tap a paper number. For example, **42** means Paper 4, variant 2.
2. Auto-download papers via **Auto-download** (`#downloader`) or add the **question paper** and **mark scheme** PDFs once; if Google Drive is linked they stream across all your devices automatically.
   - "Find" searches the web (or uses your link template) for the exact file name, e.g. `0580_s24_qp_42.pdf`.
   - **Import PDFs** accepts individual `.pdf` files or `.zip` archives. Files with Cambridge-style names are filed under the right paper automatically.
3. **Do the paper.** Choose timed (real exam length) or untimed.
   - **Write on the paper** with the Pen (finger or Apple Pencil). There's an Eraser and Undo.
   - **Type answers** in the answer sheet. The app reads the question paper and lists every question part, e.g. 1(a), 1(b)(i), with its marks.
   - For **multiple choice**, tap A/B/C/D for each question.
4. **Check with the mark scheme.**
   - **Multiple choice** is marked automatically.
   - **Written papers:** each question shows the mark scheme's answer next to yours, and you set your marks with − / +. Number answers that match the mark scheme get their marks filled in automatically.
   - If a mark scheme's layout can't be read, use the Mark scheme tab and mark yourself.
5. **Finish and save.** Every question where you lost marks can become a flashcard in your Mistakes deck. Pick its topic and that topic counts as weak.

## Practice questions (work without any PDFs)

Go to **Papers → Practice questions**, the **Quick practice** card on Home, or "practice questions" under any topic in Notes. There are about 1,000 original exam-style questions written for this app (they are not real Cambridge questions):
- **Multiple choice** and **number** answers are marked instantly, with an explanation.
- **Written** answers: the app ticks the marking points it finds in your answer, you adjust the ticks, then you see a model answer.
- **Quick paper**: 15 questions, weakest topics first, timed.
- Wrong answers can be added to your flashcards in one tap.

## Syllabus changes for 2027

These were checked against Cambridge's syllabus documents in December 2026. Full details are in the app under Notes → "Exam papers you'll sit".

- **Mathematics 0580:** since 2025, Paper 1 (Core) and Paper 2 (Extended) are non-calculator. Core papers are 1h30/80 marks; Extended papers are 2h/100 marks.
- **Additional Maths 0606:** since 2025, Paper 1 is non-calculator and Paper 2 is calculator.
- **First Language English 0500:** new format from 2027.
- **Business:** 0450 is replaced by **0264** from 2027.
- **Economics 0455, Accounting 0452, Geography 0460:** new syllabuses from 2027.
- **Global Perspectives 0457:** the written exam is now 1h 25m; the same 22-topic list is used for all three components.
- **Co-ordinated Sciences 0654:** 2027 is the last year of this syllabus.
- **Literature 0475:** set texts change every year, so use your school's 2027 list.
- **History 0470:** the Paper 2 prescribed topic changes every series.

## Good to know

- Notes, flashcards and practice questions are original summaries and questions written for this app. They are not copied from Cambridge or any revision website. Check anything important with your teacher.
- Past papers are © Cambridge University Press & Assessment. The app never includes them in its repository — PDFs stay privately in your Google Drive or local device.
