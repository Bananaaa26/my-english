"""How every line is really said: data/say.json, for the 🎙️ «Хэлэх» and 🎧 «Сонсож бүрдүүлэх» levels.

Usage:   python scripts/make_say.py              (after adding episodes or talks; then check_data.py)
         python scripts/make_say.py --show s05e19   (print one episode or talk book, write nothing)
Needs:   pip install -r requirements.txt   (cmudict = the CMU pronouncing dictionary)

Output:  data/say.json  {line: [whole line as it sounds, [[words, as it sounds, in Mongolian letters], …]]}
           "come and help" → "come 'n help" → «камэн хэлп»
         + a "listening" list (≤ 10 lines taken from the episode's own quotes) in every Friends file that has none.
Season 1 listening lines have hand-written "sounds"/"tip_mn"; they are never touched.

How it works: fixed reductions first (REDUCE: want to → wanna …), then weak words (and, to, him …), then the words
that run together (get‿up → ged‿up). Mongolian letters come from the dictionary's phonemes (cyr). It is a guide for
the tongue, not a phonetic transcription: when a line reads badly, fix the tables here or add it to WORD / REDUCE.
"""
import json
import re
import sys
from pathlib import Path

import build_index

import cmudict

ROOT = Path(__file__).resolve().parent.parent
DICT = cmudict.dict()
MAX_ROWS, MAX_WORDS, LISTEN_N = 4, 4, 10

# ---------- fixed reductions: words → (as it sounds, Mongolian letters) ----------
REDUCE = {
    "want to": ("wanna", "уана"), "want a": ("wanna", "уанэ"), "wants to": ("wansta", "уанстэ"), "wanted to": ("wanida", "уанидэ"),
    "wanna": ("wanna", "уана"), "gonna": ("gonna", "гана"), "gotta": ("gadda", "гада"), "gimme": ("gimme", "гими"), "lemme": ("lemme", "лэми"),
    "don't want to": ("don' wanna", "доун уана"), "don't wanna": ("don' wanna", "доун уана"), "didn't want to": ("didn' wanna", "диднуана"),
    "going to": ("gonna", "гана"), "got to": ("gadda", "гада"), "have to": ("hafta", "хафтэ"), "has to": ("hasta", "хастэ"),
    "had to": ("hadda", "хэдэ"), "need to": ("needa", "нийдэ"), "used to": ("useta", "юүстэ"), "supposed to": ("s'posta", "споустэ"),
    "trying to": ("tryna", "трайнэ"), "ought to": ("oughta", "одэ"), "let me": ("lemme", "лэми"), "give me": ("gimme", "гими"),
    "kind of": ("kinda", "кайндэ"), "sort of": ("sorda", "сордэ"), "out of": ("outta", "аудэ"), "lot of": ("lodda", "ладэ"),
    "a lot of": ("a lodda", "элада"), "lots of": ("lotsa", "латсэ"), "couple of": ("coupla", "каплэ"), "cup of": ("cuppa", "капэ"),
    "don't know": ("dunno", "данноу"), "come on": ("c'mon", "кэмон"), "you know": ("y'know", "йэноу"), "y'know": ("y'know", "йэноу"),
    "what are you": ("whaddaya", "уадая"), "what do you": ("whaddaya", "уадая"), "what did you": ("whadja", "уаджа"),
    "where did you": ("where'dja", "уэрджа"), "why did you": ("why'dja", "уайджа"), "how did you": ("how'dja", "хауджа"),
    "when did you": ("when'dja", "уэнджа"), "who did you": ("who'dja", "хүүджа"), "why do you": ("why d'ya", "уайдъя"),
    "how do you": ("how d'ya", "хаудъя"), "where do you": ("where d'ya", "уэрдъя"), "do you": ("d'ya", "дъя"), "are you": ("are ya", "аръя"),
    "did you": ("didja", "дижа"), "could you": ("couldja", "күджү"), "would you": ("wouldja", "вүджү"), "should you": ("shouldja", "шүджү"),
    "don't you": ("doncha", "доунча"), "can't you": ("cancha", "кээнча"), "won't you": ("woncha", "уоунча"), "didn't you": ("didncha", "диднча"),
    "aren't you": ("arencha", "арэнча"), "tell you": ("tellya", "тэлья"), "thank you": ("thankya", "сэнкья"),
    "because": ("'cause", "кэз"), "'cause": ("'cause", "кэз"), "what is": ("what's", "уатс"),
}
for v, sp, cy in (("should", "should", "шүд"), ("could", "could", "күд"), ("would", "would", "вүд"), ("must", "must", "маст"), ("might", "might", "майт")):
    for h in (v + " have", v + "'ve"):
        REDUCE[h] = ({"must": "musta", "might": "mighda"}.get(v, sp + "a"), {"might": "майдэ"}.get(v, cy + "э"))
    REDUCE[v + "n't have"] = (sp + "n'a", cy + "нэ")
