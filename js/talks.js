/* talks.js — 🎧 "Замын яриа": short dialogues written from the phrases of the episodes you studied.
   One MP3 per talk (made by scripts/make_talks.py): whole dialogue → questions → line by line → whole again.
   One <audio> element plays it, so it keeps going with the screen locked; Media Session = earphone/lock-screen buttons. */
'use strict';

const TALK_XP = 5;   // once per talk per day, when it is listened to the end

const Talks = {
  books: [],          // data/talks/s01.json …
  list: [],           // all talks in order, each with .book, .n
  audioIdx: {},       // id -> {file, dur, marks}
  loading: null,
  audio: null,
  cur: null,          // talk id in the player
  only: false,        // the open page is #/talk/<id> = a level of its episode: only this talk, nothing about the others
  single: false,      // the talk playing was started there: no next talk after it, the next level opens instead
  auto: true,         // play the next talk when one ends
  view: null,         // DOM refs of the player while #/talks is open

  load() {
    if (!this.loading) {
      this.loading = fetchJSON('data/talks/index.json').then(idx => {
        this.audioIdx = idx.audio || {};
        return Promise.all((idx.files || []).map(f => fetchJSON(f).catch(() => null)));
      }).then(books => {
        this.books = books.filter(Boolean);
        this.list = [];
        this.books.forEach(b => b.talks.forEach((t, i) => { t.book = b; t.n = i + 1; this.list.push(t); }));
      }).catch(e => { this.loading = null; throw e; });
    }
    return this.loading;
  },

  get(id) { return this.list.find(t => t.id === id); },
  rec(id) { return State.data.talks[id]; },

  // a talk opens once its episode was studied (any item learned) or opened
  open(t) {
    const u = Content.unit(t.unit);
    if (!u || !this.audioIdx[t.id]) return false;
    return !!State.data.opened[t.unit] || u.itemIds.some(id => State.data.items[id]);
  },
  // remember where a talk was left (seconds)
  keepPos(force) {
    const id = this.cur, a = this.audio;
    if (!id || !a || a.readyState < 1 || this.seekTo != null) return;
    const r = State.data.talks[id] || (State.data.talks[id] = { n: 0 }), t = Math.floor(a.currentTime);
    if (a.ended || (!force && Math.abs(t - (r.pos || 0)) < 5) || t === r.pos) return;
    r.pos = t; State.save(!force);
  },
  onPage() { return /^#\/talks?(\/|$)/.test(location.hash); },
  // where ‹ leads
  backTo(id) { const t = this.only && this.get(id); return t ? '#/u/' + t.unit : '#/'; },
  playable() { return this.list.filter(t => this.open(t)); },

  ensureAudio() {
    if (this.audio) return this.audio;
    const a = this.audio = new Audio();
    a.preload = 'auto';
    a.addEventListener('loadedmetadata', () => {   // some browsers forget a start position set before the file was open
      const t = this.seekTo; this.seekTo = null;
      if (t != null && Math.abs(a.currentTime - t) > 1) a.currentTime = t;
    });
    a.addEventListener('timeupdate', () => { this.keepPos(); this.tick(); });
    a.addEventListener('play', () => { this.paint(); this.setState('playing'); });
    a.addEventListener('pause', () => { this.keepPos(true); this.paint(); this.setState('paused'); });
    a.addEventListener('ended', () => this.ended());
    a.addEventListener('error', () => { if (a.src) toast('📡 Дууг ачаалж чадсангүй — интернэтээ шалгана уу'); this.paint(); });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession, on = (k, f) => { try { ms.setActionHandler(k, f); } catch (e) {} };
      on('play', () => a.play());
      on('pause', () => a.pause());
      on('previoustrack', () => this.step(-1));
      on('nexttrack', () => this.step(1));
      on('seekbackward', () => { a.currentTime = Math.max(0, a.currentTime - 10); });
      on('seekforward', () => { a.currentTime = Math.min(a.duration || 1e9, a.currentTime + 10); });
    }
    return a;
  },
  setState(s) { if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = s; } catch (e) {} },

  // start a talk (must be called from a tap the first time, for iOS); no `at` = where it was left
  play(id, at) {
    const t = this.get(id), A = this.audioIdx[id];
    if (!t || !A) return;
    if (this.onPage()) this.single = this.only;
    const a = this.ensureAudio();
    if (Speech.audio) Speech.audio.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this.cur !== id || !a.src) {
      if (this.cur) this.keepPos(true);
      if (at == null) at = (this.rec(id) || {}).pos || 0;
      this.cur = id; this.seekTo = at;
      State.data.talkLast = id; State.save(true);
      a.src = A.file;
      a.playbackRate = a.defaultPlaybackRate = State.data.settings.talkRate || 1;
      if ('mediaSession' in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title, artist: 'Замын яриа · ' + unitLabel(t.unit), album: 'Friends & Fun',
          artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }]
        });
      }
    }
    if (at != null) { a.currentTime = at; if (a.readyState < 1) this.seekTo = at; }
    a.play().catch(err => { if (err && err.name !== 'AbortError') toast('▶ дахин дарна уу'); });
    // on the talks page: show the talk that is playing now (the next one starts by itself)
    if (location.hash.indexOf('#/talks') === 0 && (!this.view || this.view.id !== id)) {
      history.replaceState(null, '', '#/talks/' + id);
      route();
    } else this.paint();
  },
  toggle() {
    const a = this.ensureAudio();
    if (!this.cur) return;
    if (this.onPage()) this.single = this.only;
    if (a.paused) { a.playbackRate = State.data.settings.talkRate || 1; a.play().catch(() => {}); } else a.pause();
  },
  // next / previous talk among the open ones
  step(dir) {
    const L = this.single ? [] : this.playable(), i = L.findIndex(t => t.id === this.cur);
    const t = L[i + dir];
    if (t) this.play(t.id, 0); else if (dir < 0 && this.audio) this.audio.currentTime = 0;
  },
  ended() {
    const id = this.cur, r = State.data.talks[id] || (State.data.talks[id] = { n: 0 });
    r.n++; r.pos = 0;
    const d = today();
    if (r.xpDay !== d) {
      r.xpDay = d;
      Game.addXP(TALK_XP); State.day().sk.listen++;
      toast('🎧 +' + TALK_XP + ' XP');
      updateHeaderStats();
    }
    r.last = d;
    State.save();
    if (this.single) {
      this.paint(); this.setState('none');
      // the talk page of the episode is still open → on to the next level
      if (this.only && this.view && this.view.id === id) this.view.done();
      return;
    }
    const L = this.playable(), i = L.findIndex(t => t.id === id);
    if (this.auto && L[i + 1]) this.play(L[i + 1].id, 0);
    else { this.paint(); this.setState('none'); }
  },

  // the line being spoken now (from the marks written by make_talks.py)
  where() {
    const A = this.audioIdx[this.cur], a = this.audio;
    if (!A || !a) return null;
    let m = null;
    for (const x of A.marks) { if (x[0] <= a.currentTime + 0.05) m = x; else break; }
    return m;
  },
  tick() {
    const v = this.view, a = this.audio;
    if (!v || !a || v.id !== this.cur) return;
    const dur = a.duration || (this.audioIdx[this.cur] || {}).dur || 1;
    v.bar.style.width = (100 * a.currentTime / dur).toFixed(1) + '%';
    v.time.textContent = mmss(a.currentTime) + ' / ' + mmss(dur);
    const m = this.where(), part = m ? m[1] : 'intro';
    v.parts.forEach(b => b.classList.toggle('on', b.dataset.p === part || (part === 'end' && b.dataset.p === 'b')));
    const line = m && /^[arb]$/.test(m[1]) ? m[2] : -1;
    if (v.lineNow !== line) {
      v.lineNow = line;
      v.lines.forEach((el, i) => el.classList.toggle('now', i === line));
      if (line >= 0 && v.lines[line] && v.box.classList.contains('show')) v.lines[line].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  },
  paint() {
    const v = this.view, a = this.audio;
    if (!v) return;
    const playing = a && !a.paused && v.id === this.cur;
    v.playBtn.textContent = playing ? '⏸' : '▶';
    v.playBtn.setAttribute('aria-label', playing ? 'Түр зогсоох' : 'Тоглуулах');
    this.tick();
  },
};

