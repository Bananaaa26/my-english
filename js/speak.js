/* speak.js — 🎙️ "Дуудлага" (the last level of a Friends episode, «Хэлэх»): hear a line, say it after the speaker, and if you
   like record it and listen to yourself. Opening a line plays the original, stopping a recording plays the recording (v1.13.0).
   «Ингэж хэлнэ» (sayTricks in session.js) shows which words change in speech and how to read them in Mongolian letters
   (come and help → come 'n help «камэн хэлп»); it replaced the legend of the stress colours in v1.12.0 on the user's request.
   The words are still coloured by stress, and a picture shows the loudness hills (rhythm) and pitch dots (intonation) of both sounds.
   No explanations on the line card (user's request): what the picture and the colours mean is on #/speak.
   Lines come from what the user already studied (no new material):
     u:<unit key>  Friends episode (Lv4 lines + quotes) · Galí section (sentences) · lecture (key sentences)
     t:<talk id>   🎧 Замын яриа dialogue (lines cut out of the talk MP3 by its marks)
   Optional speech recognition shows which words were understood.
   Nothing recorded leaves the phone (recordings live in memory only); speech recognition uses the browser's service. */
'use strict';

const SPEAK_XP = 2;   // per line rated, once per line per day

/* ---------- sentence stress (approximate, from word class) ----------
   Content words (nouns, verbs, adjectives, adverbs, negatives, wh-words) are stressed;
   function words are weak and short. The last stressed word of a clause carries the main stress. */
const WEAK_WORDS = new Set(('a an the and but or nor if as than that to of in on at for from with by into onto about ' +
  'is am are was were be been being do does did have has had will would shall should can could may might must ' +
  'i me my you your he him his she her it its we us our they them their ' +
  "i'm you're he's she's it's we're they're i've you've we've they've i'll you'll he'll she'll it'll we'll they'll " +
  "i'd you'd he'd she'd we'd they'd that's there's there let's " +
  'gonna wanna gotta lemme gimme ya just so some').split(/\s+/));
// these are strong again at the end of a clause ("Yes, I am." "Do you?")
const AUX_WORDS = new Set('is am are was were be been do does did have has had will would shall should can could may might must'.split(' '));
const H_WEAK = new Set(['he', 'him', 'his', 'her', 'have', 'has', 'had']);

function stressWords(text) {
  const words = String(text).replace(/\*/g, '').split(/\s+/).filter(Boolean);
  const info = words.map(w => {
    const core = w.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '').replace(/^'+|'+$/g, '');
    const end = /[.!?…]["”’)]*$/.test(w) ? 2 : /[,;:—–"”)]$/.test(w) ? 1 : 0;   // 2 = sentence end, 1 = pause
    let weak = WEAK_WORDS.has(core) && !/n't$/.test(core);
    if (weak && end && AUX_WORDS.has(core)) weak = false;
    return { w, core, end, weak: weak || !core };
  });
  let last = -1;
  info.forEach((x, i) => {
    if (!x.weak && /[a-z]/.test(x.core) && !/^[(\[]/.test(x.w)) last = i;
    if ((x.end === 2 || i === info.length - 1) && last >= 0) { info[last].nuc = true; last = -1; }
  });
  info.forEach((x, i) => {
    const nx = info[i + 1];
    if (!nx || x.end || !x.core) return;
    const vowel = /^[aeiou]/.test(nx.core) && !/^(one|once|use|used|uses|using|usual|unit|univers|union|unique|euro)/.test(nx.core);
    const silentH = /^(hour|honest|honor|honour)/.test(nx.core);
    const hDrop = H_WEAK.has(nx.core) && /[bcdfgklmnprstvxz]$/.test(x.core);   // tell him → «тэлим»
    x.link = vowel || silentH || hDrop;
  });
  return info;
}

function stressNodes(text) {
  return stressWords(text).map(x => [
    h('span' + (x.weak ? '.sw-weak' : '.sw-strong') + (x.nuc ? '.sw-nuc' : ''), x.w),
    x.link ? h('span.sw-link', '‿') : ' '
  ]);
}

/* ---------- audio helpers ---------- */
function decodeAudio(ctx, ab) {
  return new Promise((res, rej) => {
    let done = false;
    const ok = b => { if (!done) { done = true; res(b); } }, bad = e => { if (!done) { done = true; rej(e || new Error('decode')); } };
    try { const p = ctx.decodeAudioData(ab, ok, bad); if (p && p.then) p.then(ok, bad); } catch (e) { bad(e); }
  });
}
function toMono(buf) {
  if (buf.numberOfChannels === 1) return { sr: buf.sampleRate, data: buf.getChannelData(0) };
  const n = buf.length, out = new Float32Array(n), C = buf.numberOfChannels;
  for (let c = 0; c < C; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / C; }
  return { sr: buf.sampleRate, data: out };
}
// mono 16-bit WAV for playing a cut-out piece
function wavBlob(snd) {
  const d = snd.data, n = d.length, ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, snd.sr, true); v.setUint32(28, snd.sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true); }
  return new Blob([ab], { type: 'audio/wav' });
}
// cut [t0, t1] seconds and drop the silence at both ends (keeps 0.12 s)
function cutSound(snd, t0, t1) {
  const a = Math.max(0, Math.floor(t0 * snd.sr)), b = Math.min(snd.data.length, Math.ceil(t1 * snd.sr));
  const d = snd.data.subarray(a, b), win = Math.round(snd.sr * 0.01), F = Math.floor(d.length / win);
  const rms = new Float32Array(F);
  let max = 0;
  for (let f = 0; f < F; f++) { let s = 0; for (let i = f * win; i < (f + 1) * win; i++) s += d[i] * d[i]; rms[f] = Math.sqrt(s / win); if (rms[f] > max) max = rms[f]; }
  let s = 0, e = F - 1;
  while (s < F && rms[s] < max * 0.04) s++;
  while (e > s && rms[e] < max * 0.04) e--;
  const pad = Math.round(snd.sr * 0.12);
  return { sr: snd.sr, data: d.slice(Math.max(0, s * win - pad), Math.min(d.length, (e + 1) * win + pad)) };
}

