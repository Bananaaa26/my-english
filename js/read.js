/* read.js — 📖 Унших: news, papers and Galí, read sentence by sentence, then written about.
   A text = data/read/<id>.json (unit "read/<id>") with four levels: 1 words · 2 reading (#/reader/<id>, this file) ·
   3 understanding (Q.choice) · 4 writing (Q.chunks → Q.write → Q.summary).
   Sentences are stored in chunks, in English word order, each with its Mongolian; `1` marks the core (who + did what). */
'use strict';

const READ_SHELVES = [
  { id: 'news', name: '☀️ Мэдээ', note: 'Төв банкны жинхэнэ мэдэгдэл, тойм' },
  { id: 'paper', name: '📄 Paper', note: 'Aruoba & Drechsel (2024): бүтэн өгүүлэл 13 хэсгээр, илтгэлд бэлтгэнэ' },
  { id: 'gali', name: '📘 Galí', note: 'Хялбар дүгнэлт + номын жинхэнэ өгүүлбэр' }
];
const READ_LEVEL = ['', 'Хялбар', 'Дунд', 'Хүнд'];
const READ_OFF = ['p01', 'p02', 'p03'];      // off the shelf (the user wants one paper there); files, progress and learned words stay
const NATIVE_WPM = 240;      // average silent reading speed of native readers (words a minute)

function readRec(u) { const R = State.data.reads; return R[u.data.id] || (R[u.data.id] = { pos: 0, runs: [], text: '', day: '' }); }
function readWords(u) { return u.data.full.join(' ').split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length; }
function dueReadWords() {
  const t = today();
  return SRS.learned().filter(id => Content.get(id).kind === 'rword' && State.data.items[id].due <= t);
}

/* ---------- #/read: all texts ---------- */
function viewRead(view) {
  pickHead(view, 'Мэдээ · paper · ном', '📖 Унших');
  const due = dueReadWords();
  if (due.length) view.append(h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: startReadReview },
    '🔁 Уншлагын үг давтах · ' + Math.min(due.length, SESSION_MAX)));
  READ_SHELVES.forEach(S => {
    const units = Content.units.filter(u => u.type === 'read' && u.data.shelf === S.id && READ_OFF.indexOf(u.data.id) < 0);
    if (!units.length) return;
    view.append(h('h2.sec', S.name), h('div.sec-note', S.note));
    if (S.id === 'paper') view.append(h('button.card.talk-home', { type: 'button', onclick: () => go('#/full') },
      h('span.tile-ico', '📜'),
      h('span', h('b', 'Бүтэн эх бичвэр'), h('br'), h('span.muted.small', FullText.doc ? 'Үгчлэн, өгүүлбэр бүр орчуулгатай · ' + FullText.doneN() + '/' + FullText.units.length + ' хэсэг' : 'Үгчлэн, өгүүлбэр бүр орчуулгатай: файлаа нэг удаа оруул')),
      h('span.chev', '›')));
    units.forEach(u => view.append(unitCard(u)));
  });
}

function startReadReview() {
  const queue = shuffle(dueReadWords()).slice(0, SESSION_MAX).map(id => ({ id, mode: SRS.nextMode(id) }));
  if (!queue.length) return toast('Өнөөдөр давтах үг алга 👏');
  Session.start({ title: 'Уншлагын үг', type: 'words', queue, back: '#/read' });
}

/* ---------- pieces of a text ---------- */
// the sentence with its studied words underlined; onWord(item) when one is tapped
function readSentence(u, i, onWord) {
  const s = u.data.full[i], box = h('span');
  const marks = (u.gloss ? u.gloss(i) : u.itemIds.map(id => Content.get(id)).filter(w => w.s === i))
    .map(w => ({ w, at: s.toLowerCase().indexOf(w.in_quote.toLowerCase()) })).sort((a, b) => a.at - b.at);
  let p = 0;
  marks.forEach(({ w, at }) => {
    if (at < p) return;
    const end = at + w.in_quote.length;
    box.append(s.slice(p, at), h('span.word-tap', { role: 'button', onclick: () => onWord(w) }, s.slice(at, end)));
    p = end;
  });
  box.append(s.slice(p));
  return box;
}