# after these words "should have / have to / going to" keep their full meaning: "should have a …", "going to the …"
NOT_VERB = set("a an the my your his her its our their this that these those some any no one two it him them me us you".split())
PAIRS = {tuple(k.split()): v for k, v in REDUCE.items()}

# ---------- single words whose dictionary form is not the everyday one ----------
WEAK = {   # word → (as it sounds, Mongolian letters)
    "and": ("'n", "эн"), "to": ("da", "дэ"), "for": ("fer", "фэр"), "of": ("of", "эв"), "or": ("or", "эр"), "you": ("ya", "я"),
    "your": ("yer", "ер"), "you're": ("yer", "ер"), "can": ("c'n", "кэн"), "a": ("a", "э"), "an": ("an", "эн"), "the": ("the", "дэ"),
    "at": ("at", "эт"), "as": ("as", "эз"), "from": ("from", "фрэм"), "that": ("that", "дэт"), "are": ("are", "ар"), "was": ("was", "уэз"),
    "were": ("were", "уэр"), "us": ("us", "ас"), "but": ("but", "бат"), "on": ("on", "он"), "am": ("am", "эм"),
}
WORD = {   # word → Mongolian letters (names, slang, words the dictionary does not have or says oddly)
    "i": "ай", "i'm": "айм", "i'll": "айл", "i've": "айв", "i'd": "айд", "we're": "уийр", "they're": "дэр", "there's": "дэрз", "mr": "мистэр",
    "what's": "уатс", "what": "уат", "one": "уан", "ones": "уанз", "once": "уанс", "our": "ауэр", "hour": "ауэр", "hours": "ауэрз",
    "okay": "оукэй", "ok": "оукэй", "gonna": "гана", "wanna": "уана", "gotta": "гада", "ya": "я", "umm": "ам", "um": "ам", "uh": "а", "ohh": "оу",
    "hm": "хм", "hmm": "хм", "wow": "уау", "hon": "хан", "huh": "ха", "ah": "аа", "yeah": "еэ", "yes": "ес", "year": "йийр", "years": "йийрз",
    "can't": "кээнт", "monica's": "маникэз", "chandler's": "чэндлэрз", "monica": "маникэ", "chandler": "чэндлэр", "phoebe": "фийби",
    "pheebs": "фийбз", "rach": "рэйч", "joey's": "жоуиз", "new": "нүү", "sure": "шүр", "worse": "вөрс", "women": "уимэн", "woman": "вүмэн",
    "would": "вүд", "wouldn't": "вүднт", "couldn't": "күднт", "shouldn't": "шүднт", "didn't": "диднт", "doesn't": "дазнт", "isn't": "изнт",
    "honor": "анэр", "idea": "айдиэ", "area": "эриэ", "gellar": "гэлэр", "tribbiani": "трибиани", "eldad": "элдад", "ronni": "рани", "yammon": "ямон",
    "unagi": "үнаги", "whiskerson": "уискэрсэн", "buffay's": "бүфэйз", "annulments": "энэлмэнтс", "clingy": "клинги", "girly": "гөрли", "humping": "хампин",
    "bumming": "бамин", "blurtin'": "блөртин", "insanely": "инсэйнли", "manchild": "мэнчайлд", "mooching": "мүүчин", "outdoorsy": "аутдорзи",
    "straightener": "стрэйтнэр", "surefire": "шүрфайр", "surgeoning": "сөржэнин", "symbolising": "симбэлайзин", "tattletale": "тэдлтэйл",
    "whoah": "уоу", "whoa": "уоу", "mmm": "мм", "ooooh": "үү", "shhhhhh": "шш", "aheh": "эхэ", "l.a": "эл эй", "c.h.e.e.s.e": "чийз",
    "5": "файв", "7": "сэвэн", "8": "эйт", "10": "тэн", "15": "фифтийн", "18": "эйтийн", "99": "найнти найн", "350": "срий хандрэд эн фифти",
    "2030": "туэнти сөрти",
    "865": "эйт сиксти файв", "800": "эйт хандрэд", "49": "фординайн", "b.f.f": "бий эф эф", "hoshi": "хоши", "versachi": "вэрсачи", "info-mercial": "инфомөршл", "jeopardising": "жэпэрдайзин", "peephole": "пийпхоул",
    "practising": "прэктисин", "yoghurt": "ёугөрт",
    "aah": "аа", "buffay": "бүфэй", "goodacre": "гүдэйкэр", "monana": "манана", "syl": "сил", "tooty": "түүди", "whaddyou": "уадэ ю", "whaddya": "уадэя",
    "thanksgivings": "сэнксгивингз", "compuper": "кэмпюүпэр", "creeped": "крийпт", "lasagnas": "лазанияз", "merriment": "мэримэнт", "mooch": "мүүч",
    "organised": "оргэнайзд", "22": "туэнти ту",
    "with": "уиз", "putting": "пүдин", "without": "уизаут",
    "wasn't": "уазнт", "haven't": "хэвнт", "hasn't": "хэзнт", "hadn't": "хэднт",
}
DROP_H = {"him": ("'im", "им"), "her": ("'er", "эр"), "his": ("'is", "из"), "them": ("'em", "эм")}
FILLER = {"uh", "um", "umm", "hm", "hmm", "mmm", "ah", "oh", "wow", "hey"}
HE_AFTER = set("did does is was has had will would could should can".split())
VOW = {"AA": "а", "AE": "э", "AH": "а", "AO": "о", "AW": "ау", "AY": "ай", "EH": "э", "ER": "өр", "EY": "эй", "IH": "и", "IY": "ий",
       "OW": "оу", "OY": "ой", "UH": "ү", "UW": "үү"}
