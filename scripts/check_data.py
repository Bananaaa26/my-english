"""Validate content files and fill approximate times.

Usage:  python scripts/check_data.py            (check all, write times)
        python scripts/check_data.py s05e10     (only files whose name contains this)

Checks
- JSON shape, unique ids, in_quote / blank occur in their sentence, last layer == full
- every Friends quote occurs in sources/friends/<episode>.txt, every Galí quote / full
  sentence occurs in sources/gali/book.txt (letters+digits only; "…" splits fragments)
- duplicate Friends phrases / Galí terms across files
Fills  Friends "time" with "≈mm:ss" estimated from the quote's position in the transcript.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "sources"
EP_MIN = 22.0                                   # minutes per episode (approx.)
problems = []


def norm(s: str) -> str:
    s = s.lower().replace("ﬁ", "fi").replace("ﬂ", "fl").replace("ﬀ", "ff").replace("ﬃ", "ffi")
    return re.sub(r"[^a-z0-9]", "", s)


def fragments(q: str):
    return [norm(f) for f in re.split(r"…|\.\.\.", q) if len(norm(f)) >= 6]


def find(text_n: str, quote: str, start=0):
    """Position of the quote (all fragments in order) in normalised text, or -1.
    Falls back to 5-word chunks with small gaps (page breaks, running heads, footnotes)."""
    i = find_exact(text_n, quote, start)
    if i >= 0:
        return i
    words = re.findall(r"[A-Za-z0-9]+", quote.replace("ﬁ", "fi").replace("ﬂ", "fl"))
    chunks = [norm("".join(words[k:k + 5])) for k in range(0, len(words), 5)]
    pos, first = start, -1
    for c in chunks:
        j = text_n.find(c, pos)
        if j < 0 or (first >= 0 and j - pos > 3000):
            return -1
        if first < 0:
            first = j
        pos = j + len(c)
    return first


def find_exact(text_n: str, quote: str, start=0):
    pos, first = start, -1
    for f in fragments(quote):
        i = text_n.find(f, pos)
        if i < 0:
            return -1
        if first < 0:
            first = i
        pos = i + len(f)
    return first


def phrase_key(p: str) -> str:
    return norm(re.sub(r"\([^)]*\)|\.\.\.|…", " ", p))


def mmss(minutes: float) -> str:
    m = max(0.0, minutes)
    return "≈%02d:%02d" % (int(m), int(round((m - int(m)) * 60)) % 60)


def check_friends(path, d, seen):
    eid = d["id"]
    tfile = next((p for p in [SRC / "friends" / f"{eid}.txt"] + sorted((SRC / "friends").glob(f"{eid}-*.txt")) if p.exists()), None)
    tn = norm(tfile.read_text(encoding="utf-8")) if tfile else None
    if not tn:
        problems.append(f"{path.name}: no transcript in sources/friends/")
    covers = d.get("covers") or []
    n = len(d["items"])                             # 12 = basic set, 25–30 = extended set (see CLAUDE.md)
    if n != 12 and not 25 <= n <= 30:
        problems.append(f"{path.name}: {n} items (want 12 or 25–30)")
    for x in d["items"]:
        for k in ("id", "phrase", "mn", "en_simple", "quote", "quote_mn", "in_quote", "speaker", "gender"):
            if not x.get(k):
                problems.append(f"{x.get('id')}: missing {k}")
        if x["in_quote"].lower() not in x["quote"].lower():
            problems.append(f"{x['id']}: in_quote not in quote")
        key = phrase_key(x["phrase"])
        if key in seen and seen[key] != x["id"]:
            problems.append(f"{x['id']}: duplicate phrase '{x['phrase']}' (also {seen[key]})")
        seen.setdefault(key, x["id"])
        if tn:
            i = find(tn, x["quote"])
            if i < 0:
                problems.append(f"{x['id']}: quote not found in transcript: {x['quote'][:70]}")
            elif not x.get("time") or str(x["time"]).startswith("≈") or "≈" in str(x["time"]):
                frac = i / len(tn)
                if covers and frac >= 0.5:
                    x["time"] = "E%s %s" % (covers[0][-2:], mmss((frac - 0.5) * 2 * EP_MIN))
                elif covers:
                    x["time"] = mmss(frac * 2 * EP_MIN)
                else:
                    x["time"] = mmss(frac * EP_MIN)
    check_listening(path, d, tn, covers)


SOUND_RULES = {"gonna", "you", "flap", "drop", "h", "link", "of", "weak", "can", "coulda"}   # data/sounds.json


SAY = json.loads((ROOT / "data" / "say.json").read_text(encoding="utf-8")) if (ROOT / "data" / "say.json").exists() else {}


def check_listening(path, d, tn, covers):
    """Listening lines: one short real line from the episode, how it sounds, the sound rule.
    Lines with "from" were taken from the episode's quotes by make_say.py: their sounds are in data/say.json."""
    quotes = {x["id"]: x["quote"] for x in d["items"]}
    for x in d.get("listening", []):
        auto = "from" in x
        for k in ("id", "line", "mn", "speaker", "gender") + (() if auto else ("sounds", "rule", "tip_mn")):
            if not x.get(k):
                problems.append(f"{x.get('id')}: missing {k}")
        if auto and quotes.get(x["from"]) != x["line"]:
            problems.append(f"{x['id']}: line differs from the quote of {x['from']}")
        if auto and x["line"] not in SAY:
            problems.append(f"{x['id']}: not in data/say.json (run make_say.py)")
        if not auto and x.get("rule") not in SOUND_RULES:
            problems.append(f"{x['id']}: unknown rule {x.get('rule')}")
        n = len(re.findall(r"[A-Za-z']+", x["line"]))
        if not 3 <= n <= (15 if auto else 12):
            problems.append(f"{x['id']}: line has {n} words (want 3–12)")
        if tn:
            i = find(tn, x["line"])
            if i < 0:
                problems.append(f"{x['id']}: line not found in transcript: {x['line'][:70]}")
            else:
                frac = i / len(tn)
                x["time"] = ("E%s %s" % (covers[0][-2:], mmss((frac - 0.5) * 2 * EP_MIN)) if covers and frac >= 0.5
                             else mmss(frac * (2 if covers else 1) * EP_MIN))