function readFullText(u) {
  const box = h('div.read-text');
  let par = null;
  u.data.sents.forEach((s, i) => {
    (s.h || []).forEach(x => box.append(h('p.read-h', x[0])));
    if (!par || s.p) box.append(par = h(s.k ? 'p.read-note' : 'p'));
    par.append(u.data.full[i] + ' ');
  });
  return box;
}

function showReadText(u) {
  askSheet({ title: u.data.title, extra: readFullText(u), buttons: [{ label: 'Хаах', cls: 'primary', value: 'ok' }] });
}

/* ---------- 📜 the whole paper, word for word ----------
   A paper under copyright must not be on this public site. Its text comes from a private file that the user opens once
   (made from the user's own PDF); it stays in this device's IndexedDB and is never sent anywhere. Progress = reads[<part id>]. */
const FullText = {
  doc: null, units: [], byWord: null,

  db(mode, fn) {
    return new Promise((ok, no) => {
      const o = indexedDB.open('fge_private', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('docs');
      o.onerror = () => no(o.error);
      o.onsuccess = () => {
        const tx = o.result.transaction('docs', mode), rq = fn(tx.objectStore('docs'));
        tx.oncomplete = () => { o.result.close(); ok(rq.result); };
        tx.onerror = tx.onabort = () => { o.result.close(); no(tx.error); };
      };
    });
  },
  async load() {
    try { const d = await this.db('readonly', s => s.get('paper')); if (d) this.use(d); } catch (e) { /* private window: no storage */ }
  },
  // a wrong file must not replace a good one
  async open(file) {
    const d = JSON.parse(await file.text());
    if (!d || d.app !== 'friends-fun-text' || !Array.isArray(d.parts) || !d.parts.length ||
      !d.parts.every(p => p.id && p.title && p.sents.length && p.sents.every(s => s.en && s.mn))) throw new Error('format');
    await this.db('readwrite', s => s.put(d, 'paper'));
    this.use(d);
  },
  use(d) {
    this.doc = d; this.byWord = null;
    this.units = d.parts.map((p, i) => {
      const u = { key: 'full/' + p.id, type: 'full', label: String(i + 1), title: p.title, itemIds: [], gloss: n => this.gloss(u, n),
        data: { id: p.id, src: d.id, title: p.title, title_mn: p.title_mn, units: p.units || [], full: p.sents.map(s => s.en),
          sents: p.sents.map(s => Object.assign({}, s, { c: [[s.en, s.mn, 1]] })) } };
      return u;
    });
  },
  unit(id) { return this.units.find(u => u.data.id === id); },
  after(u) { return u.type === 'full' ? this.units[this.units.indexOf(u) + 1] || null : null; },
  partsOf(id) { return this.units.filter(u => u.data.units.indexOf(id) >= 0); },
  doneN() { return this.units.filter(u => readRec(u).runs.length).length; },

  // words with a known meaning in sentence n: longest first, each one once
  gloss(u, n) {
    if (!this.byWord) {
      const G = Object.entries(this.doc.gloss || {}).map(([w, mn]) => ({ en: w, mn }));
      Content.units.filter(x => x.type === 'read' && x.data.src === this.doc.id).forEach(x => x.itemIds.forEach(id => {
        const w = Content.get(id);
        if (!G.some(g => g.en === w.in_quote.toLowerCase())) G.push({ en: w.in_quote.toLowerCase(), mn: w.mn, en_simple: w.en_simple });
      }));
      this.byWord = G.sort((a, b) => b.en.length - a.en.length);
    }
    const s = u.data.full[n].toLowerCase(), used = [], out = [], letter = c => /[a-z-]/.test(c || '');
    this.byWord.forEach(g => {
      const at = s.indexOf(g.en), end = at + g.en.length;
      if (at < 0 || letter(s[at - 1]) || letter(s[end]) || used.some(([a, b]) => at < b && end > a)) return;
      used.push([at, end]);
      out.push({ en: g.en, mn: g.mn, en_simple: g.en_simple, in_quote: g.en });
    });
    return out;
  }
};
function readBack(u) { return u.type === 'full' ? '#/full' : '#/u/' + u.key; }

function fullCard(u) {
  const r = State.data.reads[u.data.id] || { pos: 0, runs: [] }, n = u.data.sents.length, S = u.data.sents, a = S[0].page, b = S[n - 1].page;
  return h('button.card.unit-card', { type: 'button', onclick: () => go('#/reader/' + u.data.id) },
    h('div.unit-label', '📜' + u.label),
    h('div.unit-body',
      h('div.unit-title', u.title),
      h('div.unit-meta', h('span.muted.small', u.data.title_mn + ' · PDF х.' + a + (b > a ? '–' + b : '')),
        h('span.unit-count', r.pos ? Math.min(r.pos, n) + '/' + n : r.runs.length ? '✓ ' + n : '0/' + n))),
    h('div.chev', '›'));
}

function viewFull(view) {
  const d = FullText.doc;
  pickHead(view, 'Paper · эх бичвэр', '📜 Бүтэн эх бичвэр', '#/read');
  const inp = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => {
    const f = inp.files[0];
    if (!f) return;
    FullText.open(f).then(() => { toast('📜 Бүтэн эх бичвэр орлоо'); route(); },
      e => toast(e && e.message === 'format' || e instanceof SyntaxError ? 'Энэ файл биш байна. w32417-friends-fun.json-ийг сонгоорой' : 'Утсанд хадгалж чадсангүй. Дахин оролдоорой', 4000));
    inp.value = '';
  } });
  const pick = (label, cls) => h('button.btn.btn-block' + cls, { type: 'button', onclick: () => inp.click() }, label);
  view.append(inp);
  if (!d) {
    view.append(h('div.card.read-intro',
      h('p', 'Өгүүлэл зохиогчийн эрхтэй тул эх бичвэр нь нийтийн сайт дээр биш, зөвхөн энэ утсанд хадгалагдана. Нэг л удаа оруулна.'),
      h('p', '1. Доорх товчийг дар'), h('p', '2. Google Drive → 00_Inbox'), h('p', '3. ', h('b', 'w32417-friends-fun.json'), '-ийг сонго')),
      pick('📥 Файлаа сонгох', '.btn-primary'));
    return;
  }
  view.append(h('div.card.read-intro', h('b', d.title), h('div.small.muted', d.by)));
  FullText.units.forEach(u => view.append(fullCard(u)));
  if (d.link) view.append(h('a.btn.btn-ghost.btn-block', { href: d.link, target: '_blank', rel: 'noopener' }, '🌐 NBER дээр нээх'));
  view.append(pick('📥 Файлаа шинэчлэх', '.btn-ghost'));
}

