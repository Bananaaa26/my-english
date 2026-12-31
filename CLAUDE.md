# Friends & Fun (formerly “Friends & Galí English”) — notes for Claude

Personal English-learning PWA for one user (Mongolian speaker, economist, weak listening/speaking).
UI language: **Mongolian**, except the welcome/profile screen and the leave-session sheet (English, on the user's request;
the profile name must be English letters A–Z). Hosted on GitHub Pages. Pure HTML/CSS/JS — **no libraries, no CDN, no build step**.

## Principles (follow in every decision)
1. Only 3 sources: **Friends**, **Galí (2015)**, **lectures**. Never add outside material.
   Exception since 2026-12-30: 📖 Унших also uses real news and papers, because the user asked to learn to read them (see “Reading texts”).
2. One app, one item bank; everything learned is reviewed with spaced repetition.
3. A session is 5–10 minutes (`SESSION_MAX = 15` questions).
4. All 4 skills (listen, speak, read, write) use the same vocabulary.
5. Fun like a game, but never complicated. Buttons ≥ 48 px, one-handed, iPhone Safari first.

## Files
```
index.html, style.css, manifest.json, sw.js, icons/
js/util.js     DOM helper h(), dates, compareText() word diff, Speech (clips/TTS; unlock() in the start tap for iOS,
               auto() = speak on question open unless settings.autoplay is false), Sfx, askSheet() dialog, confetti, clipboard
js/store.js    State (localStorage key "fge_v1", export/import) + Content (loads data/, builds item registry).
               `HIDDEN_TYPES = ['gali', 'lecture']`: on 2026-12-29 the user asked to take Galí and the lectures out for now (home, reviews,
               ∞, everywhere); they are simply not loaded, files and progress stay. Empty the list to bring them back all at once.
js/srs.js      SRS (intervals 1→3→7→14→30→60 days, wrong → 1 day), MODES per kind, Game (XP, levels, streak, goal)
js/session.js  Session engine + question types Q.meaning/reverse/listen/cloze/write/w2/layers, startReview/Endless.
               Layout (v1.12.0, user's request): choice questions = `.q-above` + `.q-main` + answers. `.q-main` = Lv1: only the word; Lv2: the
               sentence with the blank and under it «🇲🇳 translation» (always visible). It is right on top of the answers and NEVER moves.
               No instruction labels, no example sentence before the answer. `.q-above` (fixed height, scrolls inside) stays empty until the
               answer, then holds the explanation. Tapping the word reads its sentence; in Lv1 it is also read after answering.
               sayTricks(line, hand) = the «Ингэж хэлнэ» box (see data/say.json), used after a listening line, in lists and in 🎙️.
               `cur.pages` keeps the card of every question shown: swipe right = previous question, left = forward (onSwipe in util.js;
               app.js wires it, also for 🎙️ lines and the talk page); the phone's back gesture inside a session also goes one question
               back, ✕ leaves.
               Lessons left half-way (v1.13.0): `saveRun` after every answer → State.data.runs[lessonKey]; startLesson continues there
               (`levelRun`; ↺ Start over in the leave sheet). Talks keep `pos`, 🎙️ sets `speakPos`. `levelProgress`/`progressRow` in
               views.js = the two numbers of a level: «N% хийсэн · N% зөв» (the user wants exactly these two, kept clean).
               Listening tiles: tap the gap between words = the next words go in there, drag = move, tap = take out.
js/views.js    screens: home, unit, list, settings; startLesson()
               + viewProfile (#/profile; shown first while State.data.profile.name is empty).
               Profile = name + emoji avatar only; each person uses the app on their OWN phone (progress local + server backup, see cloud.js).
js/rank.js     leaderboard #/rank: Firebase Realtime DB via REST (no SDK), anonymous auth (token in localStorage
               "fge_rank_auth"), sends only name/avatar/xp/weekXp/streak/level; DB rules allow writing /scores/<own uid> only.
               Settings toggle settings.rank (off = own row deleted).
               One row per name (v1.13.1, user's request): `taken()` blocks a used name on the profile screen; of equal names only the row
               with the most XP is shown, and a phone whose row is the lower one deletes it itself in push() (rules let nobody delete
               another's row). `owner` = one-way id from the recovery code: the user's Safari and home-screen copies count as one person.
js/cloud.js    automatic server backup: whole progress as one JSON string at /backups/<sha256("fge-backup:"+code)> in the
               same Firebase DB; secret 12-char recovery code in State.data.cloud.code (Settings shows it; welcome screen and
               Settings can restore from a code). State.save() → Cloud.schedule() (15 s debounce), flush on app hide.
               DB rules: firebase-rules.json (paste into Firebase console → Realtime Database → Rules; live, checked 2026-12-30).
               v1.14.0: the server is the only backup (no files, no export/import on the user's request; Settings shows only the secret
               code). Copies with one code share the record: push() first calls sync() → State.mergeFrom() when another copy wrote
               since our last contact (`cloud.at` = `t` of the record last written/read), so they do not overwrite each other.
js/talks.js    🎧 "Замын яриа" #/talks, #/talks/<id> (from home: everything) and #/talk/<id> (a level of its episode, `Talks.only`: only this
               talk, its questions and its people; no list, no ⏮⏭/auto-next; the next level opens when it ends): player for the dialogue MP3s (one <audio>, Media Session = earphone /
               lock-screen buttons, auto-next, 0.8×/1×), line highlight from marks, hidden transcript + mn, questions, self-rating.
               A talk opens when its episode was opened or has a learned item. +5 XP once per talk per day when played to the end.
js/speak.js    🎙️ "Дуудлага" = «Хэлэх» of a Friends episode (not a level since v1.14.0), #/speak, #/speak/<set key>.
               Sets: u:<unit key> (Friends: listening lines + quotes; Galí: layered, pattern examples, term quotes; lecture: card keys,
               examples; only lines with a clip) and t:<talk id> (lines cut from the talk MP3 by its 'a' marks → WAV blobs).
               Per line: text coloured by stress (stressNodes), «Ингэж хэлнэ» = sayTricks: which words change and how to read them in Mongolian letters, ▶ original (0.75×/1×), 🎙️ MediaRecorder (mic freed after each take; mp4 first on Apple), ▶ own
               recording, 🗣 speech recognition right under it (Web Speech API; result = only the English words, green/red),
               self-rating 😀/🙂/😕 → +2 XP once per line per day, sk.speak++. Recordings stay in memory only.
               v1.13.0 (user's request): opening a line plays the original, stopping a recording plays it; no Mongolian explanations on the
               card (they are on #/speak); ‹ › always at the bottom of the screen, app header hidden (`in-practice`).
               Microphone: iPhone home-screen apps forget the permission; openMic() keeps the stream open (muted) for the visit when the
               phone had to ask, otherwise frees it after each take. Permanent fix = iPhone Settings → Apps → Safari → Microphone → Allow.
               Picture (analyzeSound, drawCompare): loudness hills + pitch dots of the original and the own recording.
               The colours and the picture were removed in v1.10.0 (the user did not understand them) and asked back in v1.11.0 WITH
               explanations. In v1.12.0 the user asked for pronunciation tricks (come and help → come 'n help «камэн хэлп») INSTEAD of the colour
               legend: do not bring the legend back into the line card; the colours are explained on #/speak only.
js/read.js     📖 "Унших" #/read (shelves ☀️ news · 📄 paper · 📘 Galí), #/reader/<id> = level 2 of a text: one sentence per screen (the one before it
               in grey), 🔍 Задлах = chunks in English order with the core in bold, tap = Mongolian of that chunk; 🇲🇳, 🔊 only on tap; then the
               whole text against the clock (words/min) + self-rating, +10 XP once per text per day. Q.choice / Q.chunks / Q.summary.
               Its words are reviewed by their own button on #/read, never in the daily Friends review, and do not use up `newPerDay`.
js/app.js      init, theme, hash router (#/, #/u/<key>, #/list/<key>, #/settings, #/session, #/profile, #/rank, #/rules, #/sounds, #/talks, #/talk/<id>, #/speak)
               #/rules (viewRules in views.js) explains XP/levels/goal/rank; opened by tapping the header level bar.
data/index.json, data/friends/*.json, data/gali/*.json, data/lecture/*.json
scripts/make_icons.py, scripts/make_audio.py (edge-tts clips; requirements.txt)
scripts/check_data.py  validate data vs sources/ (quotes must exist in transcript / book.txt), dup check, fills Friends "time"
scripts/make_say.py    data/say.json {line: [as it sounds, [[words, as they sound, Mongolian letters], …]]} for every quote and talk line, from the
               CMU dictionary + hand tables (REDUCE, WEAK, WORD: fix a bad reading there); also adds a `listening` list (≤ 10 of the episode's
               own quotes, with "from": item id) to Friends files without one. Run after adding episodes/talks; `--show s05e19` = preview.
scripts/build_index.py rebuild data/index.json from data/ folders (keeps "added" dates)
scripts/make_talks.py  data/talks/s*.json → audio/talks/<id>.mp3 + data/talks/index.json (files, durations, marks).
               Joins edge-tts MP3 frames directly (no ffmpeg); per-sentence cache audio/talks/cache/ is gitignored.
audio/clips/*.mp3 + audio/clips.json  natural-voice clip per English text (text -> file); Speech.say() plays
               the clip, built-in TTS only as fallback. Keys = exact text passed to Speech.say() (cleanSpeak for phrases).
sources/       full transcripts / book text — in .gitignore, NEVER commit
```
**After changing any app file, bump `CACHE` in `sw.js`** (e.g. `fge-v2`), or phones keep the old version.
Data files (v1.22.0): `data/index.json` lists a hash of every data file and of `audio/clips.json`; the app asks for `<file>?v=<hash>` and sw.js answers from
the phone (cache `fge-data`, kept across versions, checked by hash; sounds in `fge-clips`). Only the index is refreshed at a start, so new content shows at the
next start. **After any hand edit of a data file run `python scripts/build_index.py`**, or phones never see it (make_audio / make_say / make_talks run it at
their end). Reason: before, every start asked the server about ~90 files = 6–9 s on a slow connection, and every update threw all data and sounds away.