/* Loudness (10 ms frames) and pitch (autocorrelation, 70–400 Hz) of a sound.
   → {dur, env, max, st (semitones from the speaker's own median; NaN = no voice), range, gaps} */
function analyzeSound(snd) {
  const k = Math.max(1, Math.round(snd.sr / 12000)), sr = snd.sr / k;
  const n = Math.floor(snd.data.length / k), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += snd.data[i * k + j]; x[i] = s / k; }
  const hop = Math.round(sr * 0.01), W = Math.round(sr * 0.03);
  const minLag = Math.floor(sr / 400), maxLag = Math.ceil(sr / 70);
  const F = Math.max(1, Math.floor((n - W - maxLag) / hop));
  const env = new Float32Array(F), f0 = new Float32Array(F);
  let max = 0;
  for (let f = 0; f < F; f++) {
    let s = 0; const o = f * hop;
    for (let i = o; i < o + W; i++) s += x[i] * x[i];
    env[f] = Math.sqrt(s / W); if (env[f] > max) max = env[f];
  }
  if (!max) return null;
  // trim silence at both ends
  let a = 0, b = F - 1;
  while (a < F && env[a] < max * 0.06) a++;
  while (b > a && env[b] < max * 0.06) b--;
  const nsdf = new Float32Array(maxLag + 1);
  for (let f = a; f <= b; f++) {
    if (env[f] < max * 0.12) continue;
    const o = f * hop;
    let e0 = 0; for (let i = o; i < o + W; i++) e0 += x[i] * x[i];
    let best = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let r = 0, e1 = 0;
      for (let i = o; i < o + W; i++) { const y = x[i + lag]; r += x[i] * y; e1 += y * y; }
      nsdf[lag] = 2 * r / (e0 + e1 || 1);
      if (nsdf[lag] > best) best = nsdf[lag];
    }
    if (best < 0.6) continue;
    // first peak close to the best one (avoids octave errors)
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (nsdf[lag] >= best * 0.9 && nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1]) { f0[f] = sr / lag; break; }
    }
  }
  // smooth: median of 5, drop voiced runs shorter than 40 ms
  const sm = new Float32Array(F);
  for (let f = a; f <= b; f++) {
    if (!f0[f]) continue;
    const w = [];
    for (let j = f - 2; j <= f + 2; j++) if (j >= 0 && j < F && f0[j]) w.push(f0[j]);
    w.sort((p, q) => p - q); sm[f] = w[w.length >> 1];
  }
  for (let f = a; f <= b;) {
    if (!sm[f]) { f++; continue; }
    let g = f; while (g <= b && sm[g]) g++;
    if (g - f < 4) for (let j = f; j < g; j++) sm[j] = 0;
    f = g;
  }
  let voiced = []; for (let f = a; f <= b; f++) if (sm[f]) voiced.push(sm[f]);
  voiced.sort((p, q) => p - q);
  const med0 = voiced.length ? voiced[voiced.length >> 1] : 0;
  if (med0) {
    voiced = [];
    for (let f = a; f <= b; f++) {
      if (!sm[f]) continue;
      if (sm[f] > med0 * 1.75) sm[f] /= 2; else if (sm[f] < med0 * 0.57) sm[f] *= 2;
      voiced.push(sm[f]);
    }
    voiced.sort((p, q) => p - q);
  }
  const med = voiced.length ? voiced[voiced.length >> 1] : 0;
  const L = b - a + 1, envT = new Float32Array(L), st = new Float32Array(L), sts = [];
  for (let f = a; f <= b; f++) {
    envT[f - a] = env[f] / max;
    st[f - a] = sm[f] && med ? 12 * Math.log2(sm[f] / med) : NaN;
    if (!isNaN(st[f - a])) sts.push(st[f - a]);
  }
  sts.sort((p, q) => p - q);
  const range = sts.length > 10 ? sts[Math.floor(sts.length * 0.9)] - sts[Math.floor(sts.length * 0.1)] : 0;
  // pauses inside the speech: ≥ 250 ms quiet
  let gaps = 0, run = 0;
  for (let i = 0; i < L; i++) { if (envT[i] < 0.05) run++; else { if (run >= 25) gaps++; run = 0; } }
  return { dur: L * 0.01, env: envT, st, range, gaps, voiced: voiced.length };
}

