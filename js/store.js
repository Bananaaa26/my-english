/* store.js — saved progress (localStorage) and the content registry */
'use strict';

const STORE_KEY = 'fge_v1';
const PREV_KEY = 'fge_v1_prev';   // yesterday's copy: used if the main save is ever unreadable

function defaultState() {
  return {
    v: 1,
    created: today(),
    profile: { name: '', avatar: '' },   // shown on home; progress stays on this phone
    settings: { theme: 'auto', goalXp: 100, reviewMax: 30, newPerDay: 15, sound: true, rank: true, autoplay: true, dictType: 'tiles', talkRate: 1, speakRate: 1 },
    xp: 0,
    items: {},     // id -> {s, due, n, ok, bad, m, added, last}
    days: {},      // 'YYYY-MM-DD' -> {xp, newN, writeN, sk:{listen,speak,read,write}, goal, rev: words of the daily review done}
    lessons: {},   // 'friends/s01e01:1' -> {best, done, date, n: items asked}
    runs: {},      // lesson left half-way: lesson key -> {i, q: [[id, mode]] still to ask, bad, asked, ok, n, xp, max}, see Session.saveRun
    fav: {},       // unit key -> item id
    layered: {},   // layered id -> {myMn, myEn}
    opened: {},    // unit key -> last opened (ms)
    pickSeason: 1, // last season shown in the episode picker
    couple: { me: 0, wife: 0 },   // stage 2 (📺 watch mode)
    listenLevel: 1,               // stage 2
    writings: [],                 // stage 3
    talks: {},                    // 🎧 talk id -> {n: times listened to the end, r: ok|half|no, last, xpDay, pos: seconds, where it was left}
    talkLast: null,               // last talk played
    speak: {},                    // 🎙️ line key -> {r: ok|half|no, best: % understood by speech recognition, n: recordings, day: last XP day}
    speakPos: {},                 // 🎙️ set key -> line index where it was left
    speakLast: null,              // '<set key>|<line index>' last practised
    reads: {},                    // 📖 text id -> {pos: sentence where it was left, runs: [[date, words a minute, ok|half|no]], text: own summary, day: last XP day}
    cloud: { code: '', at: 0 }    // server backup: secret recovery code + last upload (ms), see cloud.js
  };
}

