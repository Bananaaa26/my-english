/* rank.js — shared leaderboard (Firebase Realtime Database over plain REST, no SDK).
   Only name, avatar, XP, this week's XP, streak and level leave the phone; all other progress stays local.
   Security rules (Firebase console): anyone may read /scores, each anonymous user may write only /scores/<own uid>. */
'use strict';

const FIREBASE = {
  apiKey: 'AIzaSyCx8A95V7wNyq6cg_1jBW0uoeOYP4b0_Fk',   // public by design; the database rules do the protecting
  db: 'https://my-english-rank-6adf9-default-rtdb.asia-southeast1.firebasedatabase.app'
};
const AUTH_KEY = 'fge_rank_auth';   // kept apart from progress, so a backup restored on another phone gets its own id

const Rank = {
  _timer: null,
  _last: '',
  _rows: null,      // the table as last loaded
  clash: '',        // my name stands in the table with more XP: 'me' = my own other copy (Safari / home screen), 'other' = somebody else

  enabled() { return State.data.settings.rank !== false && !!State.data.profile.name; },

  // ---- anonymous sign-in (token lasts 1 h, refreshed with the refresh token) ----
  async token() {
    let a = null;
    try { a = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { a = null; }
    if (a && a.idToken && a.exp > Date.now() + 60e3) return a;
    let res, j;
    if (a && a.refreshToken) {
      res = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FIREBASE.apiKey, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: a.refreshToken })
      });
      if (res.ok) {
        j = await res.json();
        a = { uid: j.user_id, idToken: j.id_token, refreshToken: j.refresh_token, exp: Date.now() + (+j.expires_in) * 1000 };
      } else a = null;
    } else a = null;
    if (!a) {
      res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + FIREBASE.apiKey, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
      });
      if (!res.ok) throw new Error('sign-in ' + res.status);
      j = await res.json();
      a = { uid: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (+j.expiresIn) * 1000 };
    }
    localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    return a;
  },
  myUid() {
    try { return (JSON.parse(localStorage.getItem(AUTH_KEY) || 'null') || {}).uid || null; } catch (e) { return null; }
  },

  // ---- one row per name (the user's request, 2026-12-30) ----
  norm(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); },
  // the same person on another browser has the same recovery code: a one-way id made from it tells the copies from other people
  async owner() {
    if (!Cloud.usable()) return '';
    const c = State.data.cloud;
    if (!Cloud.valid(c.code)) { c.code = Cloud.newCode(); State.save(true); }
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fge-owner:' + Cloud.norm(c.code)));
    return Array.from(new Uint8Array(buf)).slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join('');
  },
  // does a row with this name belong to somebody else? (asked before a name is saved)
  async taken(name) {
    const rows = await this.rows(), me = this.myUid(), own = State.data.cloud.code ? await this.owner() : '';
    return rows.some(r => this.norm(r.name) === this.norm(name) && r.uid !== me && !(own && r.owner === own));
  },
  // a before b: more XP first (the uid decides a tie, so that two phones never both step back)
  before(a, b) { return a.xp !== b.xp ? a.xp > b.xp : a.uid < b.uid; },

  // ---- week = Monday..Sunday ----
  weekKey(key) {
    key = key || today();
    const p = key.split('-').map(Number);
    const dow = (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7;   // Monday = 0
    return addDays(key, -dow);
  },
  weekXp() {
    const start = this.weekKey();
    let sum = 0;
    for (let k = start; k <= today(); k = addDays(k, 1)) sum += (State.data.days[k] && State.data.days[k].xp) || 0;
    return Math.min(sum, State.data.xp);
  },
  payload() {
    const L = Game.levelInfo(State.data.xp), pf = State.data.profile;
    return {
      name: pf.name.slice(0, 20), avatar: (pf.avatar || '🙂').slice(0, 8),
      xp: Math.floor(State.data.xp), week: this.weekKey(), weekXp: Math.floor(this.weekXp()),
      streak: Game.streak(), level: L.level, title: L.title.slice(0, 20), updated: Date.now()
    };
  },

  // ---- send my score (debounced; skipped when nothing changed) ----
  schedule(ms) {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.push().catch(() => {}), ms == null ? 15000 : ms);
  },
  async push(force) {
    if (!this.enabled() || !navigator.onLine) return;
    const p = this.payload();
    const sig = JSON.stringify(Object.assign({}, p, { updated: 0 }));
    if (!force && sig === this._last) return;
    const a = await this.token();
    const url = FIREBASE.db + '/scores/' + a.uid + '.json?auth=' + encodeURIComponent(a.idToken);
    p.owner = await this.owner();
    // the same name with more XP: that row stays, mine goes (while the app is closing there is no time to load the table again)
    const rows = document.hidden && this._rows ? this._rows : await this.rows();
    const top = rows.find(r => r.uid !== a.uid && this.norm(r.name) === this.norm(p.name) && this.before(r, { xp: p.xp, uid: a.uid }));
    this.clash = !top ? '' : top.owner && top.owner !== p.owner ? 'other' : 'me';
    if (top) {
      if (rows.some(r => r.uid === a.uid)) {
        const del = await fetch(url, { method: 'DELETE', keepalive: true });
        if (!del.ok) throw new Error('delete ' + del.status);
        this._rows = rows.filter(r => r.uid !== a.uid);
      }
      this._last = sig;
      return;
    }
    const res = await fetch(url, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: true
    });
    if (!res.ok) throw new Error('save ' + res.status);
    this._last = sig;
  },
  async leave() {
    clearTimeout(this._timer);
    const uid = this.myUid();
    if (!uid) return;
    const a = await this.token();
    await fetch(FIREBASE.db + '/scores/' + a.uid + '.json?auth=' + encodeURIComponent(a.idToken), { method: 'DELETE' });
    this._last = '';
  },

  async rows() {
    const res = await fetch(FIREBASE.db + '/scores.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('load ' + res.status);
    const all = (await res.json()) || {};
    return (this._rows = Object.keys(all).map(uid => Object.assign({}, all[uid], { uid })));
  },
  // the table as shown: of rows with the same name only the one with the most XP
  async list() {
    const wk = this.weekKey(), best = {};
    (await this.rows()).forEach(r => { const k = this.norm(r.name); if (!best[k] || this.before(r, best[k])) best[k] = r; });
    return Object.keys(best).map(k => Object.assign({}, best[k], { weekXp: best[k].week === wk ? (best[k].weekXp || 0) : 0 }));
  }
};

