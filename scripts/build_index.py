"""Rebuild data/index.json from the files in data/friends, data/gali, data/lecture, data/read.

Usage: python scripts/build_index.py
Keeps the "added" date of units already listed; new units get today's date.
"""
import datetime
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "data" / "index.json"


def main():
    old = {}
    if INDEX.exists():
        old = {u["key"]: u for u in json.loads(INDEX.read_text(encoding="utf-8"))["units"]}
    today = datetime.date.today().isoformat()
    units = []
    for path in sorted((ROOT / "data" / "friends").glob("s*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        label = "S%02dE%02d" % (d["season"], d["episode"])
        if d.get("covers"):
            label += "–" + d["covers"][-1][-2:]
        units.append(({"key": "friends/" + d["id"], "type": "friends", "file": "data/friends/" + path.name,
                       "label": label, "title": d["title"], "covers": d.get("covers") or None},
                      (0, d["season"], d["episode"])))
    for path in sorted((ROOT / "data" / "gali").glob("ch*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        ch, s = d["section"].split(".")
        units.append(({"key": "gali/" + d["id"], "type": "gali", "file": "data/gali/" + path.name,
                       "label": "Ch" + d["section"], "title": re.sub(r"^\d+\.\d+\s+", "", d["title"])},
                      (1, int(ch), int(s))))
    for path in sorted((ROOT / "data" / "lecture").glob("*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        units.append(({"key": "lecture/" + d["id"], "type": "lecture", "file": "data/lecture/" + path.name,
                       "label": d.get("label", "Лекц"), "title": d["title"]}, (2, d.get("order", 0), d["id"])))
    shelves = ["news", "paper", "gali", "lecture"]
    for path in sorted((ROOT / "data" / "read").glob("*.json")):
        d = json.loads(path.read_text(encoding="utf-8"))
        k = shelves.index(d["shelf"])
        units.append(({"key": "read/" + d["id"], "type": "read", "file": "data/read/" + path.name,
                       "label": ["☀️", "📄", "📘", "🎓"][k] + str(d["order"]), "title": d["title"]}, (3, k, d["order"])))
    units.sort(key=lambda x: x[1])
    out = []
    for u, _ in units:
        u = {k: v for k, v in u.items() if v is not None}
        u["added"] = old.get(u["key"], {}).get("added", today)
        out.append(u)
    INDEX.write_text(json.dumps({"version": 1, "units": out}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"index.json: {len(out)} units")


if __name__ == "__main__":
    main()
