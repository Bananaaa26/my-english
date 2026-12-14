# Friends & Galí English — notes for Claude

Personal English-learning PWA for one user (Mongolian speaker, economist, weak listening/speaking).
UI language: **Mongolian**. Hosted on GitHub Pages. Pure HTML/CSS/JS — **no libraries, no CDN, no build step**.

## Principles (follow in every decision)
1. Only 3 sources: **Friends**, **Galí (2015)**, **lectures**. Never add outside material.
2. One app, one item bank; everything learned is reviewed with spaced repetition.
3. A session is 5–10 minutes (`SESSION_MAX = 15` questions).
4. All 4 skills (listen, speak, read, write) use the same vocabulary.
5. Fun like a game, but never complicated. Buttons ≥ 48 px, one-handed, iPhone Safari first.

## Files
```
index.html, style.css, manifest.json, sw.js, icons/
js/util.js     DOM helper h(), dates, compareText() word diff, Speech (browser TTS), Sfx, confetti, clipboard
js/store.js    State (localStorage key "fge_v1", export/import) + Content (loads data/, builds item registry)
js/srs.js      SRS (intervals 1→3→7→14→30→60 days, wrong → 1 day), MODES per kind, Game (XP, levels, streak, goal)
js/session.js  Session engine + question types Q.meaning/reverse/listen/cloze/write/w2/layers, startReview/Endless/Writing
js/views.js    screens: home, unit, list, settings; startLesson()
js/app.js      init, theme, hash router (#/, #/u/<key>, #/list/<key>, #/settings, #/session)
data/index.json, data/friends/*.json, data/gali/*.json, data/lecture/*.json
scripts/make_icons.py, scripts/make_audio.py (edge-tts clips; requirements.txt)
scripts/check_data.py  validate data vs sources/ (quotes must exist in transcript / book.txt), dup check, fills Friends "time"
scripts/build_index.py rebuild data/index.json from data/ folders (keeps "added" dates)
audio/clips/*.mp3 + audio/clips.json  natural-voice clip per English text (text -> file); Speech.say() plays
               the clip, built-in TTS only as fallback. Keys = exact text passed to Speech.say() (cleanSpeak for phrases).
sources/       full transcripts / book text — in .gitignore, NEVER commit
```
**After changing any app file, bump `CACHE` in `sw.js`** (e.g. `fge-v2`), or phones keep the old version.
Data files under `data/` are network-first, so new content appears without a cache bump.

## Item kinds (registry ids must be globally unique and never change — progress is keyed by id)
| kind | from | modes (rotate by answer count) |
|---|---|---|
| friends | Friends phrase | meaning, listen, cloze, reverse, write |
| gali_term | Galí term | meaning, listen, reverse, cloze |
| gali_pattern | Galí academic pattern | cloze, meaning, write |
| layered | Galí layered sentence | layers |
| w2 | derived: `w2:<id>` of every Friends item and layered sentence | w2 (write English from Mongolian) |
| lecture | lecture term (stage 3) | meaning, listen, reverse |

## Data schemas
**data/index.json** — `{version, units:[{key:"friends/s01e02", type:"friends", file:"data/friends/s01e02.json", label:"S01E02", title, added:"YYYY-MM-DD"}]}`. Order = display order.

**Friends** `data/friends/sXXeYY.json`
```json
{"id":"s01e02","type":"friends","season":1,"episode":2,"title":"The One with ...","title_mn":"...","covers":["s01e03"]?,
 "items":[{"id":"f-s01e02-01","phrase":"hang out","mn":"...","en_simple":"...","tip_mn":"when/how to use it",
   "quote":"one sentence from the episode","quote_mn":"...","in_quote":"exact substring of quote to blank",
   "speaker":"Joey","gender":"m","time":"mm:ss"}]}
```
12 items per episode. `in_quote` must occur in `quote` (case-insensitive). `covers` (optional) = later episode codes
that this file also covers (two-part episodes, e.g. s06e15 covers s06e16); the picker opens this unit for them.
`time` is an approximate "≈mm:ss" written by check_data.py from the quote's position (transcripts have no timestamps).
Voices (make_audio.py `CHARACTER`): Ross Guy, Joey Andrew, Chandler Brian, Monica Jenny, Rachel Aria, Phoebe Emma;
other speakers by `gender` (Christopher / Michelle); Galí + lectures Ava. Never imitate the real actors' voices.

