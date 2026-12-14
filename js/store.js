/* store.js — saved progress (localStorage) and the content registry */
'use strict';

const STORE_KEY = 'fge_v1';

function defaultState() {
  return {
    v: 1,
    created: today(),
    settings: { theme: 'auto', newPerDay: 15, sound: true },
    xp: 0,
    items: {},     // id -> {s, due, n, ok, bad, m, added, last}
    days: {},      // 'YYYY-MM-DD' -> {xp, newN, writeN, sk:{listen,speak,read,write}, goal}
    lessons: {},   // 'friends/s01e01:1' -> {best, done, date}
    fav: {},       // unit key -> item id
    layered: {},   // layered id -> {myMn, myEn}
    opened: {},    // unit key -> last opened (ms)
    pickSeason: 1, // last season shown in the episode picker
    couple: { me: 0, wife: 0 },   // stage 2 (📺 watch mode)
    listenLevel: 1,               // stage 2
    writings: []                  // stage 3
  };
}

const State = {
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { d = null; }
    this.data = this.merge(d);
  },
  merge(d) {
    const base = defaultState();
    if (!d || typeof d !== 'object') return base;
    for (const k in base) if (d[k] === undefined) d[k] = base[k];
    d.settings = Object.assign(base.settings, d.settings || {});
    return d;
  },
  save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); }
    catch (e) { toast('⚠️ Хадгалж чадсангүй: ' + e.message, 4000); }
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
  importText(text) {
    const obj = JSON.parse(text);
    const d = obj && obj.data ? obj.data : obj;
    if (!d || typeof d !== 'object' || !d.items || !d.settings) throw new Error('Энэ апп-ын экспорт биш байна');
    this.data = this.merge(d);
    this.save();
  },
  reset() { this.data = defaultState(); this.save(); }
};

/* ---------- content ----------
   Every exercisable thing is an "item" with a kind:
   friends | gali_term | gali_pattern | layered | w2
   w2 items (write English from Mongolian) are derived from Friends quotes and layered sentences. */
const Content = {
  units: [],        // [{key, type, label, title, data, itemIds}]
  galiToc: null,    // data/gali/toc.json: every chapter & section (for the picker)
  items: {},        // id -> item
  order: [],        // ids in content order

  async load() {
    const idx = await fetchJSON('data/index.json');
    const units = await Promise.all(idx.units.map(u =>
      fetchJSON(u.file).then(data => Object.assign({}, u, { data }), () => null)));
    this.units = units.filter(Boolean);
    this.units.forEach(u => this.register(u));
    this.galiToc = await fetchJSON('data/gali/toc.json').catch(() => null);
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
    } else if (u.type === 'gali') {
      (d.terms || []).forEach(x => push(Object.assign({ kind: 'gali_term', unit: u.key, en: x.term }, x)));
      (d.patterns || []).forEach(x => push(Object.assign({ kind: 'gali_pattern', unit: u.key, en: x.pattern }, x)));
      (d.layered || []).forEach(x => {
        push(Object.assign({ kind: 'layered', unit: u.key, en: x.full, mn: x.layers[x.layers.length - 1].mn }, x));
        this.add({ id: 'w2:' + x.id, kind: 'w2', unit: u.key, base: x.id, en: x.full, mn: x.layers[x.layers.length - 1].mn, src: 'Galí · p.' + x.page });
      });
    } else if (u.type === 'lecture') {
      (d.items || []).forEach(x => push(Object.assign({ kind: 'lecture', unit: u.key, en: x.term }, x)));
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