function mmss(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }
function unitLabel(key) { const u = Content.unit(key); return u ? u.label : key; }

// "*phrase*" in a talk line = a phrase you studied → shown highlighted
function talkText(s) {
  return String(s).split(/\*([^*]+)\*/).map((part, i) => i % 2 ? h('b.talk-hl', part) : part);
}

/* ---------- #/talks and #/talks/<id> ---------- */
function viewTalks(view, id) {
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go(Talks.backTo(id)) }, '‹'),
    h('div', h('div.page-kicker', '🎧 Сонсгол'), h('h1.page-title', 'Замын яриа'))));
  const wait = h('div.loading', h('div.spinner'), 'Ачаалж байна…');
  view.append(wait);
  Talks.load().then(() => {
    wait.remove();
    if (!Talks.onPage()) return;
    talksBody(view, id);
  }, () => { wait.textContent = '⚠️ Яриануудыг ачаалж чадсангүй. Интернэтээ шалгана уу.'; });
}

function talksBody(view, id) {
  Talks.view = null;
  if (Talks.only) {                                 // opened from the episode: this talk and its own people, no list
    const one = Talks.get(id);
    if (!one || !Talks.audioIdx[id]) return go('#/');
    view.append(talkPlayer(one), castCard('👥 Энэ ярианд', one.book.cast, one.lines.map(l => l[0])));
    return;
  }
  const open = Talks.playable();
  const t = Talks.get(id) || Talks.get(Talks.cur) || Talks.get(State.data.talkLast) || open[0];
  if (!open.length) {
    view.append(h('div.card', h('p', 'Үзсэн ангийн хэллэгүүдээр зохиосон богино ярианууд энд гарна.'),
      h('p.muted', 'Эхлээд Friends 1-р улирлын нэг ангийг нээгээд Lv1-ийг нь хийгээрэй. Тэгэхэд тэр ангийн яриа нээгдэнэ.'),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => go('#/pick/friends/1') }, '🎬 1-р улирал')));
  }
  if (t && Talks.open(t)) view.append(talkPlayer(t));
  else if (t) view.append(h('div.card', h('p', '🔒 ' + unitLabel(t.unit) + '-ийн яриа тэр ангийг үзсэний дараа нээгдэнэ.'),
    h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => go('#/u/' + t.unit) }, '📺 ' + unitLabel(t.unit) + ' руу')));

  // the list
  Talks.books.forEach(b => {
    view.append(h('h2.sec', 'Friends · ' + b.season + '-р улирал'));
    if (b.about_mn) view.append(h('div.sec-note', b.about_mn));
    b.talks.forEach(x => {
      const ok = Talks.open(x), r = Talks.rec(x.id), A = Talks.audioIdx[x.id];
      const badge = !ok ? '🔒' : r && r.r ? { ok: '😀', half: '🙂', no: '😕' }[r.r] : r && r.n ? '✓' : '▶';
      view.append(h('button.card.talk-row' + (ok ? '' : '.locked') + (t && x.id === t.id ? '.cur' : ''), {
        type: 'button', onclick: () => ok ? go('#/talks/' + x.id) : toast('🔒 Эхлээд ' + unitLabel(x.unit) + '-ийг нээгээрэй')
      },
        h('span.talk-n', String(x.n)),
        h('span.talk-t', h('span', x.title), h('span.sec-mn', unitLabel(x.unit) + (A ? ' · ' + mmss(A.dur) : '') + (r && r.n ? ' · ' + r.n + ' удаа' : ''))),
        h('span.talk-s', badge)));
    });
  });
  if (Talks.books[0]) view.append(castCard('👥 Дүрүүд', Talks.books[0].cast));
}