CON = {"B": "б", "CH": "ч", "D": "д", "DH": "д", "F": "ф", "G": "г", "HH": "х", "JH": "ж", "K": "к", "L": "л", "M": "м", "N": "н", "NG": "нг",
       "P": "п", "R": "р", "S": "с", "SH": "ш", "T": "т", "TH": "с", "V": "в", "W": "у", "Z": "з", "ZH": "ж"}
YV = {"AA": "я", "AE": "я", "AH": "я", "AO": "ё", "ER": "ер", "EH": "е", "IH": "йи", "IY": "йий", "OW": "ёу", "UH": "ю", "UW": "юү", "EY": "ей", "AY": "яй", "AW": "яу"}


def phones(core):
    """Phonemes of a word, or None."""
    for c in (core, core.replace("'", ""), re.sub(r"in'$", "ing", core)):
        if c in DICT:
            return DICT[c][0]
    m = re.match(r"(.+)'s$", core)
    if m and phones(m[1]):
        return phones(m[1]) + ["Z"]
    if core.endswith("'d") and phones(core[:-2]):
        return phones(core[:-2]) + ["D"]
    if core.endswith("'ll") and phones(core[:-3]):
        return phones(core[:-3]) + ["AH0", "L"]
    if core.endswith("'ve") and phones(core[:-3]):
        return phones(core[:-3]) + ["V"]
    if "-" in core:
        parts = [phones(p) for p in core.split("-") if p]
        if parts and all(parts):
            return sum(parts, [])
    return None


def is_v(p):
    return p[:2] in VOW


def flap_at(ph, i):
    """A t between a vowel (or r) and a weak vowel sounds like a quick d: better, forty, getting."""
    return ph[i] == "T" and 0 < i < len(ph) - 1 and (is_v(ph[i - 1]) or ph[i - 1] == "R") and is_v(ph[i + 1]) and ph[i + 1].endswith("0")