## Item kinds (registry ids must be globally unique and never change — progress is keyed by id)
| kind | from | modes (rotate by answer count) |
|---|---|---|
| friends | Friends phrase | meaning, listen, cloze, reverse, write |
| gali_term | Galí term | meaning, listen, reverse, cloze |
| gali_pattern | Galí academic pattern | cloze, meaning, write |
| layered | Galí layered sentence | layers |
| w2 | derived: `w2:<id>` of every Friends item and layered sentence | w2 (write English from Mongolian) |
| lecture | lecture term | meaning, listen, reverse |
| insight | lecture logic card (question → steps → English key sentence) | explain (self-rated), order (tap steps in order) |
| myth | lecture true/false statement (common mistakes) | truefalse |
| hear | Friends listening line (`listening` in the episode file; every episode) | dictate (hear → rebuild with word tiles or typing → "sounds like" + sound rule) |

## Data schemas
**Talks (🎧 Замын яриа)** `data/talks/s01.json` — the user asked (2026-12-15) for meaningful dialogues to listen to on the go,
made from what they studied. One talk per Friends episode, written by Claude (own story, own characters Tom/Sara/Mia/Ben — never
the Friends characters or plots), 20–25 lines, uses all 27 phrases of the episode marked `*like this*` (shown highlighted, not spoken), ≈ 7–9 min.
`s01.json` was rewritten this way on 2026-12-30 (it had 12 lines / 12 phrases); it ends with Ben getting into Max Hill's band. `s06.json` (2026-12-30) = after
Tom and Mia's engagement: Ben moves into Sara's room, wedding in E24, where Gary proposes to Sara. `s05.json` (S05E19–E23, 2026-12-29) goes on two years later: 22–25 lines
per talk, all 27 phrases of the episode, ≈ 7–9 min; do the same for other 27-item episodes. `s03.json` (S03E16–E25, 2026-12-30) is one
year after S1: Tom + Mia a couple, Sara starts dating her boss Gary, Ben's cat Burrito (E21) ends up with Gary, Ben leaves for L.A. at the end of E25 (so S5 fits); keep new talks in this order. `{season, about_mn, cast:{Name:{voice, mn}}, narrator,
talks:[{id:"t-s01e01", unit:"friends/s01e01", title, title_mn, lines:[[who, en, mn]], questions:[[q, short answer, mn]]}]}`.
MP3 = intro → whole talk → "Did you understand?" 2 questions (4 s to answer) → line by line with a pause to repeat → whole talk
again. Add talks: append to a book `data/talks/sNN.json`, run `python scripts/make_talks.py`, commit the MP3s + index.


**data/index.json** — `{version, units:[{key:"friends/s01e02", type:"friends", file:"data/friends/s01e02.json", label:"S01E02", title, added:"YYYY-MM-DD"}]}`. Order = display order.

**Friends** `data/friends/sXXeYY.json`
```json
{"id":"s01e02","type":"friends","season":1,"episode":2,"title":"The One with ...","title_mn":"...","covers":["s01e03"]?,
 "items":[{"id":"f-s01e02-01","phrase":"hang out","mn":"...","en_simple":"...","tip_mn":"when/how to use it",
   "quote":"one sentence from the episode","quote_mn":"...","in_quote":"exact substring of quote to blank",
   "speaker":"Joey","gender":"m","time":"mm:ss"}]}