// who is who; names = only these people
function castCard(title, cast, names) {
  const ks = Object.keys(cast || {}).filter(k => k !== 'Man' && k !== 'Woman' && (!names || names.indexOf(k) >= 0));
  return ks.length ? h('div', h('h2.sec', title), h('div.card.talk-cast', ks.map(k => h('div', h('b', k), ' — ', cast[k].mn)))) : '';
}

function talkPlayer(t) {
  const A = Talks.audioIdx[t.id], a = Talks.ensureAudio();
  const isCur = Talks.cur === t.id;
  const s = State.data.settings;
  const bar = h('div.tp-bar-fill'), time = h('span.tp-time', '0:00 / ' + mmss(A.dur));
  const playBtn = h('button.tp-play', { type: 'button', 'aria-label': 'Тоглуулах', onclick: () => isCurNow() ? Talks.toggle() : Talks.play(t.id) }, '▶');
  const isCurNow = () => Talks.cur === t.id && a.src;
  const left = !(isCur && a.src) && (Talks.rec(t.id) || {}).pos;       // left half-way: ▶ goes on from there
  if (left) { bar.style.width = (100 * left / A.dur).toFixed(1) + '%'; time.textContent = mmss(left) + ' / ' + mmss(A.dur); }
  const track = h('div.tp-bar', {
    onclick: (e) => {
      const r = track.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (isCurNow()) a.currentTime = x * (a.duration || A.dur); else Talks.play(t.id, x * A.dur);
    }
  }, bar);
  const firstAt = p => { const m = A.marks.find(x => x[1] === p); return m ? m[0] : 0; };
  const PARTS = [['a', '1 Сонсох'], ['q', '2 Асуулт'], ['r', '3 Давтах'], ['b', '4 Дахин']];
  const parts = PARTS.map(([p, l]) => h('button.tp-part', { type: 'button', 'data-p': p, onclick: () => Talks.play(t.id, firstAt(p)) }, l));

  // transcript: hidden at first (listen before you read)
  const lines = t.lines.map(([who, en, mn], i) => h('button.talk-line', {
    type: 'button', onclick: () => { const m = A.marks.find(x => x[1] === 'a' && x[2] === i); if (m) Talks.play(t.id, m[0]); }
  }, h('span.talk-who', who), h('span.talk-en', talkText(en)), h('span.talk-mn', mn)));
  const box = h('div.talk-text', lines,
    h('div.q-label.talk-qh', '❓ Ойлгосон уу?'),
    t.questions.map(([q, ans, mn]) => {
      const el = h('button.talk-q', { type: 'button', onclick: () => el.classList.add('open') },
        h('span.talk-en', q), h('span.talk-ans', '→ ' + ans), h('span.talk-mn', mn), h('span.talk-tap', 'Хариултыг харах'));
      return el;
    }));
  const showBtn = h('button.btn.btn-ghost.btn-block', {
    type: 'button', onclick: () => { box.classList.toggle('show'); showBtn.textContent = box.classList.contains('show') ? '🙈 Текстийг нуух' : '📄 Текст + орчуулга харах'; }
  }, '📄 Текст + орчуулга харах');

  const r = Talks.rec(t.id);
  const rate = (k) => {
    const rr = State.data.talks[t.id] || (State.data.talks[t.id] = { n: 0 });
    rr.r = k; State.save();
    rateRow.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    toast(k === 'ok' ? '😀 Гайхалтай!' : k === 'half' ? '🙂 Дахиад нэг сонсоод үз' : '😕 Текстийг хараад дахин сонсоорой');
  };
  const rateRow = h('div.talk-rate', [['ok', '😀 Бүгдийг'], ['half', '🙂 Ихэнхийг'], ['no', '😕 Бага']].map(([k, l]) =>
    h('button' + (r && r.r === k ? '.on' : ''), { type: 'button', 'data-k': k, onclick: () => rate(k) }, l)));

  const speed = h('div.seg.tp-speed', [[0.8, '🐢 0.8×'], [1, '1×']].map(([v, l]) => h('button' + ((s.talkRate || 1) === v ? '.on' : ''), {
    type: 'button', onclick: (e) => {
      s.talkRate = v; State.save();
      if (Talks.audio) Talks.audio.playbackRate = v;
      speed.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget));
    }
  }, l)));
  const autoBtn = h('button.toggle' + (Talks.auto ? '.on' : ''), {
    type: 'button', 'aria-pressed': String(Talks.auto), onclick: () => {
      Talks.auto = !Talks.auto; autoBtn.classList.toggle('on', Talks.auto); autoBtn.setAttribute('aria-pressed', String(Talks.auto));
    }
  }, h('span'));

  const card = h('div.card.tp',
    h('div.tp-kicker', 'Яриа ' + t.n + ' · ' + unitLabel(t.unit)),
    h('div.tp-title', t.title), h('div.page-sub', t.title_mn),
    h('div.tp-ctrl',
      Talks.only ? null : h('button.btn-icon', { type: 'button', 'aria-label': 'Өмнөх', onclick: () => isCurNow() ? Talks.step(-1) : null }, '⏮'),
      h('button.btn-icon', { type: 'button', 'aria-label': '10 секунд буцах', onclick: () => { if (isCurNow()) a.currentTime = Math.max(0, a.currentTime - 10); } }, '↺'),
      playBtn,
      h('button.btn-icon', { type: 'button', 'aria-label': '10 секунд урагш', onclick: () => { if (isCurNow()) a.currentTime += 10; } }, '↻'),
      Talks.only ? null : h('button.btn-icon', { type: 'button', 'aria-label': 'Дараагийн', onclick: () => isCurNow() ? Talks.step(1) : Talks.play(t.id, 0) }, '⏭')),
    track, h('div.tp-row', time, speed),
    h('div.tp-parts', parts),
    h('p.small.muted.tp-help', '1 бүтэн яриа → 2 асуулт (хариулах завсартай) → 3 мөр бүрийн дараа өөрөө давтах → 4 дахин бүтэн. Дэлгэц түгжээтэй байсан ч тоглоно.'),
    Talks.only ? null : h('div.set-row', h('span', '⏭ Дараагийн яриаг автоматаар'), autoBtn),
    h('div.q-label', 'Хэр ойлгосон бэ?'), rateRow);

  // as a level of the episode: once heard to the end, the next level opens (or its button stands here)
  const nextBox = h('div.talk-next'), u = Content.unit(t.unit);
  const showNext = () => { const nx = Talks.only && nextLevel(u, 5); if (nx) nextBox.replaceChildren(nextLevelButton(u, nx, nextBox)); else if (Talks.only) nextBox.replaceChildren(...practiceButtons(u)); };
  if (Talks.only && r && r.n) {
    const nx = nextLevel(u, 5);
    if (nx) nextBox.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => openLevel(u, nx) }, '▶ Lv' + nx.no + ' · ' + nx.ico + ' ' + nx.name));
    else nextBox.append(...practiceButtons(u));
  }

  Talks.view = { id: t.id, bar, time, playBtn, parts, lines, box, lineNow: null, done: showNext };
  setTimeout(() => Talks.paint(), 0);
  const speakBtn2 = h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => { Speak.unlock(); Speak.back = location.hash; go('#/speak/' + encodeURIComponent('t:' + t.id)); } }, '🎙️ Энэ яриаг мөр мөрөөр дуудаж давтах');
  return h('div', card, nextBox, speakBtn2, showBtn, box);
}
