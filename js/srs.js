/* srs.js — spaced repetition and game rules (XP, combo, levels, streak, daily goal) */
'use strict';

const INTERVALS = [1, 3, 7, 14, 30, 60];   // days
const SESSION_MAX = 15;                     // questions per daily-review round (5–10 min)

/* The daily review asks only about these episodes for now (the user's request, 2026-12-30). Everything else keeps its
   dates and waits; widen the range to bring it back. ∞ still uses everything learned. */
const REVIEW_SCOPE = {
  label: 'S01, S03E16–E25, S05E21–S06',
  parts: [{ season: 1, from: 1, to: 24 }, { season: 3, from: 16, to: 25 }, { season: 5, from: 21, to: 24 }, { season: 6, from: 1, to: 25 }]
};

const MODES = {
  friends: ['meaning', 'listen', 'cloze', 'reverse', 'write'],
  gali_term: ['meaning', 'listen', 'reverse', 'cloze'],
  gali_pattern: ['cloze', 'meaning', 'write'],
  layered: ['layers'],
  w2: ['w2'],
  lecture: ['meaning', 'listen', 'reverse'],
  insight: ['explain', 'order'],      // lecture logic card: explain it, then put the steps in order
  myth: ['truefalse'],
  rword: ['meaning', 'cloze', 'reverse', 'write'],   // word of a 📖 reading text
  rq: ['choice'], rsent: ['chunks'], rsum: ['summary'],   // asked only in the lessons of their text
  hear: ['dictate']                   // Friends listening line: hear it, rebuild it
};
const MODE_SKILL = { meaning: 'read', reverse: 'read', cloze: 'read', layers: 'read', explain: 'read', order: 'read', truefalse: 'read', choice: 'read', chunks: 'write', summary: 'write', listen: 'listen', dictate: 'listen', write: 'write', w2: 'write', sentence: 'write', speak: 'speak' };
// kinds that enter the bank automatically as "new" in the daily review
const AUTO_NEW_KINDS = ['friends', 'gali_term', 'gali_pattern', 'lecture', 'insight', 'myth'];
// kinds that are asked straight away (no "new" card first: it would give the answer away)
const NO_INTRO_KINDS = ['insight', 'myth'];

const SRS = {
  rec(id) { return State.data.items[id]; },

  // Record an answer. Not-yet-due items answered correctly (e.g. in a lesson) keep their schedule.
  grade(id, correct) {
    const items = State.data.items, t = today();
    let r = items[id];
    if (!r) {
      r = items[id] = { s: 0, due: addDays(t, INTERVALS[0]), n: 0, ok: 0, bad: 0, m: 0, added: t, last: t };
      if (!/^read\//.test(Content.get(id).unit)) State.day().newN++;   // 📖 words do not take the place of new Friends words
    } else if (!correct) {
      r.s = 0; r.due = addDays(t, INTERVALS[0]);
    } else if (r.due <= t) {
      r.s = Math.min(r.s + 1, INTERVALS.length - 1);
      r.due = addDays(t, INTERVALS[r.s]);
    }
    r.n++; if (correct) r.ok++; else r.bad++;
    r.last = t;
  },

  reviewUnits() {
    return Content.units.filter(u => u.type === 'friends' &&
      REVIEW_SCOPE.parts.some(S => u.data.season === S.season && u.data.episode >= S.from && u.data.episode <= S.to));
  },

  // learned words of the review episodes whose day has come
  due() {
    const t = today(), keys = new Set(this.reviewUnits().map(u => u.key));
    return this.learned().filter(id => State.data.items[id].due <= t && keys.has(Content.get(id).unit));
  },

  // Words not learned yet, in random order: from the review episodes already opened, then from the other ones.
  newPool() {
    const op = State.data.opened || {}, units = this.reviewUnits();
    const fresh = list => shuffle([].concat.apply([], list.map(u => u.itemIds.filter(id =>
      !State.data.items[id] && AUTO_NEW_KINDS.indexOf(Content.get(id).kind) >= 0))));
    return fresh(units.filter(u => op[u.key])).concat(fresh(units.filter(u => !op[u.key])));
  },

  newLeftToday() { return Math.max(0, State.data.settings.newPerDay - State.day().newN); },

  /* The daily review = at most settings.reviewMax words a day: first the due ones, then new ones if there is room.
     Without a limit every skipped day piled up (the home screen once said 132). */
  reviewDone() { return State.day().rev || 0; },
  available() { return this.due().length + Math.min(this.newLeftToday(), this.newPool().length); },
  todayLeft() { return Math.max(0, Math.min(State.data.settings.reviewMax - this.reviewDone(), this.available())); },

  // Next exercise type for an item (rotates so each item is asked in different ways).
  nextMode(id) {
    const it = Content.get(id), modes = MODES[it.kind] || ['meaning'];
    const r = this.rec(id);
    if (!r) return modes[0];
    return modes[r.n % modes.length];   // n = answers so far (lessons included)
  },

  learned() { return Object.keys(State.data.items).filter(id => Content.get(id)); }
};

/* ---------- game ---------- */
const TITLES = ['Gunther', 'Joey', 'Phoebe', 'Rachel', 'Chandler', 'Monica', 'Ross', 'Friend'];
const LEVEL_XP = [0, 150, 500, 1200, 2500, 4500, 7500, 12000];

const Game = {
  goalXp() { return State.data.settings.goalXp; },   // XP a day for streak +1 (Settings)

  levelInfo(xp) {
    let lvl = 0;
    while (lvl + 1 < LEVEL_XP.length && xp >= LEVEL_XP[lvl + 1]) lvl++;
    let start = LEVEL_XP[lvl], next = LEVEL_XP[lvl + 1];
    let level = lvl + 1, title = TITLES[lvl];
    if (lvl === LEVEL_XP.length - 1) {             // after "Friend": +1 level per 2000 XP
      const extra = Math.floor((xp - start) / 2000);
      level += extra; start += extra * 2000; next = start + 2000;
      if (extra) title = 'Friend ★' + extra;
    }
    return { level, title, cur: xp - start, need: next - start, pct: Math.min(1, (xp - start) / (next - start)) };
  },

  addXP(n) {
    if (n <= 0) return;
    const before = this.levelInfo(State.data.xp);
    State.data.xp += n;
    State.day().xp += n;
    const after = this.levelInfo(State.data.xp);
    if (after.level > before.level) {
      setTimeout(() => { Sfx.play('done'); celebrate('Шинэ цол: ' + after.title + '!', 'Level ' + after.level, '🏅'); }, 300);
    }
    this.checkGoal();
    Rank.schedule();
  },

  addWrite() { State.day().writeN++; this.checkGoal(); },

  skill(mode) { const s = MODE_SKILL[mode]; if (s) State.day().sk[s]++; },

  checkGoal() {
    const d = State.day();
    if (!d.goal && d.xp >= this.goalXp()) {
      d.goal = true;
      setTimeout(() => { Sfx.play('done'); celebrate('Өнөөдрийн ' + this.goalXp() + ' XP цугларлаа!', '🔥 Streak +1 → ' + this.streak() + ' өдөр дараалан', '☕'); }, 600);
    }
  },

  streak() {
    let k = today(), n = 0;
    if (!(State.data.days[k] && State.data.days[k].goal)) k = addDays(k, -1);
    while (State.data.days[k] && State.data.days[k].goal) { n++; k = addDays(k, -1); }
    return n;
  }
};