// noteB = what stands in the lower half while there is no picture of the recording
function drawCompare(canvas, A, B, noteB) {
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth || 320, rowH = 54, gap = 6, H = rowH * 2 + gap;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + 'px';
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement), v = k => css.getPropertyValue(k).trim();
  const cols = [v('--primary'), v('--accent')], bg = v('--card2'), muted = v('--muted');
  const dur = Math.max(A ? A.dur : 0, B ? B.dur : 0) || 1;
  [[A, 'Эх'], [B, 'Таных']].forEach(([X, name], r) => {
    const y0 = r * (rowH + gap);
    c.fillStyle = bg; c.beginPath();
    if (c.roundRect) c.roundRect(0, y0, W, rowH, 10); else c.rect(0, y0, W, rowH);
    c.fill();
    c.font = '700 12px -apple-system, Segoe UI, Roboto, sans-serif';
    c.fillStyle = muted;
    c.fillText(name + (X ? ' · ' + X.dur.toFixed(1) + ' с' : ''), 8, y0 + 15);
    if (!X) { c.fillText(r ? noteB : '…', 8, y0 + rowH / 2 + 12); return; }
    const sx = (W - 8) / dur, base = y0 + rowH - 4;
    // loudness hills
    c.beginPath(); c.moveTo(4, base);
    for (let i = 0; i < X.env.length; i++) c.lineTo(4 + i * 0.01 * sx, base - Math.sqrt(X.env[i]) * (rowH - 16));
    c.lineTo(4 + X.env.length * 0.01 * sx, base); c.closePath();
    c.globalAlpha = 0.3; c.fillStyle = cols[r]; c.fill(); c.globalAlpha = 1;
    // pitch dots (±9 semitones around the speaker's middle)
    c.fillStyle = cols[r];
    const mid = y0 + rowH / 2 + 6, half = (rowH - 24) / 2;
    for (let i = 0; i < X.st.length; i++) {
      if (isNaN(X.st[i])) continue;
      const y = mid - Math.max(-1, Math.min(1, X.st[i] / 9)) * half;
      c.beginPath(); c.arc(4 + i * 0.01 * sx, y, 2, 0, 6.3); c.fill();
    }
  });
}

/* ---------- sets and lines ---------- */
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg/.test(navigator.userAgent));

function speakUnitLines(u) {
  const d = u.data, L = [];
  if (u.type === 'friends') {
    (d.listening || []).filter(x => !x.from).forEach(x => L.push({ key: x.id, en: x.line, mn: x.mn, who: x.speaker, src: 'Сонсголын мөр', hand: x, clip: x.line }));   // from = one of the quotes below
    (d.items || []).forEach(x => L.push({ key: x.id, en: x.quote, mn: x.quote_mn, who: x.speaker, src: 'Ишлэл · ' + x.phrase, clip: x.quote }));
  } else if (u.type === 'gali') {
    (d.layered || []).forEach(x => L.push({ key: x.id, en: x.full, mn: x.layers[x.layers.length - 1].mn, src: 'Galí · p.' + x.page, clip: x.full }));
    (d.patterns || []).forEach(x => L.push({ key: x.id, en: x.example, mn: x.example_mn, src: 'Загвар · ' + x.pattern, clip: x.example }));
    (d.terms || []).forEach(x => L.push({ key: x.id, en: x.quote, mn: x.term + ' — ' + x.mn, src: 'Galí · p.' + x.page, clip: x.quote }));
  } else if (u.type === 'lecture') {
    (d.cards || []).forEach(x => L.push({ key: x.id, en: x.key, mn: x.key_mn, src: 'Гол санаа', clip: x.key }));
    (d.items || []).forEach(x => { if (x.example) L.push({ key: x.id, en: x.example, mn: x.term + ' — ' + x.mn, src: 'Жишээ · ' + x.term, clip: x.example }); });
  } else if (u.type === 'read' && d.speak) {      // the user's own talk (📖 p23)
    d.sents.forEach((s, i) => L.push({ key: 'r-' + d.id + '-s' + i, en: d.full[i], mn: s.mn, src: 'Илтгэл', clip: d.full[i] }));
  }
  return L.filter(l => l.en && Speech.clips[l.en.trim()]);
}

function speakTalkLines(t) {
  const A = Talks.audioIdx[t.id];
  if (!A) return [];
  return t.lines.map(([who, en, mn], i) => {
    const mi = A.marks.findIndex(m => m[1] === 'a' && m[2] === i);
    if (mi < 0) return null;
    return { key: t.id + '#' + i, en: en.replace(/\*/g, ''), mn, who, src: 'Замын яриа', talk: t.id,
      seg: [A.marks[mi][0], (A.marks[mi + 1] || [A.dur])[0]] };
  }).filter(Boolean);
}

// a line counts as done once it was recorded, checked by the app or rated
function speakDone(r) { return !!r && !!(r.r || r.n || r.best != null); }
function speakUnitOpen(u) { return !!State.data.opened[u.key] || u.itemIds.some(id => State.data.items[id]); }

// key → {key, title, kicker, back, lines}
function speakSet(key) {
  let m;
  if ((m = key.match(/^u:(.+)$/))) {
    const u = Content.unit(m[1]);
    if (!u) return null;
    const kicker = u.type === 'friends' ? 'Friends · ' + u.label : u.type === 'gali' ? 'Galí · ' + u.label : u.type === 'read' ? u.label : '🎓 ' + u.label;
    return { key, title: u.data.title, kicker, back: '#/u/' + u.key, lines: speakUnitLines(u) };
  }
  if ((m = key.match(/^t:(.+)$/))) {
    const t = Talks.get(m[1]);
    if (!t) return null;
    return { key, title: t.title, kicker: '🚶 Замын яриа · ' + unitLabel(t.unit), back: '#/talks/' + t.id, lines: speakTalkLines(t) };
  }
  return null;
}