def check_gali(path, d, seen, book_n):
    ids = set()
    for x in d.get("terms", []):
        if x["in_quote"].lower() not in x["quote"].lower():
            problems.append(f"{x['id']}: in_quote not in quote")
        key = norm(x["term"])
        if key in seen and seen[key] != x["id"]:
            problems.append(f"{x['id']}: duplicate term '{x['term']}' (also {seen[key]})")
        seen.setdefault(key, x["id"])
        if book_n and find(book_n, x["quote"]) < 0:
            problems.append(f"{x['id']}: quote not found in book: {x['quote'][:70]}")
        ids.add(x["id"])
    for x in d.get("patterns", []):
        if x["blank"].lower() not in x["example"].lower():
            problems.append(f"{x['id']}: blank not in example")
    if len(d.get("layered", [])) > 3:
        problems.append(f"{path.name}: more than 3 layered sentences")
    for x in d.get("layered", []):
        if not 2 <= len(x["layers"]) <= 4:
            problems.append(f"{x['id']}: {len(x['layers'])} layers (want 2–4)")
        if x["layers"][-1]["en"] != x["full"]:
            problems.append(f"{x['id']}: last layer differs from full")
        if book_n and find(book_n, x["full"]) < 0:
            problems.append(f"{x['id']}: full sentence not found in book: {x['full'][:70]}")


def check_lecture(path, d, seen):
    """Lecture units: own short wording (no long passages from slides or notes)."""
    for x in d.get("items", []):
        for k in ("id", "term", "mn", "explain_mn", "example"):
            if not x.get(k):
                problems.append(f"{x.get('id', path.name)}: missing {k}")
        key = norm(x.get("term", ""))
        if key in seen:
            problems.append(f"{x['id']}: term '{x['term']}' already in {seen[key]}")
        seen.setdefault(key, x["id"])
    for x in d.get("cards", []):
        for k in ("id", "q", "steps", "key", "key_mn"):
            if not x.get(k):
                problems.append(f"{x.get('id', path.name)}: missing {k}")
        if not 2 <= len(x.get("steps", [])) <= 5:
            problems.append(f"{x['id']}: {len(x.get('steps', []))} steps (want 2–5)")
        if len(set(x.get("steps", []))) != len(x.get("steps", [])):
            problems.append(f"{x['id']}: repeated step")
        for t in x.get("steps", []):
            if len(t) > 260:
                problems.append(f"{x['id']}: step too long ({len(t)} chars)")
        if re.search(r"\(|\)|\b[XY]\b", x.get("key", "")):
            problems.append(f"{x['id']}: key has brackets or a lone X/Y (bad for audio)")
    for x in d.get("myths", []):
        for k in ("id", "claim", "why"):
            if not x.get(k):
                problems.append(f"{x.get('id', path.name)}: missing {k}")
        if not isinstance(x.get("truth"), bool):
            problems.append(f"{x['id']}: truth must be true/false")