const State = {
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') {
      try { d = JSON.parse(localStorage.getItem(PREV_KEY) || 'null'); } catch (e) { d = null; }
      if (d) setTimeout(() => toast('♻️ Явцыг нөөц хуулбараас сэргээлээ', 4000), 800);
    }
    this.data = this.merge(d);
    // ask the browser not to clear this site's storage on its own (Safari/Chrome)
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  },
  merge(d) {
    const base = defaultState();
    if (!d || typeof d !== 'object') return base;
    for (const k in base) if (d[k] === undefined) d[k] = base[k];
    d.settings = Object.assign(base.settings, d.settings || {});
    d.profile = Object.assign(base.profile, d.profile || {});
    d.cloud = Object.assign(base.cloud, d.cloud || {});
    return d;
  },
  // quiet = do not schedule a server backup (used by cloud.js itself)
  save(quiet) {
    if (!quiet && this.data.profile.name) Cloud.schedule();
    try {
      const text = JSON.stringify(this.data);
      localStorage.setItem(STORE_KEY, text);
      // once a day keep a second copy (protects against a broken write)
      const t = today();
      if (localStorage.getItem(PREV_KEY + '_day') !== t) {
        localStorage.setItem(PREV_KEY, text);
        localStorage.setItem(PREV_KEY + '_day', t);
      }
    } catch (e) { toast('⚠️ Хадгалж чадсангүй: ' + e.message, 4000); }
  },
  day(key) {
    key = key || today();
    let d = this.data.days[key];
    if (!d) d = this.data.days[key] = { xp: 0, newN: 0, writeN: 0, sk: { listen: 0, speak: 0, read: 0, write: 0 }, goal: false };
    return d;
  },
  exportText() {
    return JSON.stringify({ app: 'friends-gali-english', exported: new Date().toISOString(), data: this.data });
  },
  importText(text, quiet) {
    const obj = JSON.parse(text);
    const d = obj && obj.data ? obj.data : obj;
    if (!d || typeof d !== 'object' || !d.items || !d.settings) throw new Error('Энэ апп-ын экспорт биш байна');
    this.data = this.merge(d);
    this.save(quiet);
  },

  /* Add what another copy of the app with the same code (Safari / home screen / a second phone) saved: per item, day, lesson …
     the record that got further wins, nothing is ever taken away. Settings and profile stay as they are here. */
  mergeFrom(o) {
    const a = this.data;
    o = this.merge(o);
    const take = (k, better) => {
      for (const id in o[k]) if (!a[k][id] || (better && better(o[k][id], a[k][id]))) a[k][id] = o[k][id];
    };
    const goals = Object.keys(o.days).filter(k => o.days[k].goal);
    for (const k in o.runs) if (!a.runs[k] && a.lessons[k] && a.lessons[k].done) delete o.runs[k];   // finished here in the meantime
    take('items', (x, y) => x.n !== y.n ? x.n > y.n : x.last > y.last);
    take('days', (x, y) => x.xp > y.xp);
    goals.forEach(k => { a.days[k].goal = true; });
    take('runs', (x, y) => x.asked > y.asked);
    take('lessons', (x, y) => (x.n || 0) !== (y.n || 0) ? (x.n || 0) > (y.n || 0) : (x.best || 0) > (y.best || 0));
    take('talks', (x, y) => (x.n || 0) !== (y.n || 0) ? (x.n || 0) > (y.n || 0) : (x.pos || 0) > (y.pos || 0));
    take('speak', (x, y) => (x.day || '') > (y.day || ''));
    take('opened', (x, y) => x > y);
    for (const id in o.reads) {
      const x = o.reads[id], y = a.reads[id];
      if (!y) { a.reads[id] = x; continue; }
      if (x.runs.length > y.runs.length) { y.runs = x.runs; y.pos = x.pos; }
      if (!y.text) y.text = x.text;
      if (x.day > y.day) y.day = x.day;
    }
    ['fav', 'layered', 'speakPos'].forEach(k => take(k));
    a.xp = Math.max(a.xp, o.xp, Object.keys(a.days).reduce((s, k) => s + (a.days[k].xp || 0), 0));
    this.save(true);
  },

  // days since the progress last reached the server
  daysSinceBackup() {
    const at = this.data.cloud.at;
    return at ? Math.floor((Date.now() - at) / 864e5) : Infinity;
  }
};

/* ---------- content ----------
   Every exercisable thing is an "item" with a kind:
   friends | gali_term | gali_pattern | layered | w2 | lecture (term) | insight (logic card) | myth (true/false)
   w2 items (write English from Mongolian) are derived from Friends quotes and layered sentences. */
// Sources switched off for now (the user asked 2026-12-29): not loaded, so they are nowhere in the app — home, reviews, ∞.
// Their files and the user's progress stay; empty this list to bring everything back at once.
const HIDDEN_TYPES = ['gali', 'lecture'];
const HIDDEN_READ = /^read\/[mg]\d/;      // 🎓 macro lecture texts and 📘 Galí texts: taken out on the user's request; files and progress stay