def cyr(ph):
    out, i, n = "", 0, len(ph)
    vowels = sum(is_v(p) for p in ph)
    while i < n:
        p, b = ph[i], ph[i][:2]
        nx = ph[i + 1] if i + 1 < n else ""
        if is_v(p):
            if vowels > 1 and p == "IH0" and nx == "NG" and i + 2 == n:       # -ing → -ин
                return out + "ин"
            if p == "AH0" and nx == "L" and i + 2 == n and i and not is_v(ph[i - 1]):
                pass                                                          # little → лидл
            elif p in ("AH0", "ER0"):
                out += "э" if p == "AH0" else "эр"
            elif p in ("IY0", "UW0"):
                out += "и" if p == "IY0" else "ү"
            elif b == "IH" and nx == "R":
                out += "ий"
            elif b == "ER" and nx and is_v(nx):
                out += "өр"
            else:
                out += VOW[b]
        elif p == "Y" and is_v(nx):
            out += "ью" if i and not is_v(ph[i - 1]) and nx[:2] in ("UW", "UH") else YV.get(nx[:2], "й")
            i += 1
        elif p == "W" and nx[:2] in ("UH", "UW", "ER"):
            out += "в"
        elif p == "NG" and nx in ("K", "G"):
            out += "н"
        elif flap_at(ph, i):
            out += "д"
        else:
            out += CON.get(p, "")
        i += 1
    return out


def respell(core, raw, ph):
    """Everyday spelling of one word: getting → geddin', little → liddle."""
    s = raw
    if ph and core.endswith("ing") and sum(is_v(p) for p in ph) > 1 and ph[-2:] == ["IH0", "NG"]:
        s = s[:-1] + "'"
    if ph and any(flap_at(ph, i) for i in range(len(ph))):
        s = re.sub("tt", "dd", s, count=1) if "tt" in s else re.sub(r"(?<=[aeiour])t(?=[aeiouy])", "d", s, count=1)
    return s


unknown = {}


class Unit:
    """One or more words that are said as one: plain word, weak word or fixed reduction."""

    def __init__(self, toks, sp, cy, score, ph=None, weak=False):
        self.toks, self.sp, self.cy, self.score, self.ph, self.weak = toks, sp, cy, score, ph, weak
        self.key = " ".join(t["core"] for t in toks)

    @property
    def en(self):
        return " ".join(t["bare"] for t in self.toks)

    starts_v = property(lambda s: s.cy[:1] in "аэоөүуиеяёюй" and not re.match(r"у[аэиоө]|[еяёюй]", s.cy))
    ends_c = property(lambda s: s.cy[-1:] not in "аэоөүуиеяёюйь")
    stop = property(lambda s: s.toks[-1]["stop"])


def tokens(line):
    out = []
    line = re.sub(r"(\.{2,}|…|[!?,])(?=[A-Za-z])", r"\1 ", line.replace("’", "'").replace("‘", "'"))
    for w in re.sub(r"[—–]", " — ", line).split():
        bare = re.sub(r"^[^A-Za-z0-9']+|[^A-Za-z0-9']+$", "", w)
        if bare not in ("'cause", "'em", "'til"):
            bare = bare.strip("'") if not re.search(r"in'$", bare) else bare.lstrip("'")
            bare = re.sub(r"[^A-Za-z0-9']+$", "", bare)
        if not bare:
            if out:
                out[-1]["stop"] = True
                out[-1]["tail"] += " " + w
            continue
        i = w.find(bare)
        head, tail = w[:i], w[i + len(bare):]
        if head and out:
            out[-1]["stop"] = out[-1]["stop"] or head[0] in "([\"“"
        out.append({"bare": bare, "core": bare.lower(), "head": head, "tail": tail, "stop": bool(tail)})
    return out


def keep_case(sp, toks):
    return sp[0].upper() + sp[1:] if toks[0]["bare"][:1].isupper() and toks[0]["core"] not in ("i",) and sp[0].isalpha() else sp