def check_read(path, d, book_n):
    """Reading texts (📖 Унших). Real texts (with a url) must match sources/read/<id>.txt word for word, 📘 sentences the Galí book."""
    src = SRC / "read" / f"{d.get('src', d['id'])}.txt"      # src = a paper that several texts share
    src_n = norm(src.read_text(encoding="utf-8")) if src.exists() else None
    if (d.get("url") or d.get("src")) and not src_n:
        problems.append(f"{path.name}: no original text in sources/read/")
    full = [" ".join(c[0] for c in s["c"]) for s in d["sents"]]
    for i, (s, en) in enumerate(zip(d["sents"], full), 1):
        if not s.get("mn") or any(not c[0] or not c[1] for c in s["c"]):
            problems.append(f"{d['id']} sentence {i}: a translation is missing")
        if not any(len(c) > 2 for c in s["c"]):
            problems.append(f"{d['id']} sentence {i}: no core chunk")
        text_n = src_n if d.get("url") else (src_n if d.get("src") else book_n) if s.get("page") else None
        if text_n and norm(en) not in text_n:
            problems.append(f"{d['id']} sentence {i}: differs from the original: {en[:70]}")
        elif text_n and d.get("src"):
            page = src.read_text(encoding="utf-8").split(f"<<p{s['page']}>>")[1].split("<<p")[0]
            if norm(en) not in norm(page):
                problems.append(f"{d['id']} sentence {i}: not on PDF page {s['page']}")
    for x in d["words"]:
        if x["in_quote"].lower() not in full[x["s"]].lower():
            problems.append(f"{x['id']}: in_quote not in sentence {x['s'] + 1}")
    if len({x["mn"] for x in d["words"]}) != len(d["words"]):
        problems.append(f"{path.name}: two words with the same translation")
    for x in d["questions"]:
        if len(set(x["opts"])) != 4 or not x.get("why_mn") or not 0 <= x["s"] < len(full):
            problems.append(f"{x['id']}: needs 4 different answers, why_mn and a sentence number")
    ch = d.get("chain")
    if d["shelf"] == "lecture" and not ch:
        problems.append(f"{path.name}: a lecture text needs a logic chain")
    if ch and not (3 <= len(set(ch["steps"])) == len(ch["steps"]) <= 5 and ch["key"] and ch["key_mn"]):
        problems.append(f"{path.name}: chain needs 3–5 different steps, key and key_mn")
    for i in d["build"]:
        if not 3 <= len(d["sents"][i]["c"]) <= 10:
            problems.append(f"{d['id']}: build sentence {i + 1} has {len(d['sents'][i]['c'])} chunks (want 3–10)")
    if any(not 0 <= i < len(d["words"]) for i in d["type_words"]):
        problems.append(f"{path.name}: type_words out of range")
    for w in d["summary"]["use"]:
        if w.lower() not in d["summary"]["model"].lower():
            problems.append(f"{d['id']}: summary word '{w}' is not in the model")


def main():
    sys.stdout.reconfigure(encoding="utf-8")        # Windows consoles default to cp1252
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    book = SRC / "gali" / "book.txt"
    book_n = norm(book.read_text(encoding="utf-8")) if book.exists() else None
    all_ids, f_seen, g_seen = {}, {}, {}
    files = sorted((ROOT / "data" / "friends").glob("s*.json")) + sorted((ROOT / "data" / "gali").glob("ch*.json")) + sorted((ROOT / "data" / "lecture").glob("*.json")) + sorted((ROOT / "data" / "read").glob("*.json"))
    for path in files:
        d = json.loads(path.read_text(encoding="utf-8"))
        items = (d.get("items", []) + d.get("terms", []) + d.get("patterns", []) + d.get("layered", [])
                 + d.get("cards", []) + d.get("myths", []) + d.get("listening", []) + d.get("words", []) + d.get("questions", []))
        for x in items:
            if x["id"] in all_ids:
                problems.append(f"{x['id']}: id also in {all_ids[x['id']]}")
            all_ids[x["id"]] = path.name
        if only and only not in path.name:
            # still register phrases for duplicate checks
            for x in (d.get("items", []) if d["type"] == "friends" else []):
                f_seen.setdefault(phrase_key(x["phrase"]), x["id"])
            for x in d.get("terms", []) +(d.get("items", []) if d["type"] == "lecture" else []):
                g_seen.setdefault(norm(x["term"]), x["id"])
            continue
        if d["type"] == "friends":
            check_friends(path, d, f_seen)
            path.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        elif d["type"] == "lecture":
            check_lecture(path, d, g_seen)
        elif d["type"] == "read":
            check_read(path, d, book_n)
        else:
            check_gali(path, d, g_seen, book_n)
    print(f"{len(files)} files, {len(all_ids)} items checked")
    for p in problems:
        print("  ✗", p)
    print("OK" if not problems else f"{len(problems)} problem(s)")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