/* ---------- screen #/rank ---------- */
function viewRank(view, mode) {
  mode = mode === 'all' ? 'all' : 'week';
  const box = h('div.rank-list', h('div.loading', h('div.spinner'), 'Ачаалж байна…'));
  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/') }, '‹'),
      h('h1.page-title', '🏆 Ранк')),
    h('div.seg.rank-seg',
      h('button' + (mode === 'week' ? '.on' : ''), { type: 'button', onclick: () => go('#/rank') }, 'Энэ 7 хоног'),
      h('button' + (mode === 'all' ? '.on' : ''), { type: 'button', onclick: () => go('#/rank/all') }, 'Нийт XP')),
    box,
    h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go('#/rules') }, 'ℹ️ Оноо ба ранкийн дүрэм'));

  if (!State.data.profile.name) { box.innerHTML = ''; box.append(h('p.muted', 'Эхлээд нэрээ оруулна уу.')); return; }
  if (State.data.settings.rank === false) {
    box.innerHTML = '';
    box.append(h('div.card', h('p', 'Та ранкад оролцохгүй гэж тохируулсан байна.'),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { State.data.settings.rank = true; State.save(); Rank.push(true).catch(() => {}).then(() => go('#/rank')); } }, '🏆 Ранкад нэгдэх')));
    return;
  }

  Rank.push(true).catch(() => {}).then(() => Rank.list()).then(rows => {
    const uid = Rank.myUid(), myName = Rank.norm(State.data.profile.name);
    const mine = r => r.uid === uid || (Rank.clash === 'me' && Rank.norm(r.name) === myName);
    const key = mode === 'week' ? 'weekXp' : 'xp';
    rows.sort((a, b) => (b[key] - a[key]) || (b.xp - a.xp) || ((a.name || '') < (b.name || '') ? -1 : 1));
    box.innerHTML = '';
    if (Rank.clash === 'other') box.append(h('div.card', h('p', '«' + State.data.profile.name + '» гэсэн нэртэй, илүү оноотой хүн байна. Ранкад орохын тулд нэрээ солиорой. Явц тань хэвээр үлдэнэ.'),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => go('#/profile') }, '✏️ Нэрээ солих')));
    if (!rows.length) { box.append(h('p.muted', 'Одоогоор хэн ч алга.')); return; }
    let place = 0, prev = null;
    rows.forEach((r, i) => {
      if (r[key] !== prev) { place = i + 1; prev = r[key]; }
      const medal = ['🥇', '🥈', '🥉'][place - 1] || String(place);
      box.append(h('div.rank-row' + (mine(r) ? '.me' : ''),
        h('span.rank-place', medal),
        h('span.rank-ava', r.avatar || '🙂'),
        h('span.rank-who', h('b', r.name + (mine(r) ? ' (та)' : '')),
          h('span.small.muted', 'Lv' + r.level + ' · ' + r.title + (r.streak ? ' · 🔥' + r.streak : ''))),
        h('span.rank-xp', String(r[key]), h('small', ' XP'))));
    });
    box.append(h('p.foot-note', mode === 'week' ? '7 хоног бүрийн Даваа гаригт 0-ээс эхэлнэ.' : 'Анх эхэлснээс хойших нийт XP.'));
  }).catch(() => {
    box.innerHTML = '';
    box.append(h('div.card', h('p', '📡 Ранк ачаалж чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.'),
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => go(mode === 'all' ? '#/rank/all' : '#/rank') }, '🔄 Дахин')));
  });
}
