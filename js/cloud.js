/* cloud.js — automatic progress backup on the server (Firebase Realtime DB, same project as the leaderboard).
   Each phone gets a secret recovery code (e.g. K7QM-4TZP-9WXA). The whole progress is stored as one JSON string at
   /backups/<sha256 of the code>; nobody can list /backups, so only someone who knows the code can read it.
   A new phone (or a reinstalled app) types the code and gets everything back.
   Copies with the same code share one record: sync() first takes over what another copy saved, so they never overwrite each other.
   DB rule needed:  "backups": { "$id": { ".read": "auth != null", ".write": "auth != null", ".validate": ... } } */
'use strict';

const CLOUD_ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   // no 0/O, 1/I/L: easy to copy by hand

const Cloud = {
  _timer: null,
  _busy: false,
  dirty: false,
  dirtyAt: 0,        // since when something is not uploaded yet
  status: '',        // '' | 'ok' | 'denied' | 'offline' | 'error'

  info() { return State.data.cloud; },
  usable() { return !!(State.data.profile.name && window.crypto && crypto.subtle && window.TextEncoder); },

  newCode() {
    const a = new Uint32Array(12);
    crypto.getRandomValues(a);
    let s = '';
    a.forEach(x => { s += CLOUD_ALPHA[x % CLOUD_ALPHA.length]; });
    return this.format(s);
  },
  norm(code) { return String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); },
  format(code) { return this.norm(code).replace(/(.{4})(?=.)/g, '$1-'); },
  valid(code) { const n = this.norm(code); return n.length === 12 && [...n].every(c => CLOUD_ALPHA.indexOf(c) >= 0); },

  async url(code) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fge-backup:' + this.norm(code)));
    const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    const a = await Rank.token();
    return FIREBASE.db + '/backups/' + hex + '.json?auth=' + encodeURIComponent(a.idToken);
  },

  // called from State.save(): send a copy a little later (many saves in a row = one upload)
  schedule(ms) {
    if (!this.dirty) { this.dirty = true; this.dirtyAt = Date.now(); }
    clearTimeout(this._timer);
    // answering without a pause must not put the upload off for ever: once a minute at least
    const wait = ms == null ? Math.min(15000, Math.max(0, this.dirtyAt + 60000 - Date.now())) : ms;
    this._timer = setTimeout(() => this.push().catch(() => {}), wait);
  },

  /* Has another copy with this code saved since our last contact? (cloud.at = the `t` of the record we wrote or read last.)
     Then add its progress to ours. */
  async sync(url) {
    const c = State.data.cloud, get = async u => {
      const res = await fetch(u, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'denied' : 'net');
      return res.json();
    };
    const t = await get(url.replace('.json?', '/t.json?'));
    if (!t || t === c.at) return;
    const rec = await get(url);
    if (!rec || !rec.d) return;
    State.mergeFrom(JSON.parse(rec.d).data);
    c.at = rec.t;
    // show the new numbers, unless the user is in the middle of something
    if (/^(#\/?|#\/u\/.+)?$/.test(location.hash) && !document.querySelector('.sheet, .celebrate')) route();
  },

  async push() {
    if (!this.usable()) return false;
    if (!navigator.onLine) { this.status = 'offline'; return false; }
    if (this._busy) { this.schedule(5000); return false; }
    this._busy = true;
    try {
      const c = State.data.cloud;
      if (!this.valid(c.code)) { c.code = this.newCode(); State.save(true); }
      const url = await this.url(c.code), t = Date.now();
      if (!document.hidden) await this.sync(url);        // (no time for it while the app is closing; the next sync joins both)
      this.dirty = false;
      const body = JSON.stringify({ d: State.exportText(), t, v: APP_VERSION });
      const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
      if (res.status === 401 || res.status === 403) { this.status = 'denied'; this.dirty = true; return false; }
      if (!res.ok) throw new Error('backup ' + res.status);
      c.at = t;
      State.save(true);
      this.status = 'ok';
      return true;
    } catch (e) {
      this.status = !navigator.onLine ? 'offline' : e && e.message === 'denied' ? 'denied' : 'error';
      this.dirty = true;
      throw e;
    } finally {
      this._busy = false;
    }
  },

  // load the progress saved under a code and make it this phone's progress
  async restore(code) {
    if (!this.valid(code)) throw new Error('bad-code');
    const res = await fetch(await this.url(code), { cache: 'no-store' });
    if (res.status === 401 || res.status === 403) throw new Error('denied');
    if (!res.ok) throw new Error('net');
    const rec = await res.json();
    if (!rec || !rec.d) throw new Error('not-found');
    State.importText(rec.d, true);
    State.data.cloud.code = this.format(code);
    State.data.cloud.at = rec.t || Date.now();
    State.save(true);
    this.status = 'ok';
    return true;
  }
};

/* Ask for a recovery code and restore. en = English texts (welcome screen). Resolves true when restored. */
async function restoreFromCode(en) {
  const T = en
    ? { title: 'Restore with your code', text: 'Type the 12-character recovery code you saved (e.g. K7QM-4TZP-9WXA).',
        ok: '☁️ Restore', cancel: 'Cancel', bad: 'The code has 12 letters/numbers — please check it',
        nf: 'No backup found for this code', net: 'Could not reach the server — check the internet', done: '✅ Progress restored!' }
    : { title: '🔑 Кодоор сэргээх', text: 'Хадгалж авсан 12 тэмдэгттэй кодоо бичнэ үү (ж: K7QM-4TZP-9WXA).',
        ok: '☁️ Сэргээх', cancel: 'Болих', bad: 'Код 12 үсэг/тоотой — дахин шалгана уу',
        nf: 'Энэ кодоор нөөц олдсонгүй', net: 'Сервертэй холбогдож чадсангүй — интернэтээ шалгана уу', done: '✅ Явц сэргээгдлээ!' };
  const inp = h('input.text-in.mono.code-in', { type: 'text', maxlength: 16, placeholder: 'XXXX-XXXX-XXXX', autocomplete: 'off',
    autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  setTimeout(() => inp.focus(), 300);
  const v = await askSheet({ emoji: '🔑', title: T.title, text: T.text, extra: inp,
    buttons: [{ label: T.ok, cls: 'primary', value: 'go' }, { label: T.cancel, cls: 'ghost', value: null }] });
  if (v !== 'go') return false;
  if (!Cloud.valid(inp.value)) { toast(T.bad, 3000); return false; }
  if (!en && State.data.xp > 0 && Cloud.norm(inp.value) !== Cloud.norm(State.data.cloud.code) &&
      !confirm('Энэ утсан дээрх одоогийн явцыг кодны нөөцөөр солих уу?')) return false;
  try {
    await Cloud.restore(inp.value);
  } catch (e) {
    const m = e && e.message;
    toast(m === 'not-found' ? T.nf : m === 'bad-code' ? T.bad : m === 'denied' ? '⚠️ Server not ready (Firebase rule)' : T.net, 3500);
    return false;
  }
  applyTheme();
  toast(T.done, 2600);
  return true;
}