/* ---------- level 2: the reader ---------- */
const Reader = {
  u: null, view: null, i: 0, t0: 0, hidAt: 0,

  leave() { this.view = null; this.t0 = 0; this.hidAt = 0; },

  open(view, id) {
    const u = Content.unit('read/' + id) || FullText.unit(id);
    if (!u) return go('#/read');
    if (u.type === 'read') State.data.opened[u.key] = Date.now();
    this.u = u; this.view = view;
    const pos = readRec(u).pos || 0;
    this.i = pos <= u.data.sents.length ? pos : 0;
    this.render();
  },

  // one sentence forward / back (buttons and swipe); the step after the last sentence = the whole text against the clock
  step(d) {
    const n = this.u.data.sents.length, to = this.i + d;
    if (this.t0 || to < 0 || to > n) return;
    if (Speech.audio) Speech.audio.pause();
    this.i = to;
    readRec(this.u).pos = to; State.save();
    this.render(d);
  },

  // time spent outside the app does not count
  hide() { if (this.t0) this.hidAt = Date.now(); },
  show() { if (this.t0 && this.hidAt) { this.t0 += Date.now() - this.hidAt; this.hidAt = 0; } },

  frame(d) {
    const u = this.u, n = u.data.sents.length;
    this.view.innerHTML = '';
    const card = h('div.card.read-card' + (d < 0 ? '.slide-back' : d > 0 ? '.slide-fwd' : '')), foot = h('div.s-foot.read-foot');
    this.view.append(h('div.s-top',
      h('button.btn-icon', { type: 'button', 'aria-label': 'Гарах', onclick: () => go(readBack(u)) }, '✕'),
      h('div.progress', h('div.progress-bar', { style: 'width:' + Math.round(this.i / n * 100) + '%' })),
      h('div.combo', this.i < n ? (this.i + 1) + '/' + n : '⏱')), card, foot);
    window.scrollTo(0, 0);
    return { card, foot };
  },

  render(d) {
    const u = this.u, n = u.data.sents.length, i = this.i;
    if (i >= n) return this.whole(d);
    const s = u.data.sents[i], full = u.data.full[i], { card, foot } = this.frame(d);
    const gloss = h('div.read-gloss'), help = h('div');
    const onWord = w => {
      gloss.replaceChildren(h('b', w.en), ' — ' + w.mn, w.en_simple ? h('div.info-simple', '= ' + w.en_simple) : '');
      Speech.say(cleanSpeak(w.en), 1);
    };
    (s.h || []).forEach(([en, mn]) => card.append(h('div.read-head', en, h('span', mn))));
    if (s.k) card.append(h('div.q-label', s.k === 'fn' ? 'Зүүлт тайлбар' : 'Зураг, хүснэгтийн тайлбар'));
    if (i > 0) card.append(h('div.read-prev', u.data.full[i - 1]));      // the sentence before: this, that, it … point to it
    card.append(h('div.read-sent', s.page ? h('span.read-real', (u.data.src ? '📄 PDF х.' : '📘 p.') + s.page + ' ') : null, readSentence(u, i, onWord)),
      s.f ? h('div.read-f', s.f) : '', gloss, help);          // '' and not null: append() would print the word null

    const trBtn = h('button.chip', { type: 'button', onclick: () => {
      if (trBtn.classList.toggle('on')) help.append(h('div.read-tr', s.mn)); else help.querySelector('.read-tr').remove();
    } }, '🇲🇳 Орчуулга');
    const cutBtn = h('button.chip', { type: 'button', onclick: () => {
      if (cutBtn.classList.toggle('on')) help.prepend(this.chunks(s)); else help.querySelector('.read-chunks').remove();
    } }, '🔍 Задлах');
    foot.append(
      h('div.read-tools', s.c.length > 1 ? cutBtn : '', trBtn, h('button.chip', { type: 'button', 'aria-label': 'Сонсох', onclick: () => Speech.say(full, 1) }, '🔊')),
      h('div.read-nav',
        h('button.btn.btn-ghost', { type: 'button', 'aria-label': 'Өмнөх', disabled: i === 0, onclick: () => this.step(-1) }, '‹'),
        h('button.btn.btn-primary', { type: 'button', onclick: () => this.step(1) }, i < n - 1 ? 'Ойлголоо ▶' : 'Бүтнээр нь унших ▶')));
  },

  // the sentence cut into chunks: the core stands out, a tap shows the Mongolian of one chunk
  chunks(s) {
    return h('div.read-chunks',
      h('div.q-label', 'Тод = гол цөм (хэн, юу хийсэн). Хэсэг дээр дарж утгыг нь хар.'),
      s.c.map(([en, mn, core]) => {
        const row = h('button.read-chunk' + (core ? '.core' : ''), { type: 'button', 'aria-expanded': 'false', onclick: () => {
          row.setAttribute('aria-expanded', String(row.classList.toggle('open')));
        } }, h('span', en), h('span.read-chunk-mn', mn));
        return row;
      }));
  },

  whole(d) {
    const u = this.u, { card, foot } = this.frame(d), rec = readRec(u), last = rec.runs[rec.runs.length - 1];
    card.append(h('h2', '⏱ Одоо бүтнээр нь унш'),
      h('p', 'Тусламжгүй, зогсолгүй уншаарай. Ойлгох нь хурдаас чухал.'),
      h('p.muted', readWords(u) + ' үг' + (last ? ' · өмнөх удаа ' + last[1] + ' үг/мин' : '')));
    foot.append(h('div.read-nav',
      h('button.btn.btn-ghost', { type: 'button', 'aria-label': 'Өмнөх', onclick: () => this.step(-1) }, '‹'),
      h('button.btn.btn-primary', { type: 'button', onclick: () => {
        this.t0 = Date.now(); this.hidAt = 0;
        card.replaceChildren(readFullText(u));
        foot.replaceChildren(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => this.stop(card, foot) }, '✓ Уншиж дууслаа'));
        window.scrollTo(0, 0);
      } }, '▶ Эхлэх')));
  },

  stop(card, foot) {
    const u = this.u, wpm = Math.round(readWords(u) / ((Date.now() - this.t0) / 60000));
    this.t0 = 0;
    if (wpm > 600) { toast('Хэт хурдан байна 🙂 Дахин тайван уншаарай', 3000); return this.render(); }
    card.replaceChildren(h('div.read-wpm', h('b', String(wpm)), ' үг/мин'),
      h('p.muted', 'Эх хэлтэй хүн дунджаар ' + NATIVE_WPM + ' орчим.'),
      h('h2', 'Хэр ойлгосон бэ?'));
    const rate = r => {
      const rec = readRec(u), first = rec.runs[0], t = today();
      rec.runs.push([t, wpm, r]); rec.pos = 0;
      if (u.type === 'read') State.data.lessons[u.key + ':2'] = { best: 100, done: true, date: t, n: rec.runs.length };
      let gain = 0;
      if (rec.day !== t) { rec.day = t; gain = 10; Game.addXP(gain); Game.skill('choice'); }
      State.save(); updateHeaderStats(); Sfx.play('ok');
      card.replaceChildren(...[h('div.read-wpm', h('b', String(wpm)), ' үг/мин'),
        first ? h('p', 'Анхны уншилт: ' + first[1] + ' үг/мин' + (wpm > first[1] ? ' → ' + Math.round((wpm / first[1] - 1) * 100) + '% хурдан 🎉' : '')) : null,
        gain ? h('p.muted', '+' + gain + ' XP') : null,
        r === 'no' ? h('p', 'Зүгээр. Асуултын дараа өгүүлбэрүүдээ дахин нэг задлаад үзээрэй.') : null].filter(Boolean));
      const nx = nextLevel(u, 2), np = FullText.after(u);
      foot.replaceChildren(nx ? nextLevelButton(u, nx, card) : np ? h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => go('#/reader/' + np.data.id) }, 'Дараагийн хэсэг ▶') : '',
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => { this.i = 0; this.render(); } }, '🔁 Дахин унших'),
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go(readBack(u)) }, '← Буцах'));
    };
    foot.replaceChildren(h('div.talk-rate', [['ok', '😀 Ойлгосон'], ['half', '🙂 Гол санааг'], ['no', '😕 Хэцүү']].map(([v, t]) =>
      h('button', { type: 'button', onclick: () => rate(v) }, t))));
  }
};