```
Optional `"listening":[{"id":"f-s01e02-h01","line":"real short line (3–12 words)","sounds":"How'dja ged through it?",
"rule":"you","tip_mn":"...","mn":"...","speaker","gender","traps":["confusable word"],"time"}]` — 10 per episode = the listening level
(🎧 Сонсож ойлгох). The user knows the words but cannot catch them in fast speech, so pick lines rich in connected speech
(wanna/gonna, did you → didja, t → d, dropped h, linking …). `rule` = one id of `data/sounds.json` (10 sound rules, page #/sounds:
gonna, you, flap, drop, h, link, of, weak, can, coulda). check_data verifies each line is in the transcript and fills `time`;
make_audio voices it. Traps that occur in the line are useless — leave them out.
That hand-written form is Season 1 only. S03, S05–S06 lists (v1.12.0) come from make_say.py: `{"id","from":"<item id>","line","mn","speaker",
"gender","traps","time"}`, no sounds/rule/tip_mn (the app takes them from data/say.json); ids are fixed once written.
12 items per episode, or an extended set of 25–30 (check_data accepts both). On 2026-12-29 the user said 12 is not enough to follow
an episode, so S01, S03E16–E25 and S05E19–S06E24 have 27: items 01–12 are the original phrases, 13–27 are words that help to follow the plot (useful
single words are welcome, not only idioms). Use 27 for new episodes too. All 27 are ONE lesson (the user did not want parts 1/2,
v1.10.0). Lesson key `<unit>:<lv>`, `n` = items asked; old `:p2` keys and 12-item scores are still read by `levelRec` in views.js.
Friends levels (v1.14.0): 1 meaning · 2 context · 3 listening (word tiles) · 4 🚶 talk; an episode without a written talk has three
(S05E01–E18). Below them, under «💪 Өөрөө хэлж, бичиж үзэх» and in their own colours, NOT levels: 🎙️ Хэлэх (lv 6) and ✍️ Бичих (lv 7:
since v1.15.0 Mongolian translation → type the WHOLE sentence, Q.sentence: right from 80 % of the words incl. the phrase, else the user decides; the review and ∞ still use Q.write = only the phrase) = `practice: true` in LEVELS, `unitPractice`, `practiceButtons`.
They never open by themselves. 📺 watch mode was removed from the page (the user may ask for it later). The number shown is the position among the levels it really has (`unitLevels`).
The key in `lessons` (`lv` in LEVELS: 1, 3, 4, 5, 6, 7; 2 = removed "hear → choose") is fixed: never renumber it, progress hangs on it.
`nextLevel`: after Lv1 and Lv2 the third opens by itself, after the third the fourth, … (4 s countdown + «Энд үлдэх»; only a button when that
level is already done). Nothing is locked: every level can also be opened by hand.
`in_quote` must occur in `quote` (case-insensitive). `covers` (optional) = later episode codes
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

**Lecture** `data/lecture/<course>_l<nn><part>.json` (e.g. `macro2_l01a_1.json`), from the user's own lecture notes PDF
(Notes_*.pdf in the course's Notes folder on the user's Google Drive — ask for the path; keep it out of this public repo). One unit = one part of a lecture (≈ 10–20 notes pages).
```json
{"id":"macro2_l01a_1","type":"lecture","course":"Macro II","label":"L1a · I","order":1,"title":"English title",
 "title_mn":"...","source":"Notes_... · §1–18, слайд 1–29",
 "items":[{"id":"l-m2l1a1-t01","term":"English term","mn":"...","explain_mn":"...","example":"own English sentence","ref":"§2 · слайд 5"}],
 "cards":[{"id":"l-m2l1a1-c01","q":"Mongolian question (why/how)","steps":["logic step 1","…","conclusion"],
   "formula":"optional plain-text formula","key":"one English takeaway sentence","key_mn":"...","ref":"§4 · слайд 9"}],
 "myths":[{"id":"l-m2l1a1-m01","claim":"Mongolian statement","truth":false,"why":"...","ref":"§37"}]}
