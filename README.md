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

**Moving progress between devices:** sign in with Google (see below), or use Settings → Export backup file / Restore.

## Sign in with Google: progress and papers on every device

Sign in on the welcome screen or in **Settings → Account & sync**. The app saves your progress to a folder called `IGCSE-Study` in your own Google Drive.
- **Every device you sign in on** merges its progress with that copy. Flashcard reviews, scores and notes from different devices are combined, not overwritten.
- **Sign-ins last about an hour.** After that the app shows a **Sync** button: one tap and you're synced again.
- **Choose your papers folder:** tap **Choose your papers folder in Google Drive** and pick the folder where you keep the paperfetch zips or PDFs. Every paper inside it, including in subfolders, is added, and papers you add to it later appear automatically. This asks Google for read-only access to your Drive. The app only uses it on that folder.
- **Your past papers stay in your Drive.** Make the zips with [paperfetch](paperfetch/) on a computer and put them in Google Drive. Then tap **Choose zips from Google Drive** (on the Papers page or in Settings). Each paper is read straight out of its zip the first time you open it, then kept on that device for offline use. **Save my papers on this device for offline** downloads all of them at once.
- **Importing a zip from the device while signed in** copies it to your Drive once, so your other devices get it too.

The app can only see files it created itself or files you picked, not the rest of your Drive.

### Set up Google sign-in (one time, about 10 minutes, free)

Do this once, in a browser on a computer, signed in to the Google account you'll use.

1. Go to [console.cloud.google.com](https://console.cloud.google.com/) and create a project, for example **IGCSE Study**.
2. **APIs & Services → Library:** search for and **Enable** both **Google Drive API** and **Google Picker API**.
3. **Google Auth Platform** (or **OAuth consent screen**) → **Get started**:
   - App name **IGCSE Study**, with your email.
   - Audience **External**, then **Create**.
   - Under **Audience → Test users**, add your own Gmail address.
4. **Google Auth Platform → Clients → Create client:**
   - Type **Web application**.
   - Under **Authorized JavaScript origins**, add `https://alazcelik.github.io`.
   - **Create**, then copy the **Client ID**.
5. **APIs & Services → Credentials → Create credentials → API key:**
   - Edit the key. Under **Application restrictions**, choose **Websites** and add `https://alazcelik.github.io/*`.
   - Under **API restrictions**, choose **Google Picker API**.
   - Save, then copy the key.
6. **IAM & Admin → Settings:** copy the **Project number**.
7. Put the three values in `site-config.json` (`googleClientId`, `googleApiKey`, `googleProjectNumber`) and run `python3 build.py`. To try them on one device first, use **Settings → Account & sync → Set up Google sign-in** instead.

These three values aren't passwords. Any website that uses Google sign-in shows them, and the restrictions above mean they only work on your site. While the app is in Testing mode, Google shows "Google hasn't verified this app" when you sign in: tap **Continue**. Only the test users you added can sign in.

### Optional: web scraper

There's also a web-scraper page at `#downloader`. It needs a CORS relay (`worker/cors-relay.js` on Cloudflare Workers) put in `site-config.json` as `scraperProxyUrl`. paperfetch is the simpler way to get papers.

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


## Automatic marking

When you tap **Check with the mark scheme** on a past paper, every written answer is marked for you:

- **Offline (always on):** number answers are compared with the mark scheme to 3 significant figures, and written answers are checked for the mark scheme's key points. You see which points were found.
- **AI examiner (optional, more accurate):** in **Settings → Automatic marking**, choose Google Gemini (free key from aistudio.google.com) or Claude (Anthropic API key), paste your key and tap **Test**. The key is stored only on that device and is never synced. The app sends that paper's mark scheme text and your answers to the provider you chose, and gets back marks and feedback for each part.

You can still change any mark with − / +, and **Mark all again** re-marks the whole paper.