def units(line):
    T, U, i = tokens(line), [], 0
    while i < len(T):
        for n in (3, 2, 1):
            part = T[i:i + n]
            key = tuple(t["core"] for t in part)
            if len(part) < n or key not in PAIRS or any(t["stop"] for t in part[:-1]):
                continue
            after = T[i + n]["core"] if i + n < len(T) and not part[-1]["stop"] else ""
            if n > 1 and key[-1] == "to" and key[-2] == "going" and (after in NOT_VERB or not after or T[i + n]["bare"][0].isupper()):
                continue
            if n > 1 and key[-1] == "have" and (after in NOT_VERB or after == "to" or not after):
                continue
            if key[-1] in ("to", "of", "a") and n > 1 and not after:
                continue                                                  # "Do you want to?" keeps its full form
            if key == ("you", "know") and after and after != "i" and not (i and T[i - 1]["stop"]) and i:
                continue                                                  # "if you know him" is not a filler
            if key[-1] == "you" and part[-1]["stop"] and key[0] in ("are", "do", "thank"):
                if key[0] != "thank":
                    continue                                              # "How are you?" is strong
            sp, cy = PAIRS[key]
            U.append(Unit(part, keep_case(sp, part), cy, 0 if n == 1 and key[0] == sp else 3))
            i += n
            break
        else:
            U.append(single(T, i))
            i += 1
    return U


def single(T, i):
    t = T[i]
    core = t["core"]
    last = t["stop"] or i == len(T) - 1
    prev = T[i - 1] if i and not T[i - 1]["stop"] else None
    ph = phones(core)
    if core in WEAK and not (last and core in ("can", "are", "was", "were", "am", "to", "for", "at", "from", "that", "but", "of")):
        sp, cy = WEAK[core]
        if core == "that" and not prev:                                    # "That is …" is a full word
            cy = "дэт"
        if core == "you" and not prev:                                     # "You look nice": a full word at the start
            return Unit([t], t["bare"], "юү", 0, ph)
        if core == "you" and last and prev and prev["core"] in ("are", "do", "can", "will", "have", "would", "about"):
            return Unit([t], t["bare"], "юү", 0, ph)
        if core == "to" and prev and (phones(prev["core"]) or ["T"])[-1] in ("P", "T", "K", "F", "S", "SH", "CH", "TH"):
            sp, cy = "ta", "тэ"
        return Unit([t], keep_case(sp, [t]), cy, 0, ph, weak=True)
    if core in DROP_H and prev and (core == "them" or not is_v((phones(prev["core"]) or ["AA"])[-1])) and (phones(prev["core"]) or ["AA"])[-1] != "NG":
        sp, cy = DROP_H[core]
        return Unit([t], sp, cy, 3, ph, weak=True)
    if core == "he" and prev and prev["core"] in HE_AFTER:
        return Unit([t], "'e", "ий", 2, ph, weak=True)
    if core == "just" and not last:
        nx = phones(T[i + 1]["core"])
        if nx and not is_v(nx[0]):
            return Unit([t], keep_case("jus'", [t]), "жас", 1, ph)
    cy = WORD.get(core) or (cyr(ph) if ph else None)
    if cy is None:
        unknown[t["bare"]] = unknown.get(t["bare"], 0) + 1
        cy = ""
    if core.endswith("n't") and not last and cy.endswith("нт"):
        nx = phones(T[i + 1]["core"])
        if nx and not is_v(nx[0]) and T[i + 1]["core"] != "you":
            return Unit([t], t["bare"][:-1], cy[:-1], 1, ph)
    sp = respell(core, t["bare"], ph)
    return Unit([t], sp, cy, 0.6 if sp != t["bare"] else 0, ph)


