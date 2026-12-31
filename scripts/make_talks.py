"""Build the "Замын яриа" (on-the-go dialogue) MP3s from data/talks/*.json.

Usage:   python scripts/make_talks.py            (only talks whose MP3 is missing or whose text changed)
         python scripts/make_talks.py --force    (rebuild all)
Needs:   edge-tts (requirements.txt), internet. No ffmpeg: edge-tts MP3 frames are joined directly.

One talk = one MP3, built in four parts so it works with the screen locked:
  a) the whole dialogue at natural speed
  q) "Did you understand?" questions, a pause to answer, then the answer
  r) line by line, each line followed by a pause to say it yourself
  b) the whole dialogue again
Output: audio/talks/<talk id>.mp3 and data/talks/index.json (network-first in sw.js, so new talks show at once)
  {"files": ["data/talks/s01.json"], "audio": {id: {"file", "dur", "hash", "marks": [[seconds, part, index], ...]}}}
  part = intro | a | q | r | b | end; index = line (a, r, b) or question (q) number, -1 = narrator.
The app uses the marks to highlight the line being spoken.
Per-sentence clips are cached in audio/talks/cache/ (gitignored).
"""
import asyncio
import hashlib
import json
import re
import sys
from pathlib import Path

import build_index
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "audio" / "talks"
CACHE = OUT / "cache"
FRAME_SEC = 576 / 24000                     # edge-tts: MPEG-2 Layer III, 24 kHz, 48 kbit/s, mono, CBR
HEADER = bytes.fromhex("fff364c4")         # the frame header edge-tts writes (no padding)
SILENT = HEADER + bytes(140)               # side info all zero = no audio data = digital silence (144-byte frame)
NUMBERS = ["one", "two", "three", "four", "five"]


def frames(data: bytes):
    """Split an edge-tts MP3 into frames (checks the stream format)."""
    out, i = [], 0
    while i + 4 <= len(data):
        if data[i:i + 3] != HEADER[:3] or data[i + 3] & 0xC0 != 0xC0:
            raise ValueError("unexpected MP3 frame at byte %d" % i)
        size = 144 + ((data[i + 2] >> 1) & 1)
        out.append(data[i:i + size])
        i += size
    return out


def silence(sec: float):
    return [SILENT] * max(1, round(sec / FRAME_SEC))


def speakable(s: str) -> str:
    return re.sub(r"\s+", " ", s.replace("*", "")).strip()


async def clip(text: str, voice: str, sem) -> list:
    name = hashlib.sha1((voice + "|" + text).encode("utf-8")).hexdigest()[:14] + ".mp3"
    path = CACHE / name
    if not path.exists() or path.stat().st_size == 0:
        async with sem:
            for attempt in range(4):
                try:
                    part = path.with_suffix(".part")     # a broken download must not look like a finished clip
                    await edge_tts.Communicate(text, voice).save(str(part))
                    part.replace(path)
                    break
                except Exception as e:      # network hiccup: retry
                    if attempt == 3:
                        raise RuntimeError("TTS failed: " + text[:60]) from e
                    await asyncio.sleep(2 + attempt * 2)
    return frames(path.read_bytes())


async def build(talk: dict, n: int, book: dict, sem) -> dict:
    cast, narr = book["cast"], book["narrator"]
    lines = [(who, speakable(en)) for who, en, _mn in talk["lines"]]
    qs = talk["questions"]
    # fetch every sentence once (in parallel)
    intro = "Conversation %s. %s." % (n, talk["title"])
    narr_texts = [intro, "Listen.", "Did you understand?", "Now, line by line. Say each line after you hear it.",
                  "One more time. The whole conversation.", "Well done."]
    narr_texts += ["Question %s. %s" % (NUMBERS[i], q[0]) for i, q in enumerate(qs)] + [q[1] for q in qs]
    jobs = {("n", t): clip(t, narr, sem) for t in narr_texts}
    for who, en in lines:
        jobs[(who, en)] = clip(en, cast[who]["voice"], sem)
    keys = list(jobs)
    got = dict(zip(keys, await asyncio.gather(*jobs.values())))

    out, marks = [], []
    t = lambda: round(len(out) * FRAME_SEC, 2)

    def add(fr, part, idx, gap):
        marks.append([t(), part, idx])
        out.extend(fr)
        out.extend(silence(gap))

    add(got[("n", intro)], "intro", -1, 0.5)
    add(got[("n", "Listen.")], "intro", -1, 0.9)
    for i, (who, en) in enumerate(lines):
        add(got[(who, en)], "a", i, 0.45)
    out.extend(silence(0.8))
    add(got[("n", "Did you understand?")], "q", -1, 0.6)
    for i, q in enumerate(qs):
        add(got[("n", "Question %s. %s" % (NUMBERS[i], q[0]))], "q", i, 4.0)   # time to answer
        add(got[("n", q[1])], "q", i, 1.0)
    add(got[("n", "Now, line by line. Say each line after you hear it.")], "r", -1, 0.9)
    for i, (who, en) in enumerate(lines):
        fr = got[(who, en)]
        add(fr, "r", i, len(fr) * FRAME_SEC * 1.1 + 0.8)                      # time to repeat
    add(got[("n", "One more time. The whole conversation.")], "b", -1, 0.9)
    for i, (who, en) in enumerate(lines):
        add(got[(who, en)], "b", i, 0.45)
    out.extend(silence(0.6))
    add(got[("n", "Well done.")], "end", -1, 0.8)

    (OUT / (talk["id"] + ".mp3")).write_bytes(b"".join(out))
    return {"file": "audio/talks/" + talk["id"] + ".mp3", "dur": t(), "marks": marks}


def talk_hash(talk, book):
    src = json.dumps([talk["title"], talk["lines"], talk["questions"], book["cast"], book["narrator"], 2], ensure_ascii=False)
    return hashlib.sha1(src.encode("utf-8")).hexdigest()[:12]


async def main(force: bool):
    CACHE.mkdir(parents=True, exist_ok=True)
    idx_path = ROOT / "data" / "talks" / "index.json"
    index = json.loads(idx_path.read_text(encoding="utf-8")).get("audio", {}) if idx_path.exists() else {}
    files = []
    sem = asyncio.Semaphore(4)
    seen = set()
    for f in sorted((ROOT / "data" / "talks").glob("s*.json")):
        files.append("data/talks/" + f.name)
        book = json.loads(f.read_text(encoding="utf-8"))
        for n, talk in enumerate(book["talks"], 1):
            seen.add(talk["id"])
            h = talk_hash(talk, book)
            mp3 = OUT / (talk["id"] + ".mp3")
            if not force and index.get(talk["id"], {}).get("hash") == h and mp3.exists():
                continue
            rec = await build(talk, n, book, sem)
            rec["hash"] = h
            index[talk["id"]] = rec
            print("%s  %d:%02d" % (talk["id"], rec["dur"] // 60, rec["dur"] % 60))
    for k in list(index):
        if k not in seen:
            index.pop(k)
            (OUT / (k + ".mp3")).unlink(missing_ok=True)
    idx_path.write_text(json.dumps({"files": files, "audio": index}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("index:", len(index), "talks")


if __name__ == "__main__":
    asyncio.run(main("--force" in sys.argv))
    build_index.main()      # new hashes, or phones keep the old files