```
10–12 terms (not already in the bank — check_data flags duplicates with Galí), 12–16 cards (2–5 steps each, causal
order so the order game works; `key` without brackets or a lone X/Y — it is spoken), 8–10 myths (mostly from the notes'
"Түгээмэл алдаа", a few true ones). Write everything in your own short words; never paste long passages from the notes or slides.
Levels: Lv1 terms (meaning) · Lv2 cards (explain) · Lv3 order + true/false. Audio: term, example, key (Ava).

**Reading texts (📖 Унших, v1.17.0)** `data/read/<n|p|g><nn>.json`, unit key `read/n01`, 4–9 sentences, 80–170 words:
```json
{"id":"n01","type":"read","shelf":"news|paper|gali","order":1,"level":1,"title","title_mn","source","url"?,"book"?,"intro_mn":"what to notice",
 "sents":[{"c":[["chunk","mn",1]],"mn":"whole sentence","p":1,"page":4}],
 "words":[{"id":"r-n01-w01","phrase","mn","en_simple","in_quote","s":0}],
 "questions":[{"id":"r-n01-q01","q","q_mn","opts":["the right one FIRST", "…3 more"],"why_mn","s":0}],
 "build":[2,4,7],"type_words":[1,5,6],"summary":{"ask_mn","use":["word"],"model","model_mn"}}
