/* speak.js — 🎙️ "Дуудлага" (Friends Lv6 «Хэлэх»): hear a line, say it after the speaker, and if you like record it and
   listen to yourself. The original and your own recording each have their own button; nothing plays by itself.
   (The first version also drew a rhythm/intonation picture, coloured the stressed words and played both in a row;
   the user found that confusing and asked to remove it, 2026-12-29.)
   Lines come from what the user already studied (no new material):
     u:<unit key>  Friends episode (Lv4 lines + quotes) · Galí section (sentences) · lecture (key sentences)
     t:<talk id>   🎧 Замын яриа dialogue (lines cut out of the talk MP3 by its marks)
   Optional speech recognition shows which words were understood.
   Nothing recorded leaves the phone (recordings live in memory only); speech recognition uses the browser's service. */
'use strict';

const SPEAK_XP = 2;   // per line rated, once per line per day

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

/* ---------- sets and lines ---------- */
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg/.test(navigator.userAgent));

function speakUnitLines(u) {
  const d = u.data, L = [];
  if (u.type === 'friends') {
    (d.listening || []).forEach(x => L.push({ key: x.id, en: x.line, mn: x.mn, who: x.speaker, src: 'Lv4 мөр', sounds: x.sounds, tip: x.tip_mn, clip: x.line }));
    (d.items || []).forEach(x => L.push({ key: x.id, en: x.quote, mn: x.quote_mn, who: x.speaker, src: 'Ишлэл · ' + x.phrase, clip: x.quote }));
  } else if (u.type === 'gali') {
    (d.layered || []).forEach(x => L.push({ key: x.id, en: x.full, mn: x.layers[x.layers.length - 1].mn, src: 'Galí · p.' + x.page, clip: x.full }));
    (d.patterns || []).forEach(x => L.push({ key: x.id, en: x.example, mn: x.example_mn, src: 'Загвар · ' + x.pattern, clip: x.example }));
    (d.terms || []).forEach(x => L.push({ key: x.id, en: x.quote, mn: x.term + ' — ' + x.mn, src: 'Galí · p.' + x.page, clip: x.quote }));
  } else if (u.type === 'lecture') {
    (d.cards || []).forEach(x => L.push({ key: x.id, en: x.key, mn: x.key_mn, src: 'Гол санаа', clip: x.key }));
    (d.items || []).forEach(x => { if (x.example) L.push({ key: x.id, en: x.example, mn: x.term + ' — ' + x.mn, src: 'Жишээ · ' + x.term, clip: x.example }); });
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

function speakUnitOpen(u) { return !!State.data.opened[u.key] || u.itemIds.some(id => State.data.items[id]); }

// key → {key, title, kicker, back, lines}
function speakSet(key) {
  let m;
  if ((m = key.match(/^u:(.+)$/))) {
    const u = Content.unit(m[1]);
    if (!u) return null;
    const kicker = u.type === 'friends' ? 'Friends · ' + u.label : u.type === 'gali' ? 'Galí · ' + u.label : '🎓 ' + u.label;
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
  orig: {},        // line key -> Promise<{url, dur}>
  talks: {},       // talk id -> Promise (decodes the whole talk once and cuts every line)
  mine: {},        // line key -> {url}
  heard: {},       // line key -> {text, res}
  rec: null,       // {mr, stream, timer, tick, line, cancel}
  sr: null,        // speech recognition while listening
  view: null,      // DOM refs of the open page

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
    if (this.audio) { this.audio.onended = null; this.audio.pause(); }
    if (Talks.audio && !Talks.audio.paused) Talks.audio.pause();
    if (Speech.audio) Speech.audio.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.paintPlay(null);
  },
  play(url, rate, which, then) {
    const a = this.ensureAudio();
    this.stopAudio();
    a.src = url;
    a.defaultPlaybackRate = a.playbackRate = rate || 1;
    try { a.preservesPitch = a.webkitPreservesPitch = true; } catch (e) {}
    a.onended = () => { this.paintPlay(null); if (then) then(); };
    this.paintPlay(which);
    a.play().catch(err => { this.paintPlay(null); if (err && err.name !== 'AbortError') toast('▶ дахин дарна уу'); });
  },
  paintPlay(which) {
    const v = this.view;
    if (!v || !v.btnOrig) return;
    v.btnOrig.classList.toggle('on', which === 'orig');
    v.btnMine.classList.toggle('on', which === 'mine');
  },

  // the original sound of a line: {url, dur in seconds}
  origFor(line) {
    if (this.orig[line.key]) return this.orig[line.key];
    if (line.talk) { this.loadTalk(line.talk); return this.orig[line.key] || Promise.reject(new Error('talk')); }
    const f = Speech.clips[line.clip.trim()];
    const p = this.orig[line.key] = fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })
      .then(ab => ({ url: URL.createObjectURL(new Blob([ab], { type: 'audio/mpeg' })), dur: ab.byteLength / 6000 }));   // clips are 48 kbit/s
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
        return { url: URL.createObjectURL(wavBlob(piece)), dur: piece.data.length / piece.sr };
      });
      p.catch(() => { delete this.orig[l.key]; });
    });
    whole.catch(() => { delete this.talks[id]; });
    return whole;
  },

  playOrig(line, rate) {
    if (this.rec) return;
    const f = !line.talk && Speech.clips[line.clip.trim()];
    const o = this.orig[line.key];
    if (f && !o) { this.play(f, rate, 'orig'); this.origFor(line).catch(() => {}); return; }
    this.origFor(line).then(x => this.play(x.url, rate, 'orig'), () => toast('📡 Эх дууг ачаалж чадсангүй — интернэтээ шалгана уу'));
  },
  playMine(line) {
    const m = this.mine[line.key];
    if (!m) return toast('🎙️ Эхлээд бичлэг хийгээрэй');
    this.play(m.url, 1, 'mine');
  },
  /* ----- recording ----- */
  async toggleRec(line) {
    if (this.rec) return this.stopRec();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return toast('😕 Энэ хөтөч бичлэг хийж чадахгүй. Safari эсвэл Chrome-оор нээгээрэй.', 3500);
    }
    if (this.sr) this.sr.abort();
    this.stopAudio();
    this.unlock();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      return askSheet({ emoji: '🎙️', title: 'Микрофон нээгдсэнгүй',
        text: 'Апп-д микрофон ашиглах зөвшөөрөл хэрэгтэй. iPhone: Тохиргоо → Safari → Микрофон → «Асуух» эсвэл «Зөвшөөрөх». Дараа нь апп-аа дахин нээгээд оролдоорой.',
        buttons: [{ label: 'Ойлголоо', cls: 'primary', value: 1 }] });
    }
    if (!this.view || this.view.line !== line) { stream.getTracks().forEach(t => t.stop()); return; }
    const types = isApple ? ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
    const mime = MediaRecorder.isTypeSupported ? types.find(t => MediaRecorder.isTypeSupported(t)) : '';
    let mr;
    try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { mr = new MediaRecorder(stream); }
    const chunks = [], rec = this.rec = { mr, stream, line, cancel: false, t0: Date.now() };
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop());      // free the mic (iPhone plays quietly while it is open)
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
    v.btnRec.textContent = on ? '⏹ Зогсоох · ' + mmss((Date.now() - r.t0) / 1000) : (this.mine[v.line.key] ? '🎙️ Дахин бичих' : '🎙️ Бичиж авах');
  },
  gotRec(line, blob) {
    const old = this.mine[line.key];
    if (old) URL.revokeObjectURL(old.url);
    this.mine[line.key] = { url: URL.createObjectURL(blob) };
    if (this.view && this.view.line === line) this.paintLine();
    const r = this.lineRec(line, true);
    r.n = (r.n || 0) + 1; State.save();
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
    else if (s && s.lines.every(l => (State.data.speak[l.key] || {}).r)) celebrate('Бүх мөрийг давтлаа!', s.title, '🎙️');
    else this.paintLine();
  },

  leave() {
    this.cancelRec();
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
    State.data.speakLast = s.key + '|' + i; State.save(true);
    this.paintLine();
    this.view.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // get the next line ready
    if (s.lines[i + 1] && !s.lines[i + 1].talk) this.origFor(s.lines[i + 1]).catch(() => {});
  },

  /* ----- drawing the line card ----- */
  paintLine() {
    const v = this.view, s = this.set;
    if (!v || !s) return;
    const line = s.lines[this.i];
    v.line = line;
    v.chips.forEach((c, i) => {
      const r = State.data.speak[s.lines[i].key];
      c.className = 'chip sp-chip' + (i === this.i ? ' on' : '') + (r && r.r ? ' r-' + r.r : '');
    });
    const kids = [];
    kids.push(h('div.sp-kicker', h('span', line.src + (line.who ? ' · ' + line.who : '')), h('span', (this.i + 1) + ' / ' + s.lines.length)));
    kids.push(h('div.sp-text', { lang: 'en' }, line.en));
    if (line.sounds) kids.push(h('div.sounds-like.small', '👂 Ингэж сонсогдоно: ' + line.sounds));
    if (line.tip) kids.push(h('div.sp-tip', line.tip));
    if (line.mn) kids.push(h('div.sp-mn', line.mn));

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
    v.btnMine = h('button.sp-btn', { type: 'button', onclick: () => this.playMine(line) }, '▶ Өөрийнхөө бичлэгийг сонсох');
    v.btnMine.disabled = !this.mine[line.key];
    kids.push(h('div.sp-row', v.btnOrig, speed), v.btnRec, h('div.sp-row', v.btnMine));

    // speech recognition
    v.heardBox = h('div.sp-heard');
    const hd = this.heard[line.key];
    if (hd) {
      v.heardBox.append(h('div.sp-score', '🗣 Апп ' + Math.round(hd.res.accuracy * 100) + '% ойлголоо'),
        h('div.sp-words', hd.res.target.map(w => h('span.w' + (w.ok ? '.ok' : '.miss'), w.raw))),
        h('div.small.muted', 'Апп сонссон нь: «' + hd.text + '»'),
        hd.res.accuracy < 1 ? h('div.small', 'Улаан үгсийг эх дуунаас дахин сонсоод давтаарай.') : null);
    }
    if (this.canListen()) {
      kids.push(h('button.btn.btn-ghost.btn-block.sp-listen' + (this.sr ? '.on' : ''), { type: 'button', onclick: () => this.listen(line) },
        this.sr ? '⏹ Болсон (дарж дуусгана)' : '🗣 Апп-аар шалгуулах'), v.heardBox,
        h('p.small.muted.sp-note', 'Шалгуулахад таны дуу утасны яриа таних үйлчилгээгээр (Apple / Google) дамжиж текст болно. Бичлэг (🎙️) утаснаасаа гарахгүй.'));
    }

    // self-rating
    const r = State.data.speak[line.key] || {};
    kids.push(h('div.q-label.sp-rate-h', 'Эх дуутай хэр ойрхон байна?'),
      h('div.talk-rate', [['ok', '😀 Ойрхон'], ['half', '🙂 Дунд'], ['no', '😕 Хол']].map(([k, l]) =>
        h('button' + (r.r === k ? '.on' : ''), { type: 'button', onclick: () => this.rate(line, k) }, l))),
      h('div.sp-nav',
        h('button.btn.btn-ghost', { type: 'button', disabled: this.i === 0 ? true : null, onclick: () => this.goLine(this.i - 1) }, '‹ Өмнөх'),
        h('button.btn.btn-ghost', { type: 'button', disabled: this.i === s.lines.length - 1 ? true : null, onclick: () => this.goLine(this.i + 1) }, 'Дараах ›')));

    v.card.replaceChildren(...kids);
    this.paintRec();
    this.origFor(line).catch(() => {});   // get the sound ready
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
      h('li', 'Дагаад чангаар хэл. Хэдэн ч удаа давтаж болно.'),
      h('li', 'Хүсвэл 🎙️ бичиж аваад өөрийгөө сонс.'),
      h('li', 'Өөрийгөө үнэлээд дараагийн мөр рүү.'))));

  const last = (State.data.speakLast || '').split('|')[0];
  const wait = h('div.loading', h('div.spinner'), 'Ачаалж байна…');
  view.append(wait);
  Talks.load().catch(() => {}).then(() => {
    wait.remove();
    if (location.hash.indexOf('#/speak') !== 0) return;
    const row = (k, label, title, sub) => {
      const s = speakSet(k);
      if (!s || !s.lines.length) return null;
      const done = s.lines.filter(l => (State.data.speak[l.key] || {}).r).length;
      return h('button.card.talk-row' + (k === last ? '.cur' : ''), { type: 'button', onclick: () => go('#/speak/' + encodeURIComponent(k)) },
        h('span.sp-lab', label),
        h('span.talk-t', h('span', title), h('span.sec-mn', sub + ' · ' + s.lines.length + ' мөр')),
        h('span.talk-s', done ? done + '/' + s.lines.length : '▶'));
    };
    if (last && speakSet(last)) {
      const s = speakSet(last);
      view.append(h('button.btn.btn-primary.btn-block.sp-continue', { type: 'button', onclick: () => go('#/speak/' + encodeURIComponent(last)) },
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
    let start = 0;
    const lp = (State.data.speakLast || '').split('|');
    if (lp[0] === key) start = Math.min(+lp[1] || 0, s.lines.length - 1);
    else { const k = s.lines.findIndex(l => !(State.data.speak[l.key] || {}).r); start = k < 0 ? 0 : k; }
    Speak.set = s; Speak.i = start;
    State.data.speakLast = key + '|' + start; State.save(true);
    const chips = s.lines.map((l, i) => h('button.chip.sp-chip', { type: 'button', onclick: () => Speak.goLine(i) }, String(i + 1)));
    const card = h('div.card.sp-card');
    view.append(h('div.chips.sp-chips', chips), card,
      h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go(s.back) }, s.back.indexOf('#/talks') === 0 ? '🎧 Яриаг сонсох' : '📺 Хэсэг рүү буцах'));
    Speak.view = { card, chips, line: null };
    if (s.lines[0].talk) Speak.loadTalk(s.lines[0].talk).catch(() => {});
    Speak.paintLine();
    const on = chips[start]; if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, () => { wait.textContent = '⚠️ Ачаалж чадсангүй. Интернэтээ шалгана уу.'; });
}