/* ---------- questions of levels 3 and 4 ---------- */
Object.assign(Q, {
  // understanding: English question, 4 answers; the text can be opened at any time
  choice(ctx) {
    const it = ctx.item, u = Content.unit(it.unit);
    const mn = h('button.chip', { type: 'button', onclick: () => { mn.replaceWith(h('div.prompt-tr', '🇲🇳 ' + it.q_mn)); } }, '🇲🇳');
    const tools = h('div.read-qtools', mn, h('button.chip', { type: 'button', onclick: () => showReadText(u) }, '📄 Текст'));
    ctx.card.classList.add('read-ask');
    ctx.onAnswer = () => tools.remove();        // its room goes to the explanation
    mc(ctx, null, [h('div.read-q', it.q), tools], shuffle(it.opts), it.opts[0], 'read-opt');
  },

  // put the chunks of a sentence in order from its Mongolian translation
  chunks(ctx) {
    const it = ctx.item, { card, foot } = ctx, picked = [];
    let locked = false;
    card.append(label('🧩 Хэсгүүдийг зөв дарааллаар дар'), h('div.prompt-mn.read-mn', it.mn));
    const line = h('div.dict-line.read-line'), bank = h('div.dict-bank.read-bank');
    const btn = h('button.btn.btn-primary.btn-block', { type: 'button', disabled: true, onclick: () => check() }, 'Шалгах');
    const refresh = () => {
      line.replaceChildren(...picked.map((p, k) => h('button.tile-w.in', { type: 'button', onclick: () => {
        if (locked) return;
        p.btn.classList.remove('used'); picked.splice(k, 1); refresh();
      } }, p.en)));
      if (!picked.length) line.append(h('span.dict-ph', 'Эхлээд хэн, дараа нь юу хийсэн, эцэст нь үлдсэн.'));
      btn.disabled = picked.length !== it.c.length;
    };
    let idx = shuffle(it.c.map((_, i) => i));
    if (idx.every((v, i) => v === i)) idx.push(idx.shift());      // never already in order
    idx.forEach(i => {
      const b = h('button.tile-w', { type: 'button', onclick: () => {
        if (locked || b.classList.contains('used')) return;
        b.classList.add('used'); picked.push({ en: it.c[i][0], btn: b }); refresh();
        if (State.data.settings.sound) Sfx.play('tap');
      } }, it.c[i][0]);
      bank.append(b);
    });
    card.append(line, bank); refresh();
    const check = giveUp => {
      locked = true;
      const ok = !giveUp && picked.map(p => p.en).join(' ') === it.en;
      bank.remove(); if (giveUp) line.remove();
      card.append(h('div.info-quote', it.en, speakBtn(it.en)));
      ctx.done(ok, { noInfo: true });
    };
    foot.append(btn, h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => check(true) }, 'Мэдэхгүй байна'));
  },

  // 2–3 sentences in one's own words → a model answer next to it → the user decides
  summary(ctx) {
    const it = ctx.item, { card, foot } = ctx, u = Content.unit(it.unit), rec = readRec(u);
    const words = it.use.map(w => ({ w, el: h('span.read-use', w) }));
    const ta = h('textarea.text-in', { rows: 5, spellcheck: 'true', autocomplete: 'off', placeholder: 'English…' });
    ta.value = rec.text || '';
    const mark = () => { const v = ta.value.toLowerCase(); words.forEach(x => x.el.classList.toggle('on', v.indexOf(x.w.toLowerCase()) >= 0)); };
    ta.addEventListener('input', () => { rec.text = ta.value; mark(); });
    ta.addEventListener('change', () => State.save());
    card.append(label('✍️ Өөрийн үгээр бич'), h('div.prompt-mn.read-mn', it.ask_mn),
      h('div.read-uses', h('span.small.muted', 'Эдгээрийг оруул:'), words.map(x => x.el)), ta,
      h('div', h('button.chip', { type: 'button', onclick: () => showReadText(u) }, '📄 Текст')));
    mark();
    const check = () => {
      if (tokenize(ta.value).length < 8) { toast('Дор хаяж нэг бүтэн өгүүлбэр бичээрэй'); return ta.focus(); }
      rec.text = ta.value; State.save();
      card.replaceChildren(
        h('div.compare-col', h('div.q-label', 'Таных'), h('div', ta.value)),
        h('div.read-uses', words.map(x => x.el)),
        h('div.compare-col.read-model', h('div.q-label', 'Жишээ хариулт'), h('div', it.model, speakBtn(it.model)), h('div.info-simple', it.model_mn)),
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => copyText(
          'I am learning English (level A2–B1). I read a short text and wrote a summary. Please correct my English, explain each mistake briefly in Mongolian, ' +
          'and show a better version that stays close to mine.\n\nTEXT:\n' + u.data.full.join(' ') + '\n\nMY SUMMARY:\n' + ta.value)
          .then(ok => toast(ok ? '📋 Хуулагдлаа. Claude-д буулгаарай' : 'Хуулж чадсангүй', 3000)) }, '📋 Claude-аар засуулахаар хуулах'));
      window.scrollTo(0, 0);
      foot.replaceChildren(
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => ctx.done(true, { noInfo: true }) }, '👍 Санаагаа хэлж чадсан'),
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => ctx.done(false, { noInfo: true }) }, '🔁 Дахин бичье'));
    };
    foot.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: check }, 'Жишээтэй харьцуулах'));
  }
});
