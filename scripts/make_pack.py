"""Recordings for a private paper file (📄 Унших): one sound file that the user opens once in the app.

Usage:  python scripts/make_pack.py <texts.json> <cache folder> <out file>
        texts.json = {"pack": ["text", …]}: everything of the private file that the app can speak and audio/clips.json does not have
Format: 'FFAUDIO1' · uint32 (little endian) length of the list · [[text, bytes], …] as JSON · the mp3s (see FullText.openSounds in js/read.js).

The texts and sounds of a paper under copyright never go into the repo: keep all three paths outside it.
"""
import asyncio
import json
import struct
import sys
from pathlib import Path

import edge_tts

from make_audio import ROOT, VOICE_BOOK, clip_name


def cut(text, path):
    """Missing, or shorter than anybody can say the text (48 kbit/s, 30 letters a second): the download stopped half-way."""
    return not path.exists() or path.stat().st_size < max(1000, len(text) * 200)


async def make(text, path, sem):
    async with sem:
        for attempt in range(4):
            try:
                await edge_tts.Communicate(text, VOICE_BOOK).save(str(path))
                return
            except Exception as e:  # network hiccup: retry
                if attempt == 3:
                    print("  FAILED:", text[:60], e)
                path.unlink(missing_ok=True)
                await asyncio.sleep(2 * (attempt + 1))


async def main(texts, cache: Path, out: Path):
    if ROOT in out.resolve().parents or ROOT in cache.resolve().parents:
        sys.exit("keep private sounds outside the public repo")
    cache.mkdir(parents=True, exist_ok=True)
    paths = {t: cache / clip_name(t, VOICE_BOOK) for t in texts}
    sem = asyncio.Semaphore(8)
    todo = [(t, p) for t, p in paths.items() if cut(t, p)]
    print(len(texts), "texts,", len(todo), "to make", flush=True)
    await asyncio.gather(*(make(t, p, sem) for t, p in todo))
    missing = [t for t, p in paths.items() if cut(t, p)]
    if missing:
        sys.exit(f"{len(missing)} sounds are missing, run it again")
    data = [(t, p.read_bytes()) for t, p in paths.items()]
    head = json.dumps([[t, len(b)] for t, b in data], ensure_ascii=False).encode("utf-8")
    with out.open("wb") as f:
        f.write(b"FFAUDIO1" + struct.pack("<I", len(head)) + head)
        for _, b in data:
            f.write(b)
    print(out.name, round(out.stat().st_size / 1e6, 1), "MB")


if __name__ == "__main__":
    asyncio.run(main(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["pack"], Path(sys.argv[2]), Path(sys.argv[3])))