def join(a, b):
    """How two neighbours run together: (score, new end of a, new b) or None. Changes the units in place."""
    if a.stop or not a.cy or not b.cy or FILLER & {a.key, b.key}:
        return 0
    k = b.key
    if k == "you" and b.weak and len(a.toks) == 1 and not a.weak:
        if a.cy.endswith("т"):
            a.cy, b.cy, b.sp = a.cy[:-1] + "ч", "а", "cha"
            a.sp = re.sub(r"te?$", "", a.sp)
            return 3
        if a.cy.endswith("д"):
            a.cy, b.cy, b.sp = a.cy[:-1] + "ж", "а", "ja"
            return 3
    if k == "and" or a.key == "and":
        if k == "and" and not a.ends_c:
            b.cy = "н"
        return 2
    if a.ends_c and b.starts_v:
        ph = a.ph or []
        if a.cy.endswith("т") and len(a.cy) > 1 and (a.cy[-2] in "аэоөүуий" or a.cy[-2] == "р") and re.search(r"t(e|ts)?$", a.sp):
            a.cy = a.cy[:-1] + "д"
            a.sp = re.sub(r"t(t?)(e?)$", r"d\2", a.sp)
            return 2.2
        if a.weak and b.weak:
            return 0.8
        return 1.2 if not (a.weak or b.weak) else 1
    return 0


def analyse(line):
    """→ (whole line as it sounds, rows)"""
    U = units(line)
    J = [join(a, b) for a, b in zip(U, U[1:])] + [0]
    # the whole line
    whole = ""
    for i, u in enumerate(U):
        whole += u.toks[0]["head"] + u.sp + u.toks[-1]["tail"]
        if i < len(U) - 1:
            whole += "" if u.key != "and" and U[i + 1].sp in ("cha", "ja", "'im", "'er", "'em", "'is", "'e") and J[i] else " "
    # groups of joined units
    groups, cur = [], [0]
    for i in range(1, len(U)):
        size = sum(len(U[k].toks) for k in cur) + len(U[i].toks)
        if J[i - 1] and size <= MAX_WORDS:
            cur.append(i)
        else:
            groups.append(cur)
            cur = [i]
    groups.append(cur)
    rows = []
    for g in groups:
        score = max([U[i].score for i in g] + [J[i] for i in g[:-1]])
        if score < 1 and not (len(g) == 1 and U[g[0]].score):
            if len(g) == 1 and U[g[0]].key in ("to", "for", "your", "you're", "can") and g[0] + 1 < len(U) and not U[g[0]].stop:
                g = [g[0], g[0] + 1]                                       # a weak word alone: show it with the next word
                score = 0.4
            else:
                continue
        if any(not U[i].cy for i in g):
            continue
        en = " ".join(U[i].en for i in g)
        sp = cy = ""
        for n, i in enumerate(g):
            sp += U[i].sp
            cy += U[i].cy
            if n < len(g) - 1:
                glued = U[i + 1].sp in ("cha", "ja", "'im", "'er", "'em", "'is", "'e")
                tight = J[i] and U[i].key != "and" and score > 0.4 and (U[i].ends_c or U[i + 1].key == "and" or U[i + 1].sp in ("cha", "ja"))
                sp += "" if glued else " " if "and" in (U[i].key, U[i + 1].key) or not J[i] else "‿"
                cy += "" if tight else " "
        if sp.lower() == en.lower():
            continue
        rows.append((score, g[0], [en, sp, cy]))
    best = sorted(rows, key=lambda r: -r[0])
    strong = [r for r in best if r[0] >= 1][:MAX_ROWS]
    best = strong + [r for r in best if r[0] < 1][:max(0, 2 - len(strong))]
    if len(best) < 2:                                                      # few tricks: show how the longest words are read
        used = " ".join(r[2][0] for r in best).lower()
        long = [(0, i, [u.en, u.sp, u.cy]) for i, u in enumerate(U) if len(u.toks) == 1 and len(u.key) >= 5 and u.cy and u.key not in used]
        best += sorted(long, key=lambda r: -len(r[2][0]))[:2 - len(best)]
    out, seen = [], set()
    for r in sorted(best, key=lambda r: r[1]):
        if r[2][0].lower() not in seen:
            seen.add(r[2][0].lower())
            out.append(r[2])
    return whole, out