const Content = {
  units: [],        // [{key, type, label, title, data, itemIds}]
  galiToc: null,    // data/gali/toc.json: every chapter & section (for the picker)
  sounds: null,     // data/sounds.json: the 10 sound rules of spoken English (Friends listening level)
  say: {},          // data/say.json: line -> [as it sounds, [[words, as they sound, Mongolian letters], …]] (scripts/make_say.py)
  items: {},        // id -> item
  order: [],        // ids in content order

  async load() {
    const paper = FullText.read();              // starts now, next to the files
    const idx = await fileIndex();
    const units = await Promise.all(idx.units.filter(u => HIDDEN_TYPES.indexOf(u.type) < 0 && !HIDDEN_READ.test(u.key)).map(u =>
      fetchJSON(u.file).then(data => Object.assign({}, u, { data }), () => null)));
    this.units = units.filter(Boolean);
    this.units.forEach(u => this.register(u));
    if (HIDDEN_TYPES.indexOf('gali') < 0) this.galiToc = await fetchJSON('data/gali/toc.json').catch(() => null);
    const [sounds, say] = await Promise.all([fetchJSON('data/sounds.json').catch(() => null), fetchJSON('data/say.json').catch(() => ({}))]);
    this.sounds = sounds; this.say = say;
    await FullText.join(paper);
  },

  add(item) {
    if (this.items[item.id]) return;
    this.items[item.id] = item;
    this.order.push(item.id);
  },

  register(u) {
    u.itemIds = [];
    const d = u.data;
    const push = (it) => { this.add(it); u.itemIds.push(it.id); };
    if (u.type === 'friends') {
      (d.items || []).forEach(x => {
        push(Object.assign({ kind: 'friends', unit: u.key, en: x.phrase }, x));
        this.add({ id: 'w2:' + x.id, kind: 'w2', unit: u.key, base: x.id, en: x.quote, mn: x.quote_mn, src: 'Friends · ' + x.speaker });
      });
      // listening level: real short lines of the episode (hear → rebuild → see how it really sounds)
      (d.listening || []).forEach(x => push(Object.assign({ kind: 'hear', unit: u.key, en: x.line }, x)));
    } else if (u.type === 'gali') {
      (d.terms || []).forEach(x => push(Object.assign({ kind: 'gali_term', unit: u.key, en: x.term }, x)));
      (d.patterns || []).forEach(x => push(Object.assign({ kind: 'gali_pattern', unit: u.key, en: x.pattern }, x)));
      (d.layered || []).forEach(x => {
        push(Object.assign({ kind: 'layered', unit: u.key, en: x.full, mn: x.layers[x.layers.length - 1].mn }, x));
        this.add({ id: 'w2:' + x.id, kind: 'w2', unit: u.key, base: x.id, en: x.full, mn: x.layers[x.layers.length - 1].mn, src: 'Galí · p.' + x.page });
      });
    } else if (u.type === 'lecture') {
      (d.items || []).forEach(x => push(Object.assign({ kind: 'lecture', unit: u.key, en: x.term }, x)));
      (d.cards || []).forEach(x => push(Object.assign({ kind: 'insight', unit: u.key, en: x.key, mn: x.q }, x)));
      (d.myths || []).forEach(x => push(Object.assign({ kind: 'myth', unit: u.key, mn: x.claim }, x)));
    } else if (u.type === 'read') {        // 📖 the words are the unit's items; questions and writing tasks only belong to its lessons
      d.full = d.sents.map(s => s.c.map(c => c[0]).join(' '));
      d.words.forEach(x => push(Object.assign({ kind: 'rword', unit: u.key, en: x.phrase, quote: d.full[x.s], quote_mn: d.sents[x.s].mn }, x)));
      const task = it => { this.add(Object.assign({ unit: u.key }, it)); return it.id; };
      u.askIds = d.questions.map(x => task(Object.assign({ kind: 'rq', sent: d.full[x.s], sent_mn: d.sents[x.s].mn }, x)));
      u.buildIds = d.build.map(i => task({ id: 'r-' + d.id + '-b' + i, kind: 'rsent', c: d.sents[i].c, en: d.full[i], mn: d.sents[i].mn }));
      // a lecture text also has its logic chain: put the steps in order (Q.order)
      u.chainId = d.chain ? task(Object.assign({ id: 'r-' + d.id + '-c', kind: 'insight', en: d.chain.key, mn: d.chain.q }, d.chain)) : null;
      u.sumId = task(Object.assign({ id: 'r-' + d.id + '-sum', kind: 'rsum' }, d.summary));
    }
  },

  // the private paper file is opened again: its old units and items make room for the new ones
  unregister(u) {
    this.units = this.units.filter(x => x !== u);
    const mine = id => this.items[id].unit === u.key;
    this.order.filter(mine).forEach(id => { delete this.items[id]; });
    this.order = this.order.filter(id => this.items[id]);
  },

  unit(key) { return this.units.find(u => u.key === key); },
  get(id) { return this.items[id]; },
  ofKind(kind) { return this.order.map(id => this.items[id]).filter(it => it.kind === kind); }
};

/* data/index.json also lists a hash of every data file (scripts/build_index.py). A file is asked for as <file>?v=<hash>, so sw.js can answer
   from the phone without asking the network. Only the index itself is refreshed at each start (new content = the next start).
   Before v1.22.0 every start asked the server about ~90 files: 6–9 s on a slow connection. */
let indexPromise = null;
function fileIndex() {
  return indexPromise || (indexPromise = fetch('data/index.json', { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('data/index.json ' + r.status);
    return r.json();
  }).catch(e => { indexPromise = null; throw e; }));
}

async function fetchJSON(url) {
  const idx = await fileIndex(), v = idx.files && idx.files[url];
  const r = v ? await fetch(url + '?v=' + v) : await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}
