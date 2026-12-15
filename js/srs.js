/* srs.js — spaced repetition and game rules (XP, combo, levels, streak, daily goal) */
'use strict';

const INTERVALS = [1, 3, 7, 14, 30, 60];   // days
const SESSION_MAX = 15;                     // questions per daily-review round (5–10 min)

const MODES = {
  friends: ['meaning', 'listen', 'cloze', 'reverse', 'write'],
  gali_term: ['meaning', 'listen', 'reverse', 'cloze'],
  gali_pattern: ['cloze', 'meaning', 'write'],
  layered: ['layers'],
  w2: ['w2'],
  lecture: ['meaning', 'listen', 'reverse'],
  insight: ['explain', 'order'],      // lecture logic card: explain it, then put the steps in order
  myth: ['truefalse'],
  hear: ['dictate']                   // Friends Lv4 listening line: hear it, rebuild it
};
const MODE_SKILL = { meaning: 'read', reverse: 'read', cloze: 'read', layers: 'read', explain: 'read', order: 'read', truefalse: 'read', listen: 'listen', dictate: 'listen', write: 'write', w2: 'write', speak: 'speak' };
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
      State.day().newN++;
    } else if (!correct) {
      r.s = 0; r.due = addDays(t, INTERVALS[0]);
    } else if (r.due <= t) {
      r.s = Math.min(r.s + 1, INTERVALS.length - 1);
      r.due = addDays(t, INTERVALS[r.s]);
    }
    r.n++; if (correct) r.ok++; else r.bad++;
    r.last = t;
  },

  due() {
    const t = today(), out = [];
    for (const id in State.data.items) {
      const r = State.data.items[id];
      if (r.due <= t && Content.get(id)) out.push(id);
    }
    return out.sort((a, b) => State.data.items[a].due < State.data.items[b].due ? -1 : 1);
  },

  // New items come only from units the user has opened (most recent first), alternating
  // between them so Friends and Galí both move forward. Nothing opened yet → the first unit of each source.
  newPool() {
    const op = State.data.opened || {};
    let units = Content.units.filter(u => op[u.key]).sort((a, b) => op[b.key] - op[a.key]);
    if (!units.length) units = ['friends', 'gali'].map(t => Content.units.find(u => u.type === t)).filter(Boolean);
    const lists = units.map(u => u.itemIds.filter(id =>
      !State.data.items[id] && AUTO_NEW_KINDS.indexOf(Content.get(id).kind) >= 0));
    const out = [];
    let more = true;
    for (let i = 0; more; i++) {
      more = false;
      lists.forEach(l => { if (i < l.length) { out.push(l[i]); more = true; } });
    }
    return out;
  },

  newLeftToday() { return Math.max(0, State.data.settings.newPerDay - State.day().newN); },

  todayCount() {
    return this.due().length + Math.min(this.newLeftToday(), this.newPool().length);
  },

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
const GOAL_XP = 50;

const Game = {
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
    if (window.Rank) Rank.schedule();
  },

  addWrite() { State.day().writeN++; this.checkGoal(); },

  skill(mode) { const s = MODE_SKILL[mode]; if (s) State.day().sk[s]++; },

  checkGoal() {
    const d = State.day();
    if (!d.goal && d.xp >= GOAL_XP && d.writeN >= 1) {
      d.goal = true;
      setTimeout(() => { Sfx.play('done'); celebrate('Өнөөдрийн зорилго биеллээ!', '☕ Аяга дүүрлээ · 🔥 ' + this.streak() + ' өдөр', '☕'); }, 600);
    }
  },

  streak() {
    let k = today(), n = 0;
    if (!(State.data.days[k] && State.data.days[k].goal)) k = addDays(k, -1);
    while (State.data.days[k] && State.data.days[k].goal) { n++; k = addDays(k, -1); }
    return n;
  }
};