/* ---------- the engine ---------- */
const Speak = {
  set: null, i: 0,
  audio: null, dctx: null,
  back: '#/speak', // where ‹ leads: the episode page when opened as its Lv6
  orig: {},        // line key -> Promise<{url, dur, an}>
  talks: {},       // talk id -> Promise (decodes the whole talk once and cuts every line)
  mine: {},        // line key -> {url, an}
  heard: {},       // line key -> {text, res}
  rec: null,       // {mr, stream, timer, tick, line, cancel}
  sr: null,        // speech recognition while listening
  view: null,      // DOM refs of the open page
  tok: 0,          // changes whenever sound is stopped: a sound that was still loading then does not start any more
  mic: null,       // the open microphone stream
  keepMic: false,  // see openMic()

  decoder() {
    if (this.dctx) return this.dctx;
    const O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    try { this.dctx = new O(1, 1, 24000); } catch (e) {
      const C = window.AudioContext || window.webkitAudioContext;
      this.dctx = C ? new C() : null;
    }
    return this.dctx;
  },

  ensureAudio() {
    if (!this.audio) { this.audio = new Audio(); this.audio.preload = 'auto'; }
    return this.audio;
  },
  // must run inside a tap once, so later plays (after recording) are allowed on iOS
  unlock() {
    const a = this.ensureAudio();
    if (a.src && !a.paused) return;
    a.src = SILENT_WAV; a.play().catch(() => {});
  },
  stopAudio() {
    this.tok++;
    if (this.audio) { this.audio.onended = null; this.audio.pause(); }
    if (Talks.audio && !Talks.audio.paused) Talks.audio.pause();
    if (Speech.audio) Speech.audio.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.paintPlay(null);
  },
  play(url, rate, which, auto) {   // auto = not started by a tap on ▶: stay quiet if the browser refuses
    const a = this.ensureAudio();
    this.stopAudio();
    a.src = url;
    a.defaultPlaybackRate = a.playbackRate = rate || 1;
    try { a.preservesPitch = a.webkitPreservesPitch = true; } catch (e) {}
    a.onended = () => this.paintPlay(null);
    this.paintPlay(which);
    a.play().catch(err => { this.paintPlay(null); if (!auto && err && err.name !== 'AbortError') toast('▶ дахин дарна уу'); });
  },
  paintPlay(which) {
    const v = this.view;
    if (!v || !v.btnOrig) return;
    v.btnOrig.classList.toggle('on', which === 'orig');
    v.btnMine.classList.toggle('on', which === 'mine');
  },

  // the original sound of a line: {url, dur in seconds, an: analyzeSound()}
  origFor(line) {
    if (this.orig[line.key]) return this.orig[line.key];
    if (line.talk) { this.loadTalk(line.talk); return this.orig[line.key] || Promise.reject(new Error('talk')); }
    const f = Speech.clips[line.clip.trim()];
    const p = this.orig[line.key] = fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })
      .then(ab => {
        const o = { url: URL.createObjectURL(new Blob([ab], { type: 'audio/mpeg' })), dur: ab.byteLength / 6000, an: null };   // clips are 48 kbit/s
        const ctx = this.decoder();
        return ctx ? decodeAudio(ctx, ab).then(b => { o.an = analyzeSound(toMono(b)); return o; }, () => o) : o;
      });
    p.catch(() => { delete this.orig[line.key]; });
    return p;
  },
  loadTalk(id) {
    if (this.talks[id]) return this.talks[id];
    const t = Talks.get(id), A = Talks.audioIdx[id], lines = speakTalkLines(t);
    const whole = this.talks[id] = fetch(A.file).then(r => { if (!r.ok) throw new Error(A.file); return r.arrayBuffer(); })
      .then(ab => decodeAudio(this.decoder(), ab)).then(toMono);
    lines.forEach(l => {
      const p = this.orig[l.key] = whole.then(snd => {
        const piece = cutSound(snd, l.seg[0], l.seg[1]);
        return { url: URL.createObjectURL(wavBlob(piece)), dur: piece.data.length / piece.sr, an: analyzeSound(piece) };
      });
      p.catch(() => { delete this.orig[l.key]; });
    });
    whole.catch(() => { delete this.talks[id]; });
    return whole;
  },

  playOrig(line, rate, auto) {
    if (this.rec || this.starting) return;
    const f = !line.talk && Speech.clips[line.clip.trim()];
    const o = this.orig[line.key];
    if (f && !o) { this.play(f, rate, 'orig', auto); this.origFor(line).then(() => this.paintPics(line)).catch(() => {}); return; }
    const tok = ++this.tok;
    this.origFor(line).then(x => { if (tok === this.tok && this.view && this.view.line === line) this.play(x.url, rate, 'orig', auto); }, () => toast('📡 Эх дууг ачаалж чадсангүй — интернэтээ шалгана уу'));
  },
  autoOrig() {
    if (State.data.settings.autoplay !== false && this.view) this.playOrig(this.view.line, State.data.settings.speakRate || 1, true);
  },
  playMine(line, auto) {
    const m = this.mine[line.key];
    if (!m) return toast('🎙️ Эхлээд бичлэг хийгээрэй');
    this.play(m.url, 1, 'mine', auto);
  },
  /* ----- microphone -----
     iPhone (above all the home-screen app) does not remember the permission: every new getUserMedia may ask again. So when the
     phone has just asked (the call took long = somebody had to tap), the stream stays open, muted, until the page is left, and the
     next recordings do not ask. When it did not ask, the mic is freed after each take: an open mic makes iPhone play sound quietly. */
  async openMic() {
    const t = this.mic && this.mic.getAudioTracks()[0];
    if (t && t.readyState === 'live' && !t.muted) { t.enabled = true; return this.mic; }
    this.closeMic();
    const t0 = Date.now(), st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (isApple && Date.now() - t0 > 900) this.keepMic = true;
    return (this.mic = st);
  },
  restMic() { if (this.keepMic && this.mic) this.mic.getTracks().forEach(t => { t.enabled = false; }); else this.closeMic(); },
  closeMic() { if (this.mic) this.mic.getTracks().forEach(t => t.stop()); this.mic = null; },

  /* ----- recording ----- */
  async toggleRec(line) {
    if (this.starting) return;
    if (this.rec) { this.unlock(); return this.stopRec(); }     // the recording plays right after this tap
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return toast('😕 Энэ хөтөч бичлэг хийж чадахгүй. Safari эсвэл Chrome-оор нээгээрэй.', 3500);
    }
    if (this.sr) this.sr.abort();
    this.stopAudio();
    this.unlock();
    let stream;
    this.starting = true;
    try {
      stream = await this.openMic();
    } catch (e) {
      return askSheet({ emoji: '🎙️', title: 'Микрофон нээгдсэнгүй',
        text: 'Апп-д микрофон ашиглах зөвшөөрөл хэрэгтэй. iPhone: Тохиргоо → Апп → Safari → Микрофон → «Зөвшөөрөх». Дараа нь апп-аа дахин нээгээд оролдоорой.',
        buttons: [{ label: 'Ойлголоо', cls: 'primary', value: 1 }] });
    } finally { this.starting = false; }
    if (!this.view) return this.closeMic();
    if (this.view.line !== line) return this.restMic();
    const types = isApple ? ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
    const mime = MediaRecorder.isTypeSupported ? types.find(t => MediaRecorder.isTypeSupported(t)) : '';
    let mr;
    try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { mr = new MediaRecorder(stream); }
    const chunks = [], rec = this.rec = { mr, stream, line, cancel: false, t0: Date.now() };
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      if (!this.view) this.closeMic(); else this.restMic();
      clearTimeout(rec.timer); clearInterval(rec.tick);
      if (this.rec === rec) this.rec = null;
      this.paintRec();
      if (rec.cancel || !chunks.length) return;
      this.gotRec(line, new Blob(chunks, { type: mr.mimeType || mime || 'audio/mp4' }));
    };
    mr.start();
    // stop by itself after a generous time
    const o = this.orig[line.key];
    rec.timer = setTimeout(() => this.stopRec(), 30000);
    if (o) o.then(x => { if (this.rec === rec) { clearTimeout(rec.timer); rec.timer = setTimeout(() => this.stopRec(), Math.min(30, x.dur * 2.5 + 4) * 1000); } }).catch(() => {});
    rec.tick = setInterval(() => this.paintRec(), 250);
    this.paintRec();
  },
  stopRec() { const r = this.rec; if (r && r.mr.state !== 'inactive') r.mr.stop(); },
  cancelRec() { const r = this.rec; if (!r) return; r.cancel = true; this.stopRec(); },
  paintRec() {
    const v = this.view;
    if (!v) return;
    const r = this.rec, on = !!r;
    v.btnRec.classList.toggle('rec', on);
    v.btnRec.textContent = on ? '⏹ Зогсоох ' + mmss((Date.now() - r.t0) / 1000) : (this.mine[v.line.key] ? '🎙️ Дахин бичих' : '🎙️ Бичиж авах');
  },
  gotRec(line, blob) {
    const old = this.mine[line.key];
    if (old) URL.revokeObjectURL(old.url);
    const m = this.mine[line.key] = { url: URL.createObjectURL(blob), an: null, busy: true };
    const r = this.lineRec(line, true);
    r.n = (r.n || 0) + 1; State.save();
    if (this.view && this.view.line === line) { this.paintLine(); this.playMine(line, true); }   // hear yourself at once
    const ctx = this.decoder();
    (ctx ? blob.arrayBuffer().then(ab => decodeAudio(ctx, ab)) : Promise.reject(new Error('no decoder')))
      .then(b => { m.an = analyzeSound(toMono(b)); }, () => { m.fail = true; })
      .then(() => { m.busy = false; this.paintPics(line); });
  },

  /* ----- speech recognition (optional) ----- */
  canListen() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },
  listen(line) {
    if (this.sr) { this.sr.stop(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.cancelRec(); this.stopAudio();
    const r = this.sr = new SR();
    r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 3;
    r.continuous = !/Android/i.test(navigator.userAgent);    // Android repeats results in continuous mode
    const finals = [];
    let interim = '', err = null;
    const best = res => {
      let b = res[0].transcript, acc = -1;
      for (let k = 0; k < res.length; k++) { const a = compareText(line.en, res[k].transcript).accuracy; if (a > acc) { acc = a; b = res[k].transcript; } }
      return b;
    };
    r.onresult = e => {
      interim = '';
      for (let k = e.resultIndex; k < e.results.length; k++) {
        if (e.results[k].isFinal) finals[k] = best(e.results[k]); else interim += e.results[k][0].transcript;
      }
      if (this.view && this.view.line === line) this.view.heardBox.replaceChildren(h('div.sp-live', '🗣 ' + (finals.filter(Boolean).join(' ') + ' ' + interim).trim()));
    };
    r.onerror = e => { err = e.error; };
    r.onend = () => {
      clearTimeout(r.timer);
      if (this.sr === r) this.sr = null;
      const text = (finals.filter(Boolean).join(' ') + ' ' + (finals.length ? '' : interim)).trim();
      if (text) {
        const res = compareText(line.en, text);
        this.heard[line.key] = { text, res };
        const rr = this.lineRec(line, true);
        const pct = Math.round(res.accuracy * 100);
        if (!(rr.best >= pct)) { rr.best = pct; State.save(); }
      } else if (err !== 'aborted') {
        toast(err === 'not-allowed' || err === 'service-not-allowed' ? '🔒 Яриа таних зөвшөөрөл алга (Тохиргоо → Safari → Микрофон, Яриа таних)'
          : err === 'network' ? '📡 Яриа таних үйлчилгээнд интернэт хэрэгтэй' : '🤔 Дуу сонсогдсонгүй — дахин оролдоорой', 3500);
      }
      if (this.view && this.view.line === line) this.paintLine();
    };
    try { r.start(); } catch (e) { this.sr = null; return toast('😕 Яриа таних ажилласангүй'); }
    this.origFor(line).then(x => { r.timer = setTimeout(() => { try { r.stop(); } catch (e) {} }, Math.min(25, x.dur * 3 + 3) * 1000); }).catch(() => {});
    this.paintLine();
  },

  /* ----- progress ----- */
  lineRec(line, make) {
    const S = State.data.speak;
    if (!S[line.key] && make) S[line.key] = {};
    return S[line.key];
  },
  rate(line, k) {
    const r = this.lineRec(line, true), d = today();
    r.r = k;
    if (r.day !== d) {
      r.day = d;
      Game.addXP(SPEAK_XP); State.day().sk.speak++;
      toast('🎙️ +' + SPEAK_XP + ' XP');
      updateHeaderStats();
    } else toast(k === 'ok' ? '😀 Гайхалтай!' : k === 'half' ? '🙂 Дахиад нэг оролдоод үз' : '😕 Эх дууг 0.75×-аар сонсоод дахин оролдоорой');
    State.save();
    const s = this.set;
    if (s && this.i < s.lines.length - 1) setTimeout(() => { if (this.view && this.view.line === line) this.goLine(this.i + 1); }, 700);
    else if (s && s.lines.every(l => speakDone(State.data.speak[l.key]))) celebrate('Бүх мөрийг давтлаа!', s.title, '🎙️');
    else this.paintLine();
  },

  leave() {
    this.cancelRec(); this.closeMic(); this.keepMic = false; this.tok++;
    if (this.sr) { try { this.sr.abort(); } catch (e) {} this.sr = null; }
    if (this.audio) { this.audio.onended = null; this.audio.pause(); }
    this.view = null;
  },

  goLine(i) {
    const s = this.set;
    if (!s || !s.lines[i]) return;
    this.cancelRec();
    if (this.sr) { try { this.sr.abort(); } catch (e) {} this.sr = null; }
    this.stopAudio();
    this.i = i;
    this.keepPlace();
    this.paintLine();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.autoOrig();
    // get the next line ready
    if (s.lines[i + 1] && !s.lines[i + 1].talk) this.origFor(s.lines[i + 1]).catch(() => {});
  },

  keepPlace() {
    const s = this.set;
    State.data.speakLast = s.key + '|' + this.i; State.data.speakPos[s.key] = this.i; State.save(true);
    const on = this.view && this.view.chips[this.i];
    if (on) on.parentNode.scrollTo({ left: on.offsetLeft - on.parentNode.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' });
  },

  /* ----- drawing the line card ----- */
  paintLine() {
    const v = this.view, s = this.set;
    if (!v || !s) return;
    const line = s.lines[this.i];
    v.line = line;
    v.chips.forEach((c, i) => {
      const r = State.data.speak[s.lines[i].key];
      c.className = 'chip sp-chip' + (i === this.i ? ' on' : '') + (r && r.r ? ' r-' + r.r : speakDone(r) ? ' r-did' : '');
    });
    const kids = [];
    kids.push(h('div.sp-kicker', h('span', line.src + (line.who ? ' · ' + line.who : '')), h('span', (this.i + 1) + ' / ' + s.lines.length)));
    kids.push(h('div.sp-text', { lang: 'en' }, stressNodes(line.en)));
    if (line.mn) kids.push(h('div.sp-mn', line.mn));
    kids.push(sayTricks(line.en, line.hand));

    const rate = State.data.settings.speakRate || 1;
    v.btnOrig = h('button.sp-btn', { type: 'button', onclick: () => this.playOrig(line, State.data.settings.speakRate || 1) }, '▶ Эх дуу');
    const speed = h('div.seg.sp-speed', [[0.75, '🐢 0.75×'], [1, '1×']].map(([x, l]) => h('button' + (rate === x ? '.on' : ''), {
      type: 'button', onclick: (e) => {
        State.data.settings.speakRate = x; State.save(true);
        speed.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget));
        this.playOrig(line, x);
      }
    }, l)));
    v.btnRec = h('button.sp-rec', { type: 'button', onclick: () => this.toggleRec(line) });
    v.btnMine = h('button.sp-btn', { type: 'button', onclick: () => this.playMine(line) }, '▶ Миний дуу');
    v.btnMine.disabled = !this.mine[line.key];
    kids.push(h('div.sp-row', v.btnOrig, speed), h('div.sp-row', v.btnRec, v.btnMine));

    // the app checks the words: only the English words come back, right ones green, wrong ones red
    v.heardBox = h('div.sp-heard');
    const hd = this.heard[line.key];
    if (hd) v.heardBox.append(h('div.sp-words', hd.res.target.map(w => h('span.w' + (w.ok ? '.ok' : '.miss'), w.raw))));
    if (this.canListen()) {
      kids.push(h('button.btn.btn-ghost.btn-block.sp-listen' + (this.sr ? '.on' : ''), { type: 'button', onclick: () => this.listen(line) },
        this.sr ? '⏹ Болсон' : '🗣 Апп-аар шалгуулах'), v.heardBox);
    }

    // the picture of both sounds
    v.canvas = h('canvas.sp-canvas', { role: 'img', 'aria-label': 'Эх дуу болон таны бичлэгийн хэмнэл, аялгын зураг' });
    kids.push(h('div.sp-pic', v.canvas));

    // self-rating
    const r = State.data.speak[line.key] || {};
    kids.push(h('div.talk-rate', { role: 'group', 'aria-label': 'Эх дуутай хэр ойрхон байна?' }, [['ok', '😀 Ойрхон'], ['half', '🙂 Дунд'], ['no', '😕 Хол']].map(([k, l]) =>
      h('button' + (r.r === k ? '.on' : ''), { type: 'button', onclick: () => this.rate(line, k) }, l))));

    // always at the bottom of the screen
    v.nav.replaceChildren(
      h('button.btn.btn-ghost', { type: 'button', disabled: this.i === 0 ? true : null, onclick: () => this.goLine(this.i - 1) }, '‹ Өмнөх'),
      h('button.btn.btn-primary', { type: 'button', disabled: this.i === s.lines.length - 1 ? true : null, onclick: () => this.goLine(this.i + 1) }, 'Дараах ›'));

    v.card.replaceChildren(...kids.filter(Boolean));
    this.paintRec();
    this.paintPics(line);
    this.origFor(line).then(() => this.paintPics(line)).catch(() => {});
  },
  paintPics(line) {
    const v = this.view;
    if (!v || v.line !== line) return;
    const m = this.mine[line.key];
    const draw = (A) => {
      if (this.view && this.view.line === line) drawCompare(v.canvas, A, m && m.an, !m ? '🎙️' : m.busy ? '⏳' : '–');
    };
    const o = this.orig[line.key];
    if (o) o.then(x => draw(x.an), () => draw(null)); else draw(null);
  }
};

/* ---------- #/speak (list) and #/speak/<key> (practice) ---------- */
function viewSpeak(view, key) {
  if (key) return viewSpeakSet(view, key);
  Speak.back = '#/speak';
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/') }, '‹'),
    h('div', h('div.page-kicker', '🎙️ Ярих'), h('h1.page-title', 'Дуудлага'))));
  view.append(h('div.card.sp-how',
    h('div.q-label', 'Яаж хийх вэ'),
    h('ol',
      h('li', '▶ Эх дууг сонс (удаанаар бол 🐢 0.75×).'),
      h('li', '«Ингэж хэлнэ» хэсгээс аль үг яаж өөрчлөгдөхийг хар: ', h('b', 'come and help'), ' → ', h('i', "come 'n help"), ' «камэн хэлп».'),
      h('li', 'Өнгийг нь дагаж чангаар хэл: ', h('span.sw-nuc.sw-strong', 'улбар шар'), ' = хамгийн хүчтэй, ', h('span.sw-strong', 'тод'), ' = хүчтэй, урт, ',
        h('span.sw-weak', 'саарал'), ' = сул, богино, ', h('span.sw-link', '‿'), ' = холбож.'),
      h('li', '🎙️ Бичиж ав: зогсоомогц таны дуу өөрөө тоглоно.'),
      h('li', 'Дууны зургаа эхтэй нь харьцуул. Толгод = дууны хүч (өндөр нь өргөлттэй үг), цэг = аялга (дээшилбэл дуу өргөгдөнө).'),
      h('li', '🗣 Апп-аар шалгуул: ногоон = зөв хэлсэн, улаан = буруу сонсогдсон үг.'),
      h('li', 'Өөрийгөө үнэлээд дараагийн мөр рүү.')),
    h('p.small.muted', 'ℹ️ Өнгийг үгийн төрлөөр нь ойролцоогоор тавьсан. Эргэлзвэл эх дуундаа итгээрэй.'),
    h('p.small.muted', '🔒 Бичлэг (🎙️) утаснаасаа гарахгүй. Апп-аар шалгуулахад (🗣) дуу тань утасны яриа таних үйлчилгээгээр (Apple / Google) дамжиж текст болно.'),
    isApple ? h('p.small.muted', '🎙️ Микрофоны зөвшөөрлийг дахин дахин асуугаад байвал: iPhone-ы Тохиргоо → Апп → Safari → Микрофон → «Зөвшөөрөх».') : null));

  const last = (State.data.speakLast || '').split('|')[0];
  const wait = h('div.loading', h('div.spinner'), 'Ачаалж байна…');
  view.append(wait);
  Talks.load().catch(() => {}).then(() => {
    wait.remove();
    if (location.hash.indexOf('#/speak') !== 0) return;
    const row = (k, label, title, sub) => {
      const s = speakSet(k);
      if (!s || !s.lines.length) return null;
      const done = s.lines.filter(l => speakDone(State.data.speak[l.key])).length;
      return h('button.card.talk-row' + (k === last ? '.cur' : ''), { type: 'button', onclick: () => { Speak.unlock(); go('#/speak/' + encodeURIComponent(k)); } },
        h('span.sp-lab', label),
        h('span.talk-t', h('span', title), h('span.sec-mn', sub + ' · ' + s.lines.length + ' мөр')),
        h('span.talk-s', done ? done + '/' + s.lines.length : '▶'));
    };
    if (last && speakSet(last)) {
      const s = speakSet(last);
      view.append(h('button.btn.btn-primary.btn-block.sp-continue', { type: 'button', onclick: () => { Speak.unlock(); go('#/speak/' + encodeURIComponent(last)); } },
        '▶ Үргэлжлүүлэх: ' + s.title));
    }
    let any = false;
    const section = (name, rows) => {
      rows = rows.filter(Boolean);
      if (!rows.length) return;
      any = true;
      view.append(h('h2.sec', name), ...rows);
    };
    const units = type => Content.units.filter(u => u.type === type && speakUnitOpen(u))
      .sort((a, b) => (State.data.opened[b.key] || 0) - (State.data.opened[a.key] || 0));
    section('📺 Friends — жинхэнэ мөрүүд', units('friends').map(u => row('u:' + u.key, u.label, u.data.title, u.data.title_mn || '')));
    section('🚶 Замын яриа', Talks.playable().map(t => row('t:' + t.id, unitLabel(t.unit), t.title, t.title_mn)));
    section('📘 Galí — академик өгүүлбэр', units('gali').map(u => row('u:' + u.key, u.label, u.data.title, u.data.title_mn || 'p.' + u.data.pages)));
    section('🎓 Лекц', units('lecture').map(u => row('u:' + u.key, u.label, u.data.title, u.data.title_mn || '')));
    if (!any) view.append(h('div.card', h('p', 'Үзсэн анги, бүлгийнхээ өгүүлбэрүүдээр энд дуудлагаа дасгална.'),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => go('#/pick/friends/1') }, '🎬 Friends анги нээх')));
  });
}

