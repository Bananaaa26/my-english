"""Generate natural-voice MP3 clips for every English text the app can speak.

Usage:   python scripts/make_audio.py            (only missing clips)
         python scripts/make_audio.py --force    (re-create all)
Needs:   pip install -r requirements.txt   (edge-tts; needs internet)

Output:  audio/clips/<hash>.mp3  +  audio/clips.json  {text: "audio/clips/<hash>.mp3"}
The app looks a text up in clips.json; texts without a clip fall back to the
browser's built-in voice. The text keys must match what the app passes to
Speech.say(), so clean_speak() mirrors cleanSpeak() in js/session.js.

Voices: each main Friends character has a fixed voice (CHARACTER below), other
speakers by gender; Galí and lectures use Ava.
(Stage 2 adds earphone-mode episode files with Mongolian: mn-MN-YesuiNeural.)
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
CLIPS = ROOT / "audio" / "clips"
MANIFEST = ROOT / "audio" / "clips.json"
VOICE_F = "en-US-MichelleNeural"      # other women
VOICE_M = "en-US-ChristopherNeural"   # other men
VOICE_BOOK = "en-US-AvaNeural"        # Galí and lectures (clear narrator)
# one fixed voice per main character (generic neural voices, not imitations of the actors)
CHARACTER = {
    "ross": "en-US-GuyNeural", "joey": "en-US-AndrewNeural", "chandler": "en-US-BrianNeural",
    "monica": "en-US-JennyNeural", "rachel": "en-US-AriaNeural", "phoebe": "en-US-EmmaNeural",
}


def friends_voice(x):
    return CHARACTER.get(x.get("speaker", "").strip().lower()) or (VOICE_M if x.get("gender") == "m" else VOICE_F)


def clean_speak(s: str) -> str:
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"\.\.\.|…", " ", s)
    s = re.sub(r"\b[XY]\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def clip_name(text: str, voice: str) -> str:
    return hashlib.sha1((voice + "|" + text).encode("utf-8")).hexdigest()[:12] + ".mp3"


def collect():
    """Return {text: voice} for all content listed in data/index.json."""
    index = json.loads((ROOT / "data" / "index.json").read_text(encoding="utf-8"))
    texts = {}

    def add(text, voice=VOICE_BOOK):
        text = (text or "").strip()
        if text and text not in texts:
            texts[text] = voice

    for u in index["units"]:
        d = json.loads((ROOT / u["file"]).read_text(encoding="utf-8"))
        if u["type"] == "friends":
            for x in d["items"]:
                v = friends_voice(x)
                add(clean_speak(x["phrase"]), v)
                add(x["quote"], v)
            for x in d.get("listening", []):      # Lv4 listening lines (also the examples in data/sounds.json)
                add(x["line"], friends_voice(x))
        elif u["type"] == "gali":
            for x in d.get("terms", []):
                add(clean_speak(x["term"]))
                add(x["quote"])
            for x in d.get("patterns", []):
                add(clean_speak(x["pattern"]))
                add(x["example"])
            for x in d.get("layered", []):
                add(x["full"])
                for layer in x["layers"]:
                    add(layer["en"])
        elif u["type"] == "lecture":
            for x in d.get("items", []):
                add(clean_speak(x["term"]))
                add(x.get("example"))
            for x in d.get("cards", []):
                add(x["key"])
        elif u["type"] == "read":
            for x in d["words"]:
                add(clean_speak(x["phrase"]))
            for x in d["sents"]:
                add(" ".join(c[0] for c in x["c"]))
            add(d["summary"]["model"])
            add(d.get("chain", {}).get("key"))
    # words and model answers (own text) of the private paper file; its sentences are never listed here
    for t in json.loads((ROOT / "data" / "extra_clips.json").read_text(encoding="utf-8")):
        add(clean_speak(t) if len(t.split()) < 9 else t)
    return texts


async def make(text, voice, path, sem):
    async with sem:
        for attempt in range(3):
            try:
                await edge_tts.Communicate(text, voice).save(str(path))
                return
            except Exception as e:  # network hiccup: retry
                if attempt == 2:
                    print("  FAILED:", text[:60], e)
                await asyncio.sleep(2)


async def main(force: bool):
    CLIPS.mkdir(parents=True, exist_ok=True)
    texts = collect()
    manifest, jobs = {}, []
    sem = asyncio.Semaphore(4)
    for text, voice in texts.items():
        name = clip_name(text, voice)
        path = CLIPS / name
        manifest[text] = "audio/clips/" + name
        if force or not path.exists() or path.stat().st_size == 0:
            jobs.append(make(text, voice, path, sem))
    print(f"{len(texts)} texts, {len(jobs)} clips to create")
    await asyncio.gather(*jobs)
    manifest = {t: f for t, f in manifest.items() if (ROOT / f).exists() and (ROOT / f).stat().st_size > 0}
    # remove clips no longer used
    used = {Path(f).name for f in manifest.values()}
    for p in CLIPS.glob("*.mp3"):
        if p.name not in used:
            p.unlink()
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"manifest: {len(manifest)} clips -> {MANIFEST.relative_to(ROOT)}")


if __name__ == "__main__":
    asyncio.run(main("--force" in sys.argv))
    build_index.main()      # new hashes, or phones keep the old files
