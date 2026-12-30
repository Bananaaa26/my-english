/* store.js — saved progress (localStorage) and the content registry */
'use strict';

const STORE_KEY = 'fge_v1';
const PREV_KEY = 'fge_v1_prev';   // yesterday's copy: used if the main save is ever unreadable

function defaultState() {
  return {
    v: 1,
    created: today(),
    profile: { name: '', avatar: '' },   // shown on home; progress stays on this phone
    settings: { theme: 'auto', newPerDay: 15, sound: true, rank: true, autoplay: true, dictType: 'tiles', talkRate: 1, speakRate: 1 },
    xp: 0,
    items: {},     // id -> {s, due, n, ok, bad, m, added, last}
    days: {},      // 'YYYY-MM-DD' -> {xp, newN, writeN, sk:{listen,speak,read,write}, goal}
    lessons: {},   // 'friends/s01e01:1' -> {best, done, date, n: items asked}
    runs: {},      // lesson left half-way: lesson key -> {i, q: [[id, mode]] still to ask, bad, asked, ok, n, xp, max}, see Session.saveRun
    fav: {},       // unit key -> item id
    layered: {},   // layered id -> {myMn, myEn}
    opened: {},    // unit key -> last opened (ms)
    pickSeason: 1, // last season shown in the episode picker
    couple: { me: 0, wife: 0 },   // stage 2 (📺 watch mode)
    listenLevel: 1,               // stage 2
    writings: [],                 // stage 3
    backupAt: null,               // last time a backup file was saved
    talks: {},                    // 🎧 talk id -> {n: times listened to the end, r: ok|half|no, last, xpDay, pos: seconds, where it was left}
    talkLast: null,               // last talk played
    speak: {},                    // 🎙️ line key -> {r: ok|half|no, best: % understood by speech recognition, n: recordings, day: last XP day}
    speakPos: {},                 // 🎙️ set key -> line index where it was left
    speakLast: null,              // '<set key>|<line index>' last practised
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
    if (!quiet && window.Cloud && this.data.profile.name) Cloud.schedule();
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

  // Save progress as a file (iPhone: share sheet → "Save to Files" / Google Drive; computer: download)
  async backupFile() {
    const who = (this.data.profile.name || '').replace(/[\\/:*?"<>|\s]+/g, '_');
    const name = 'english-progress-' + (who ? who + '-' : '') + today() + '.json';
    const text = this.exportText();
    const mark = () => { this.data.backupAt = today(); this.save(); };
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        mark(); return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;   // user closed the share sheet
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    mark(); return true;
  },

  // days since the last backup of any kind (file or server)
  daysSinceBackup() {
    const days = [];
    if (this.data.backupAt) days.push(Math.round((new Date(today()) - new Date(this.data.backupAt)) / 864e5));
    if (this.data.cloud && this.data.cloud.at) days.push(Math.floor((Date.now() - this.data.cloud.at) / 864e5));
    return days.length ? Math.min.apply(null, days) : Infinity;
  }
};

/* ---------- content ----------
   Every exercisable thing is an "item" with a kind:
   friends | gali_term | gali_pattern | layered | w2 | lecture (term) | insight (logic card) | myth (true/false)
   w2 items (write English from Mongolian) are derived from Friends quotes and layered sentences. */
// Sources switched off for now (the user asked 2026-12-29): not loaded, so they are nowhere in the app — home, reviews, ∞.
// Their files and the user's progress stay; empty this list to bring everything back at once.
const HIDDEN_TYPES = ['gali', 'lecture'];

const Content = {
  units: [],        // [{key, type, label, title, data, itemIds}]
  galiToc: null,    // data/gali/toc.json: every chapter & section (for the picker)
  sounds: null,     // data/sounds.json: the 10 sound rules of spoken English (Friends listening level)
  say: {},          // data/say.json: line -> [as it sounds, [[words, as they sound, Mongolian letters], …]] (scripts/make_say.py)
  items: {},        // id -> item
  order: [],        // ids in content order

  async load() {
    const idx = await fetchJSON('data/index.json');
    const units = await Promise.all(idx.units.filter(u => HIDDEN_TYPES.indexOf(u.type) < 0).map(u =>
      fetchJSON(u.file).then(data => Object.assign({}, u, { data }), () => null)));
    this.units = units.filter(Boolean);
    this.units.forEach(u => this.register(u));
    if (HIDDEN_TYPES.indexOf('gali') < 0) this.galiToc = await fetchJSON('data/gali/toc.json').catch(() => null);
    const [sounds, say] = await Promise.all([fetchJSON('data/sounds.json').catch(() => null), fetchJSON('data/say.json').catch(() => ({}))]);
    this.sounds = sounds; this.say = say;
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
    }
  },

  unit(key) { return this.units.find(u => u.key === key); },
  get(id) { return this.items[id]; },
  ofKind(kind) { return this.order.map(id => this.items[id]).filter(it => it.kind === kind); }
};

async function fetchJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}