function viewSpeakSet(view, key) {
  const head = h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go(Speak.back) }, '‹'));
  view.append(head);
  const wait = h('div.loading', h('div.spinner'), 'Ачаалж байна…');
  view.append(wait);
  (key.indexOf('t:') === 0 ? Talks.load() : Promise.resolve()).then(() => {
    wait.remove();
    if (location.hash.indexOf('#/speak/') !== 0) return;
    const s = speakSet(key);
    if (!s || !s.lines.length) { view.append(h('div.card', '😕 Энэ хэсэгт дасгал хийх өгүүлбэр алга.')); return; }
    head.append(h('div', h('div.page-kicker', '🎙️ Дуудлага · ' + s.kicker), h('h1.page-title', s.title)));
    // go on where this set was left; when every line is done, from the first one
    const todo = s.lines.findIndex(l => !speakDone(State.data.speak[l.key])), lp = (State.data.speakLast || '').split('|');
    const left = State.data.speakPos[key] != null ? State.data.speakPos[key] : lp[0] === key ? +lp[1] || 0 : todo;
    const start = todo < 0 ? 0 : Math.min(left, s.lines.length - 1);
    Speak.set = s; Speak.i = start;
    const chips = s.lines.map((l, i) => h('button.chip.sp-chip', { type: 'button', onclick: () => Speak.goLine(i) }, String(i + 1)));
    const card = h('div.card.sp-card'), nav = h('div.sp-nav');
    view.append(h('div.chips.sp-chips', chips), card, nav,
      h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go(Speak.back.indexOf('#/talk') === 0 ? Speak.back : s.back) }, s.back.indexOf('#/talks') === 0 ? '🎧 Яриаг сонсох' : '📺 Хэсэг рүү буцах'));
    Speak.view = { card, chips, nav, line: null };
    if (s.lines[0].talk) Speak.loadTalk(s.lines[0].talk).catch(() => {});
    Speak.paintLine();
    Speak.keepPlace();
    Speak.autoOrig();
    // redraw the picture when the phone turns
    const re = () => { if (Speak.view && Speak.view.line) Speak.paintPics(Speak.view.line); else window.removeEventListener('resize', re); };
    window.addEventListener('resize', re);
  }, () => { wait.textContent = '⚠️ Ачаалж чадсангүй. Интернэтээ шалгана уу.'; });
}