```
`1` in a chunk = core (who + did what); chunks joined by a space = the sentence; `p` = new paragraph; `page` = real Galí sentence (📘); `s`, `build`,
`type_words` count from 0. 8 words, 5 questions (at least one about a linking word or what “this/that/which” refers to, one inference), 3 + 3 + 1 writing tasks.
Copyright: whole real texts only from the public domain (federalreserve.gov: statements, Beige Book, FEDS Notes; name the source, link it). Never paste
newspaper articles or journal papers. Galí = own easy sentences + 2–3 short quotes. Real texts are checked word for word against `sources/read/<id>.txt`
(gitignored; save the page text there first). Never write invented news: an invented example must say so.
🎓 shelf `lecture` (v1.18.0, ids m11–m14 = Macro I L1–L4, m21–m23 = Macro II L1–L3): from the user's own Final PDFs, own easy sentences in the order of
the lecture's argument. Extra fields: `f` on a sentence = its formula in plain Unicode (the user understands through formulas; use the PDF's notation), and
`"chain":{"q","steps":[3–5 causal steps],"key","key_mn"}` = the last task of level 3 (Q.order). `book` = PDF pages to read next. No teacher's name, no Drive path.
Sticky = «хөшүүн» here too. Add deeper texts per lecture with new ids (m15 …), one topic of the PDF each.
📄 shelf `paper` since v1.19.0: only Aruoba & Drechsel, NBER w32417 (p11–p23), because the user must present it: 11 parts = the whole paper in its own order,
p22 = questions the audience may ask, p23 = the talk (`"speak":1` → 🎙️ card, one line per sentence; no `say.json` entry: Lemme/ta is wrong for a formal talk).
The paper is copyrighted: own easy sentences + one short real sentence per part at most. Fields: `src` = name of the original in `sources/read/` shared by the
parts, `link` = its page, `page` = PDF page (check_data: the quote must stand on that page), `book` = PDF pages to read next, `chain` too.
p01–p03 are off the shelf (`READ_OFF` in read.js); their files and progress stay.
**Full text, word for word (v1.20.0, user's rule: the paper itself must be read, not only an easy version).** The repo and site are public, so a copyrighted text
NEVER goes into the repo: it is a private file `<id>-friends-fun.json` (gitignored) that the user opens once per device in the app (`#/full`, file picker);
it is kept in IndexedDB `fge_private` (`FullText` in read.js) and never sent anywhere. State holds only positions (`reads['w32417-NN']`), no text.
**v1.21.0 (user's rule: the whole paper in the SAME structure as the news):** every part of the private file is a normal unit `read/w32417-NN` with the four levels.
Format v2: `{"app":"friends-fun-text","v":2,"id","title","title_mn","by","source","link","parts":[…],"gloss":{},"figs":{"f5":{"name","mn","src":"data:image/png;base64,…"}}}`;
a part = the fields of a normal text (`words` 8 · `questions` 5 · `build` 3 · `type_words` 3 · `summary` · `intro_mn` · `title_mn`, ids `r-wNN-wMM` / `r-wNN-qMM`) +
`units` (its easy parts) + `sents:[{"c":[[en,mn,1?]],"mn","page","p","h","k","fig":["f5"]}]`. The chunks joined together = the original sentence letter for letter.
`h` = section heading before the sentence, `k` = "fn" / "note", `fig` = figures shown under the sentence (`mn` = how to read it, tap = zoom). Never rename part ids.
`FullText.use()` registers the units at start and after import; a v1 file is refused ("old"); `load()` waits at most 3 s for the phone's storage.
Own words/phrases and model summaries of the private file (never its sentences) are in `data/extra_clips.json` so that make_audio gives them neural clips.
Paper shelf = only the full parts. Easy versions p11–p21 (`READ_EASY`) open from the page of the part they go with; p22 (audience questions) and p23 (the talk) are
in `READ_OFF`: the user wants to do the presentation later ("дараа нь харъя") → take them out of `READ_OFF` when asked.
📘 Galí texts (g…) are hidden too since v1.21.0 (`HIDDEN_READ`), for now; files and progress stay.
🎓 lectures are hidden since v1.20.0 (`HIDDEN_READ` in store.js + no shelf in read.js), at the user's request; files and progress stay. 📖 Унших is the last section on home.
**"Унших нэм: [сэдэв / линк]"** → text → JSON → check_data → build_index → make_audio → commit & push.

## Content commands (the user says these in Mongolian)
The app has pickers for every Friends episode (S1–S10, 236; `FRIENDS_SEASONS` in views.js) and every Galí
section (`data/gali/toc.json`). Tapping a unit that has no data shows the exact command to copy, e.g.
"Friends S05E10 нэм" or "Galí Ch2.2 нэм". Unit keys: `friends/s05e10`, `gali/ch02_s2` (file `data/gali/ch02_s2.json`).
If `sources/friends/sXXeYY.txt` is missing, fetch a public transcript into `sources/friends/` (gitignored) yourself.

- **"Friends S01E02 нэм"** → read `sources/friends/s01e02.txt` (or `.srt` for timestamps) → choose 27 items (12 key phrases first, then 15 words that help to follow the episode) →
  write `data/friends/s01e02.json` → `python scripts/make_say.py` → `python scripts/check_data.py s01e02` → `python scripts/build_index.py` →
  `python scripts/make_audio.py` → commit & push.
- **"Galí Ch1.2 нэм"** → read that section from `sources/gali/` (book PDF page = book page + 14) →
  10 terms, 5 patterns, 3 layered sentences → JSON → check_data → build_index → make_audio → commit & push.
- **"Лекц нэм: [файл]"** → read the notes PDF (pypdf → text in the scratchpad) → one JSON per lecture part →
  check_data → build_index → make_audio → commit & push. Lecture JSON goes to a public repo: summaries only.
- **"Долоо хоногийн багц"** → the next 5 episodes + the next 2 Galí sections in one go.

Selection rules:
- Friends: the most frequent, conversation-useful phrases, phrasal verbs, common expressions — not single words.
- Galí: the terms most important for understanding; long, structurally rich key sentences for layering.
- Mongolian must be natural and clear (not word-for-word).
- **No duplicates**: before adding, check every existing data file; skip a phrase/term already in the bank.
- **Copyright**: JSON holds only short quotes (one sentence each). Never commit full transcripts or long book passages.
- Validate JSON (`python -m json.tool file`) and check `in_quote`/`blank` occur in their sentence.

## Progress state (localStorage "fge_v1")
`{reads:{<text id>:{pos,runs:[[date,wpm,rating]],text,day}}, settings:{theme,goalXp,reviewMax,newPerDay,sound,rank,autoplay,talkRate,speakRate}, cloud:{code,at}, talks, talkLast, speak:{lineKey:{r,best,n,day}}, speakPos:{set:i}, speakLast:'<set>|<i>', runs:{"<unit>:<lv>":{i,q,bad,asked,ok,n,xp,max}}, xp, items:{id:{s,due,n,ok,bad,added,last}}, days:{date:{xp,newN,writeN,sk:{listen,speak,read,write},goal,rev}}, lessons:{"<unit>:<lv>":{best,done,date,n}}, fav, layered, couple, listenLevel, writings}`.
Add new fields with defaults in `defaultState()` — `State.merge` fills them for old saves. Never rename item ids.
Adding content never deletes progress (it is keyed by item id). Safety: `fge_v1_prev` = copy from the first save of
each day, used if the main save is unreadable; `navigator.storage.persist()`; automatic server backup with a recovery code (cloud.js);
home shows a nudge when the progress has not reached the server for 7 days. There is no "delete all progress" button (removed on the user's request).
Progress is per origin: if the GitHub username (URL) changes, the user must restore with the secret code on the new URL.

## Daily review and goal (v1.14.0)
Home once said 132 (every due item of every episode + 15 new, no limit) and the user did not understand it. Now: at most
`settings.reviewMax` (30) words a day in rounds of 15, only from `REVIEW_SCOPE` in srs.js (all of S01, S03E16–E25, S05E21–E24 and all of S06 since v1.16.0, the user's request), in random
order: due words first, new ones if there is room (`newPerDay`). `days[..].rev` = words done today; the home button shows done/total.
Items outside the scope keep their dates. Goal = `settings.goalXp` (default 100, set in Settings; `Game.goalXp()`)
XP a day = streak +1. The goal card is the first card on home, title on one line, no explanation text (user's request, v1.15.0); #/rules explains it.

## Testing
Hashes are of the LF files that GitHub serves; the working copy may have CRLF, then the local server's files never match and starts look slow (4 s). For speed tests
serve a copy with LF line endings. Test with a server that delays each request (~400 ms): DevTools throttling does not reach the service worker.
`python -m http.server 8765` in this folder, open http://127.0.0.1:8765/. Check: no console errors,
progress survives reload, iPhone viewport (390×844), dark mode.

## Stages
- [x] Stage 1: base, PWA, item bank, SRS, home, Friends Lv1–3, Galí Lv1–3, XP/streak/goal, export/import, S01E01 + Galí 1.1
- [x] Natural-voice clips (make_audio.py, per-character voices) — pulled forward from stage 2 at the user's request
- [x] Episode/section pickers; content: Friends S01E01 + all of S05 and S06; Galí all 34 sections (ch1–9)
- [x] Friends Lv4 listening (connected speech, 10 sound rules) for Season 1 — the user asked for Friends only, S1 first
- [x] 🎧 Замын яриа (v1.7.0): 24 dialogue MP3s for Season 1, player with lock-screen controls — trial, the user may ask for changes
- [x] 🎙️ Дуудлага (v1.8.0): record & compare with the original, rhythm/intonation picture, optional speech recognition — line keys = item id or `<talk id>#<i>`
- [x] Extended vocabulary (v1.9.0): 27 items per episode for S05E19–S06E24 + two-part lessons (S01 followed in v1.16.0)
- [x] v1.10.0 (user's list of 2026-12-29): answers low / explanation on top, swipe back, no Lv2, no parts, talks = Lv5, speaking = Lv6,
      simpler 🎙️, home without "Өнөөдрийн бичих" (daily goal = 50 XP only), Galí + lectures hidden, 5 talks for S05E19–E23
- [x] v1.11.0 (2026-12-29): levels numbered without gaps, next level opens by itself, word fixed right above the answers, 🎙️ colours +
      picture back with explanations, #/talk/<id> shows only its own episode
- [x] v1.12.0 (2026-12-29): listening level for every episode (= 5 levels), Lv1 only the word, Lv2 «🇲🇳 translation» under the sentence,
      pronunciation tricks in Mongolian letters instead of the colour legend; home = review, goal, Friends, then ∞ · 🎧 · 🎙️
- [x] S03E16–E20 (2026-12-30): 27 items, listening lines and one talk per episode, like S05E19–E23; content only, no app change (still v1.12.0)
- [x] S03E21–E25 (2026-12-30): the same full set, so S03 is done from E16 to its end; S03E01–E15 not made. Content only (still v1.12.0)
- [x] v1.13.0 (2026-12-30, user's list of 8): episode picker above the recent episodes, insert/drag words in the listening level, the line is
      read once more after a right answer, every level goes on where it was left + two numbers, compact 🎙️ card with autoplay
- [x] v1.13.1 (2026-12-30): unique names in the rank; fix: automatic backup and score upload after answers never ran (`window.Cloud` /
      `window.Rank` are undefined for top-level `const` — never test globals that way)
- [x] v1.14.0 (2026-12-30): Settings = only the secret code (no files / export / import), copies with one code are merged, 🎙️ Хэлэх + new
      ✍️ Бичих under their own title, watch mode removed, daily review = 30 a day from S03E16–E25, goal/streak explained
- [x] v1.15.0 (2026-12-30): daily goal adjustable (default 100 XP) and first on home, ✍️ Бичих = the whole sentence
- [x] v1.15.1 (2026-12-30): daily review also from S05E21–E24
- [x] v1.16.0 (2026-12-30): S01 (27 items, long talks) and S06 (talks) brought to the full set of S03E16–E25; both in the daily review.
      Only S05E01–E18 still has 12 items and no talks; S03E01–E15 and S02, S04 are not made
- [x] v1.17.0 (2026-12-30): 📖 Унших, first version: 3 news, 3 paper, 3 Galí texts; reading + writing in one path of 4 levels
- [x] v1.18.0 (2026-12-30): 🎓 lecture shelf in 📖 Унших: 7 texts (one per Macro I/II lecture) with formulas and a logic-chain task
- [x] v1.19.0 (2026-12-30): 📄 shelf = one whole paper (NBER w32417) in 13 parts with logic chains, audience questions and a spoken talk
- [x] v1.20.0 (2026-12-31): the same paper word for word from a private file (26 parts, 693 sentences + translation), lectures hidden, 📖 last on home
- [x] v1.21.0 (2026-12-31): the whole paper in the news structure (26 parts × 4 levels, chunks, 19 figures/tables), presentation parts and Galí texts hidden for now
- [x] v1.22.0 (2026-12-31, the user: the app hangs, some words/sentences stay silent, Lv1 lacks words that Lv2 explains): start from the phone's own copy;
      `Speech` = recording first (kept ready, at most 60 in memory), phone voice only as a fallback (short pieces, retry, message when silent);
      Lv1 of a paper part = every word Lv2 underlines (`FullText.addWords`: ids `r-w32417-g-<word>`, one item for all parts and forms, progress counted by
      words = `allWords` in views.js, the 8 key words stay first in `itemIds`); private sound file `w32417-audio-friends-fun.bin` for the paper's sentences
      (`scripts/make_pack.py`, IndexedDB store `audio`, never in the repo). The page no longer redraws when the user comes back to the app on the same day,
      and a new version reloads only at home
- [ ] Stage 2: earphone-mode episode MP3s (+ mn-MN-YesuiNeural), earphone mode + Media Session, dictation, listening levels L1–L4, Friends Lv4 + 🎙 recording (IndexedDB), 📺 watch mode
- [x] Lecture section (pulled forward from stage 3): Macro II L1a parts I–II (terms, logic cards, true/false); backup file + auto-recovery
- [ ] Stage 3: W1–W5, "Миний бичвэрүүд", 4-skill panel + charts, Sunday test, finalize this file