**Galí** `data/gali/chXX_sY.json`
```json
{"id":"ch01_s2","type":"gali","chapter":1,"section":"1.2","title":"1.2 ...","title_mn":"...","pages":"5–6",
 "terms":[{"id":"g-ch01s2-t01","term":"...","mn":"...","explain_mn":"one-sentence economics explanation",
   "quote":"one sentence from the book","in_quote":"substring of quote","page":5}],
 "patterns":[{"id":"g-ch01s2-p01","pattern":"It follows that ...","mn":"...","example":"own Galí-style sentence",
   "example_mn":"...","blank":"substring of example","page":5}],
 "layered":[{"id":"g-ch01s2-l01","page":5,"full":"...","layers":[{"en":"core","mn":"...","added":"..."}, ... ]}]}
```
10 terms (fewer for very short sections — never pad with weak quotes), 5 patterns, **at most 3** layered sentences.
Quotes must not span a page break (check_data looks them up in `sources/gali/book.txt`). Terms/patterns must not
repeat earlier sections (check_data catches duplicate terms; check patterns by hand). Layers: 2–4 steps, first = core (subject+verb+object),
last `en` = `full` exactly. The app highlights new words automatically; `added` is a short label.

**Lecture** `data/lecture/<name>.json` — `{"id","type":"lecture","title","date","items":[{"id":"l-<name>-01","term","mn","explain_mn","example"}]}` (10–15 terms from the slides).

## Content commands (the user says these in Mongolian)
The app has pickers for every Friends episode (S1–S10, 236; `FRIENDS_SEASONS` in views.js) and every Galí
section (`data/gali/toc.json`). Tapping a unit that has no data shows the exact command to copy, e.g.
"Friends S05E10 нэм" or "Galí Ch2.2 нэм". Unit keys: `friends/s05e10`, `gali/ch02_s2` (file `data/gali/ch02_s2.json`).
If `sources/friends/sXXeYY.txt` is missing, fetch a public transcript into `sources/friends/` (gitignored) yourself.

- **"Friends S01E02 нэм"** → read `sources/friends/s01e02.txt` (or `.srt` for timestamps) → choose 12 phrases →
  write `data/friends/s01e02.json` → `python scripts/check_data.py s01e02` → `python scripts/build_index.py` →
  `python scripts/make_audio.py` → commit & push.
- **"Galí Ch1.2 нэм"** → read that section from `sources/gali/` (book PDF page = book page + 14) →
  10 terms, 5 patterns, 3 layered sentences → JSON → check_data → build_index → make_audio → commit & push.
- **"Лекц нэм: [файл]"** → read from `sources/lecture/` → JSON → MP3 → index → push.
- **"Долоо хоногийн багц"** → the next 5 episodes + the next 2 Galí sections in one go.

Selection rules:
- Friends: the most frequent, conversation-useful phrases, phrasal verbs, common expressions — not single words.
- Galí: the terms most important for understanding; long, structurally rich key sentences for layering.
- Mongolian must be natural and clear (not word-for-word).
- **No duplicates**: before adding, check every existing data file; skip a phrase/term already in the bank.
- **Copyright**: JSON holds only short quotes (one sentence each). Never commit full transcripts or long book passages.
- Validate JSON (`python -m json.tool file`) and check `in_quote`/`blank` occur in their sentence.

## Progress state (localStorage "fge_v1")
`{settings:{theme,newPerDay,sound}, xp, items:{id:{s,due,n,ok,bad,added,last}}, days:{date:{xp,newN,writeN,sk:{listen,speak,read,write},goal}}, lessons:{"<unit>:<lv>":{best,done,date}}, fav, layered, couple, listenLevel, writings}`.
Add new fields with defaults in `defaultState()` — `State.merge` fills them for old saves. Never rename item ids.

## Testing
`python -m http.server 8765` in this folder, open http://127.0.0.1:8765/. Check: no console errors,
progress survives reload, iPhone viewport (390×844), dark mode.

## Stages
- [x] Stage 1: base, PWA, item bank, SRS, home, Friends Lv1–3, Galí Lv1–3, XP/streak/goal, export/import, S01E01 + Galí 1.1
- [x] Natural-voice clips (make_audio.py, per-character voices) — pulled forward from stage 2 at the user's request
- [x] Episode/section pickers; content: Friends S01E01 + all of S05 and S06; Galí all 34 sections (ch1–9)
- [ ] Stage 2: earphone-mode episode MP3s (+ mn-MN-YesuiNeural), earphone mode + Media Session, dictation, listening levels L1–L4, Friends Lv4 + 🎙 recording (IndexedDB), 📺 watch mode
- [ ] Stage 3: W1–W5, "Миний бичвэрүүд", 4-skill panel + charts, Sunday test, lecture section, finalize this file
