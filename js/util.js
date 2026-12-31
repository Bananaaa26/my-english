/* util.js — DOM, date, text comparison, speech, sounds, confetti */
'use strict';

/* ---------- DOM ---------- */
function $(sel, root) { return (root || document).querySelector(sel); }

// h('div.card', {onclick: fn}, 'text', childEl, [more])
function h(tag, attrs) {
  const parts = tag.split('.');
  const el = document.createElement(parts[0] || 'div');
  if (parts.length > 1) el.className = parts.slice(1).join(' ');
  let start = 1;
  if (attrs && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs)) {
    start = 2;
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'class') el.className += ' ' + v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (let i = start; i < arguments.length; i++) appendKids(el, arguments[i]);
  return el;
}
function appendKids(el, kid) {
  if (kid == null || kid === false) return;
  if (Array.isArray(kid)) { kid.forEach(k => appendKids(el, k)); return; }
  el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- dates (local time, YYYY-MM-DD) ---------- */
function dateKey(d) {
  d = d || new Date();
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}
function today() { return dateKey(new Date()); }
function addDays(key, n) {
  const p = key.split('-').map(Number);
  return dateKey(new Date(p[0], p[1] - 1, p[2] + n));
}

/* ---------- random ---------- */
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

/* ---------- text normalisation & word diff ----------
   Ignores case, punctuation and contractions (gonna = going to, don't = do not). */
const CONTRACTIONS = {
  "gonna": "going to", "wanna": "want to", "gotta": "got to", "gimme": "give me",
  "kinda": "kind of", "sorta": "sort of", "lemme": "let me", "outta": "out of",
  "c'mon": "come on", "y'know": "you know", "'cause": "because", "cause": "because",
  "can't": "can not", "cannot": "can not", "won't": "will not", "shan't": "shall not",
  "ain't": "is not", "let's": "let us", "ok": "okay", "o.k.": "okay",
  // the same contractions typed without the apostrophe
  "dont": "do not", "doesnt": "does not", "didnt": "did not", "isnt": "is not", "arent": "are not",
  "wasnt": "was not", "werent": "were not", "havent": "have not", "hasnt": "has not", "hadnt": "had not",
  "couldnt": "could not", "wouldnt": "would not", "shouldnt": "should not", "cant": "can not", "wont": "will not",
  "im": "i am", "youre": "you are", "theyre": "they are", "ive": "i have", "youve": "you have",
  "weve": "we have", "theyve": "they have", "thats": "that is", "whats": "what is", "theres": "there is",
  "its": "it is", "hes": "he is", "shes": "she is", "wheres": "where is", "whos": "who is",
  "youll": "you will", "itll": "it will", "itd": "it would", "youd": "you would"
};
const S_PRONOUNS = ['it', 'he', 'she', 'that', 'there', 'what', 'here', 'who', 'where', 'how', 'this', 'everything', 'nothing', 'something'];

function normWord(w) {
  w = w.toLowerCase().replace(/[‘’ʼ`]/g, "'");
  w = w.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
  if (w === "'cause") return ['because'];
  w = w.replace(/^'+|'+$/g, '');
  if (!w) return [];
  if (CONTRACTIONS[w]) return CONTRACTIONS[w].split(' ');
  let m;
  if ((m = w.match(/^(.+)n't$/))) return [m[1], 'not'];
  if ((m = w.match(/^(.+)'re$/))) return [m[1], 'are'];
  if ((m = w.match(/^(.+)'ve$/))) return [m[1], 'have'];
  if ((m = w.match(/^(.+)'ll$/))) return [m[1], 'will'];
  if ((m = w.match(/^(.+)'d$/))) return [m[1], 'would'];
  if ((m = w.match(/^(.+)'m$/))) return [m[1], 'am'];
  if ((m = w.match(/^(.+)'s$/)) && S_PRONOUNS.indexOf(m[1]) >= 0) return [m[1], 'is'];
  return [w.replace(/'/g, '')];
}

// Split text into display words, each with normalised sub-tokens.
function tokenize(text) {
  const words = String(text).replace(/[—–]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  return words.map(w => ({ raw: w, norm: normWord(w) })).filter(t => t.norm.length);
}

function lcsPairs(a, b) {
  const n = a.length, m = b.length;
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/* compareText(target, typed) → {accuracy, target:[{raw, ok}], typed:[{raw, extra}], exact}
   accuracy = share of target words the user wrote. */
function compareText(target, typed) {
  const T = tokenize(target), U = tokenize(typed);
  const tFlat = [], tOwner = [], uFlat = [], uOwner = [];
  T.forEach((t, i) => t.norm.forEach(n => { tFlat.push(n); tOwner.push(i); }));
  U.forEach((u, i) => u.norm.forEach(n => { uFlat.push(n); uOwner.push(i); }));
  const pairs = lcsPairs(tFlat, uFlat);
  const tHit = new Array(tFlat.length).fill(false), uHit = new Array(uFlat.length).fill(false);
  pairs.forEach(p => { tHit[p[0]] = true; uHit[p[1]] = true; });
  const tOk = T.map(() => true), uExtra = U.map(() => false);
  tFlat.forEach((_, k) => { if (!tHit[k]) tOk[tOwner[k]] = false; });
  uFlat.forEach((_, k) => { if (!uHit[k]) uExtra[uOwner[k]] = true; });
  const okCount = tOk.filter(Boolean).length;
  return {
    accuracy: T.length ? okCount / T.length : 0,
    exact: okCount === T.length && !uExtra.some(Boolean),
    target: T.map((t, i) => ({ raw: t.raw, ok: tOk[i] })),
    typed: U.map((u, i) => ({ raw: u.raw, extra: uExtra[i] }))
  };
}

// Words of `cur` that are new compared with `prev` (for layered sentences).
function addedWords(prev, cur) {
  const P = tokenize(prev), C = tokenize(cur);
  const pF = [], cF = [], cOwner = [];
  P.forEach(t => t.norm.forEach(n => pF.push(n)));
  C.forEach((t, i) => t.norm.forEach(n => { cF.push(n); cOwner.push(i); }));
  const hit = new Array(cF.length).fill(false);
  lcsPairs(pF, cF).forEach(p => { hit[p[1]] = true; });
  const isNew = C.map(() => false);
  cF.forEach((_, k) => { if (!hit[k]) isNew[cOwner[k]] = true; });
  return C.map((t, i) => ({ raw: t.raw, isNew: isNew[i] }));
}

function sameAnswer(a, b) {
  const r = compareText(a, b);
  return r.exact;
}

/* Render a diff: target words (missing = red) and the user's words (extra = yellow). */
function diffView(res) {
  return h('div.diff',
    h('div.diff-row', h('span.diff-label', 'Зөв: '),
      res.target.map(w => h('span.w' + (w.ok ? '' : '.miss'), w.raw))),
    h('div.diff-row', h('span.diff-label', 'Таных: '),
      res.typed.length ? res.typed.map(w => h('span.w' + (w.extra ? '.extra' : ''), w.raw)) : h('span.muted', '(хоосон)')),
    h('div.diff-acc', 'Нарийвчлал: ' + Math.round(res.accuracy * 100) + '%'));
}

/* Sentence with a blank where `part` was. */
function clozeNode(sentence, part, fill) {
  const i = sentence.toLowerCase().indexOf(part.toLowerCase());
  if (i < 0) return h('span', sentence);
  return h('span', sentence.slice(0, i),
    h('span.blank' + (fill ? '.filled' : ''), fill || '    '),
    sentence.slice(i + part.length));
}

/* ---------- speech ----------
   Natural neural-voice MP3 clips (audio/clips.json, made by scripts/make_audio.py);
   the browser's built-in voice is only a fallback for texts without a clip. */
const SILENT_WAV = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

const Speech = {
  voice: null,
  clips: {},      // text -> mp3 path
  pack: null,     // texts with a recording in the private sound file (Set), see FullText in read.js
  blobs: {},      // source -> object URL (ready to play at once, also offline)
  order: [],      // the same sources, oldest first: only the last KEEP stay in memory
  KEEP: 60,
  loading: {},    // source -> promise of its URL
  audio: null,
  turn: 0,        // each say()/stop() is a new turn: a sound that arrives late must not play over the next one
  hushed: 0,      // when the phone's voice was last cancelled (ms)
  utter: [],      // iOS forgets an utterance nobody holds, and stays silent
  init() {
    if (!('speechSynthesis' in window)) return;
    this.choose();
    speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => this.choose());
  },
  choose() {
    const vs = speechSynthesis.getVoices().filter(v => /^en[-_]US/i.test(v.lang));
    this.voice = vs.find(v => /premium|enhanced|siri/i.test(v.name)) ||
      vs.find(v => /samantha|jenny|aria|google us/i.test(v.name)) || vs[0] || null;
  },
  async loadClips() {
    try { this.clips = await fetchJSON('audio/clips.json'); } catch (e) { this.clips = {}; }
  },
  // where the recording of a text is: an mp3 path, 'pack:<text>' or nothing
  source(text) {
    text = String(text || '').trim();
    return this.clips[text] || (this.pack && this.pack.has(text) ? 'pack:' + text : null);
  },
  // the recording as an object URL (null = could not be loaded)
  load(src) {
    if (this.blobs[src]) return Promise.resolve(this.blobs[src]);
    if (this.loading[src]) return this.loading[src];
    const get = src.indexOf('pack:') === 0 ? FullText.sound(src.slice(5)) : fetch(src).then(r => r.ok ? r.blob() : null);
    return this.loading[src] = get.catch(() => null).then(b => {
      delete this.loading[src];
      if (!b) return null;
      this.order.push(src);
      if (this.order.length > this.KEEP) {        // hundreds of sounds in memory make a phone slow
        const i = this.order.findIndex(k => !this.audio || this.audio.src !== this.blobs[k]), old = this.order.splice(i, 1)[0];
        URL.revokeObjectURL(this.blobs[old]); delete this.blobs[old];
      }
      return this.blobs[src] = URL.createObjectURL(b);
    });
  },
  prefetch(texts) { texts.forEach(t => { const src = this.source(t); if (src) this.load(src); }); },
  // iOS lets an <audio> element play later (outside a tap) only if it first played inside a tap.
  // Call this from the tap that starts a session, so the first question can speak by itself.
  unlock() {
    if (!this.audio) this.audio = new Audio();
    const a = this.audio;
    if (a.src && !a.paused) return;
    a.src = SILENT_WAV;
    a.play().catch(() => {});
  },
  // speak by itself when a question opens (Settings → "Read English aloud")
  auto(text) {
    if (State.data.settings.autoplay === false || !text) return;
    this.say(text, 1);
  },
  stop() {
    this.turn++;
    if (this.audio) this.audio.pause();
    if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) { speechSynthesis.cancel(); this.hushed = Date.now(); }
  },
  say(text, rate) {
    text = String(text || '').trim();
    if (!text) return;
    this.stop();
    rate = rate || 1;
    const n = this.turn, src = this.source(text);
    if (!src) return this.tts(text, rate);
    if (this.blobs[src]) return this.play(this.blobs[src], text, rate);
    this.unlock();                       // still inside the tap; the real sound follows when it is here
    const late = setTimeout(() => { if (n === this.turn) { this.turn++; this.tts(text, rate); } }, 5000);
    this.load(src).then(url => {
      clearTimeout(late);
      if (n !== this.turn) return;
      if (url) this.play(url, text, rate); else this.tts(text, rate);
    });
  },
  play(url, text, rate) {
    if (!this.audio) this.audio = new Audio();
    const a = this.audio, n = this.turn;
    a.src = url;
    a.defaultPlaybackRate = rate; a.playbackRate = rate;
    a.play().catch(async err => {
      if (n !== this.turn || !err || err.name === 'AbortError') return;
      // a browser that refuses a blob: address gets the file itself, or the sound as a data: address
      const src = this.source(text);
      const plain = url.indexOf('blob:') !== 0 || err.name !== 'NotSupportedError' || !src ? null : src.indexOf('pack:') === 0 ? await this.dataURL(src) : src;
      if (n !== this.turn) return;
      if (plain) this.play(plain, text, rate); else this.tts(text, rate);
    });
  },
  dataURL(src) {
    return FullText.sound(src.slice(5)).then(b => b && new Promise(ok => {
      const r = new FileReader();
      r.onload = () => ok(r.result); r.onerror = () => ok(null);
      r.readAsDataURL(b);
    })).catch(() => null);
  },
  /* The phone's own voice. It can stay silent without any error: right after cancel(), when it was paused in the background, or in
     a long sentence. So: short pieces, a pause after cancel(), one more try, and a message when nothing is heard. */
  tts(text, rate) {
    if (!('speechSynthesis' in window)) { toast('Энэ хөтөч дуу унших боломжгүй'); return; }
    const S = speechSynthesis, n = this.turn;
    if (!this.voice) this.choose();
    let begun = false;
    const speak = last => {
      if (n !== this.turn) return;
      S.resume();
      this.utter = speechParts(text).map(t => {
        const u = new SpeechSynthesisUtterance(t);
        u.lang = 'en-US'; u.rate = rate || 1;
        if (this.voice) u.voice = this.voice;
        u.onstart = u.onend = () => { begun = true; };
        return u;
      });
      this.utter.forEach(u => S.speak(u));
      setTimeout(() => {
        if (begun || n !== this.turn || document.hidden) return;
        S.cancel();
        if (last) toast('🔇 Дуу гарсангүй. Утасныхаа дуугүй горимыг унтраагаад дахин дараарай', 4000);
        else setTimeout(() => speak(true), 200);
      }, 2000);
    };
    if (Date.now() - this.hushed < 150) setTimeout(() => speak(false), 150); else speak(false);
  }
};

// a long sentence in pieces of at most ~180 letters, cut after , ; : or between words
function speechParts(text) {
  const out = [];
  while (text.length > 180) {
    const head = text.slice(0, 180), stop = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '), head.lastIndexOf('. '));
    let at = stop > 60 ? stop + 1 : head.lastIndexOf(' ');
    if (at < 1) at = 180;
    out.push(text.slice(0, at).trim()); text = text.slice(at).trim();
  }
  if (text) out.push(text);
  return out;
}

function speakBtn(text, label) {
  return h('button.btn-icon.speak', {
    type: 'button', 'aria-label': 'Сонсох',
    onclick: (e) => { e.stopPropagation(); Speech.say(text, 1); }
  }, label || '🔊');
}

/* ---------- sound effects (Web Audio, no files) ---------- */
const Sfx = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      this.ctx = new C();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(freq, start, dur, type, vol) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol || 0.18, c.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g); g.connect(c.destination);
    o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
  },
  play(kind) {
    if (!State.data.settings.sound) return;
    if (!this.ensure()) return;
    if (kind === 'ok') { this.tone(660, 0, 0.12); this.tone(990, 0.09, 0.18); }
    else if (kind === 'bad') { this.tone(220, 0, 0.25, 'triangle', 0.2); }
    else if (kind === 'done') { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.1, 0.25)); }
    else if (kind === 'tap') { this.tone(440, 0, 0.05, 'sine', 0.06); }
  }
};

/* ---------- sideways swipe ----------
   fn(+1) = finger moved right (back), fn(-1) = left (forward). Rows that scroll sideways and text fields are left alone;
   touches that start at the screen edge belong to the phone's own back gesture (route() handles that one). */
function onSwipe(el, fn) {
  let s = null;
  el.addEventListener('touchstart', e => {
    const t = e.touches[0];
    s = e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && !e.target.closest('.chips, .tp-bar, .dict-line, input, textarea')
      ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  el.addEventListener('touchcancel', () => { s = null; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!s) return;
    const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y, ms = Date.now() - s.at;
    s = null;
    if (ms < 800 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) fn(dx > 0 ? 1 : -1);
  }, { passive: true });
}

/* ---------- toast / overlay / confetti ---------- */
function toast(msg, ms) {
  const t = h('div.toast', msg);
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, ms || 2200);
}

// Bottom sheet with a question and buttons. buttons: [{label, cls:'primary'|'secondary'|'ghost'|'danger', value}]
// Resolves with the tapped button's value (null when closed by tapping outside).
function askSheet(o) {
  return new Promise(resolve => {
    const sheet = h('div.sheet', { onclick: e => { if (e.target === sheet) close(null); } },
      h('div.sheet-card.ask-card', { role: 'dialog', 'aria-modal': 'true' },
        o.emoji ? h('div.ask-emoji', o.emoji) : null,
        h('h2', o.title),
        o.text ? h('p', o.text) : null,
        o.extra || null,
        h('div.stack', o.buttons.map(b => h('button.btn.btn-block.btn-' + (b.cls || 'secondary'), {
          type: 'button', onclick: () => close(b.value)
        }, b.label)))));
    function close(v) { sheet.classList.remove('show'); setTimeout(() => sheet.remove(), 250); resolve(v); }
    document.body.appendChild(sheet);
    requestAnimationFrame(() => sheet.classList.add('show'));
  });
}

function celebrate(title, sub, emoji) {
  const o = h('div.celebrate', { onclick: () => close() },
    h('div.celebrate-card', h('div.celebrate-emoji', emoji || '🎉'), h('div.celebrate-title', title), sub ? h('div.celebrate-sub', sub) : null,
      h('button.btn.btn-primary', { type: 'button' }, 'Гоё!')));
  function close() { o.classList.remove('show'); setTimeout(() => o.remove(), 300); }
  document.body.appendChild(o);
  requestAnimationFrame(() => o.classList.add('show'));
  confetti();
}

function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas.confetti');
  document.body.appendChild(c);
  const dpr = window.devicePixelRatio || 1;
  const W = innerWidth, H = innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d'); ctx.scale(dpr, dpr);
  const colors = ['#7B4BB7', '#E07A2E', '#F2C14E', '#2E9E5B', '#D64545', '#4FA3D9'];
  const P = [];
  for (let i = 0; i < 140; i++) P.push({
    x: W / 2 + (Math.random() - 0.5) * W * 0.4, y: H * 0.35,
    vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 13 - 4,
    r: Math.random() * 6 + 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    col: pick(colors)
  });
  const t0 = performance.now();
  (function frame(t) {
    const el = t - t0;
    ctx.clearRect(0, 0, W, H);
    P.forEach(p => {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.col; ctx.globalAlpha = Math.max(0, 1 - el / 2600);
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      ctx.restore();
    });
    if (el < 2600) requestAnimationFrame(frame); else c.remove();
  })(t0);
}

/* ---------- clipboard ---------- */
function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true, () => fallback());
  }
  return Promise.resolve(fallback());
  function fallback() {
    const ta = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' });
    ta.value = text; document.body.appendChild(ta);
    ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
}
