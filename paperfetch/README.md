# paperfetch: IGCSE past paper downloader (Linux)

This downloads the question papers, mark schemes and inserts for your subjects. Each file keeps Cambridge's exact name, for example `0580_s24_qp_42.pdf`, so the IGCSE Study app puts every file under the right paper when you import it.

It's a rewrite of [salasaurusrex/PastPapersDownloader](https://github.com/salasaurusrex/PastPapersDownloader) (MIT licence). That tool stopped working because the site it reads from changed all its addresses.

> Past papers are © Cambridge University Press & Assessment. Keep the files private: on your computer or in your own Google Drive. **Never commit them to this repository**, because it's public.

## Run it

```bash
chmod +x paperfetch
./paperfetch                                 # all 17 subjects, 2018–2026: question papers, mark schemes, inserts
./paperfetch --only 0580,0610 --years 2022-2026
./paperfetch --only 0580 --papers 2,4        # Maths, Extended papers only
./paperfetch --dry-run                       # show what it would download
./paperfetch --list                          # every IGCSE subject code on the site
./paperfetch --help
```

`paperfetch` is a single program for 64-bit Linux and needs nothing else installed. If it won't start, run the Python version instead: `pip install requests`, then `python3 paperfetch.py`. It takes the same options.

- **Downloading everything takes a while.** It downloads one file at a time, about one per second. Stop it any time with Ctrl+C. When you run it again it only fetches what's missing.
- **Where the files go:** `past-papers/<code>/` holds the PDFs. `past-papers/zips/<code>_<year>.zip` has one zip per subject per year. `past-papers/report.csv` lists every file and whether it downloaded.

## Get the papers into the app (phone, tablet, iPad)

1. Upload the `past-papers/zips` folder to your Google Drive.
2. In the app, go to **Papers → Import PDFs**.
3. In the file picker, choose **Google Drive**. On the iPad, tap **Browse** and then **Google Drive**. You need the Google Drive app installed and switched on under Files → Locations.
4. Pick one or more zips. The app unpacks them and files every paper. After that they work offline on that device.

Import a few zips at a time, for example one subject's recent years. Each device keeps its own copies, so start with the papers you'll actually do.