# ---------- listening lines for the episodes that have none ----------
# a wrong tile that is easy to mishear or mix up. Never a homophone (its/it's, to/too): nobody can hear those.
TRAP = dict(p.split(":") for p in (
    "in:on on:in a:the the:a is:was was:is can:can't can't:can you:your your:you he:she she:he him:them her:him them:him this:these that:this "
    "it:that for:from from:for of:off get:got got:get have:had had:have has:had do:did did:do don't:didn't didn't:don't want:won't go:gone "
    "going:doing we:they they:we my:me me:my what:that where:when when:where i'm:I i've:I i'll:I it's:is that's:that he's:he she's:she "
    "you're:you we're:we they're:they and:in but:that with:when will:would would:will could:should should:could not:now now:not so:some "
    "think:thing thing:think at:that all:always out:about about:out up:us just:must know:now really:already are:were were:are been:being "
    "good:could back:pack like:look look:like take:make make:take say:said said:say tell:sell told:hold one:won't there:that here:hear "
    "was:is what's:what who:how how:who i:I'm if:is or:our our:are an:and").split())
HOMOPHONES = {("here", "hear"), ("or", "our"), ("our", "are")}


def norm_words(s):
    return [w.strip("'").lower() for w in re.findall(r"[A-Za-z0-9']+", s.replace("’", "'"))]


def traps(line):
    W, out = norm_words(line), []
    for w in sorted(set(W), key=lambda w: (len(w) < 3, W.index(w))):
        t = TRAP.get(w)
        if t and t.lower() not in W and (w, t) not in HOMOPHONES and t not in out:
            out.append(t)
        if len(out) == 2:
            break
    return out or [t for t in ("really", "just") if t not in W][:1]


def listening(d):
    """≤ 10 lines from the episode's own quotes, the ones with the most connected speech first."""
    def fit(lo, hi):
        return [x for x in d["items"] if lo <= len(norm_words(x["quote"])) <= hi and not re.search(r"[(\[…]|\.\.\.", x["quote"])]
    pool = sorted(fit(4, 12), key=lambda x: -(len(analyse(x["quote"])[1]) - abs(len(norm_words(x["quote"])) - 8) * 0.25))
    for x in sorted(fit(3, 15), key=lambda x: len(norm_words(x["quote"]))):
        if len(pool) >= LISTEN_N:
            break
        if x not in pool:
            pool.append(x)
    seen, out = set(), []
    for x in pool:
        if x["quote"] in seen:
            continue
        seen.add(x["quote"])
        out.append(x)
    keep = out[:LISTEN_N]
    return [{"id": f"f-{d['id']}-h{n:02}", "from": x["id"], "line": x["quote"], "mn": x["quote_mn"], "speaker": x["speaker"], "gender": x["gender"],
             "traps": traps(x["quote"]), "time": x.get("time", "")} for n, x in enumerate(sorted(keep, key=lambda x: x["id"]), 1)]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    show = sys.argv[sys.argv.index("--show") + 1] if "--show" in sys.argv else None
    say, added = {}, 0
    for p in sorted((ROOT / "data" / "friends").glob("s*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        for x in d["items"]:
            say[x["quote"]] = analyse(x["quote"])
            if show == d["id"]:
                print(x["quote"], "\n   =", say[x["quote"]][0], "\n    ", " · ".join(f"{a} → {b} «{c}»" for a, b, c in say[x["quote"]][1]))
        if not d.get("listening") and not show:
            d["listening"] = listening(d)
            added += len(d["listening"])
            p.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for p in sorted((ROOT / "data" / "talks").glob("s*.json")):
        for t in json.loads(p.read_text(encoding="utf-8"))["talks"]:
            for _, en, *_ in t["lines"]:
                en = en.replace("*", "")
                say.setdefault(en, analyse(en))
                if show == p.stem:
                    print(en, "\n   =", say[en][0], "\n    ", " · ".join(f"{a} → {b} «{c}»" for a, b, c in say[en][1]))
    print(f"{len(say)} lines, {sum(1 for v in say.values() if not v[1])} without a trick, {added} listening lines added")
    if unknown:
        print("not in the dictionary (add to WORD):", ", ".join(sorted(unknown)))
    if not show:
        (ROOT / "data" / "say.json").write_text(json.dumps(say, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
    build_index.main()      # new hashes, or phones keep the old files
