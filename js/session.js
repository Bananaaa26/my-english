/* session.js — runs a sequence of questions (daily review, lesson, endless, writing) */
'use strict';

const Session = {
  cur: null,

  /* opts: {title, type:'review'|'lesson'|'endless'|'write', queue:[{id, mode, intro}], lessonKey,
            noRetry, gen() for endless, run: a lesson left half-way (queue = what is still to ask)} */
  start(opts) {
    const run = opts.run;
    this.cur = {
      opts, queue: opts.queue.slice(), i: 0,
      base: 0,            // questions answered before this start (a continued lesson)
      n: new Set(opts.queue.map(x => x.id)).size,
      pages: [],          // one {card, foot, done} per question shown so far: a swipe brings an earlier one back as it was
      first: {}, retried: {}, combo: 0, maxCombo: 0, xp: 0, asked: 0, okFirst: 0
    };
    if (run) {
      Object.assign(this.cur, { base: run.i, n: run.n, asked: run.asked, okFirst: run.ok, xp: run.xp, maxCombo: run.max });
      run.bad.forEach(k => { this.cur.first[k] = this.cur.retried[k] = true; });
    }
    if (opts.type === 'endless' && !this.cur.queue.length) this.cur.queue.push(opts.gen());
    Speech.unlock();   // we are inside the tap that started the session (iOS)
    if (location.hash !== '#/session') location.hash = '#/session';
    else this.render();
  },

  exit() {
    if (!this.cur) return go('#/');
    const c = this.cur;
    if (c.opts.type === 'endless' && c.asked > 0) return this.finish();
    if (c.asked === 0) { this.cur = null; return go(c.opts.back || '#/'); }
    const key = c.opts.lessonKey, open = c.pages.some(p => !p.done) ? 1 : 0;
    const left = c.queue.length - c.pages.length + open;                  // with the wrong ones that come again
    // a lesson shows the same numbers as its card on the episode page
    const total = key ? c.n : c.queue.length, at = key ? c.asked : total - left;
    const pct = Math.min(99, Math.round(at / total * 100));
    askSheet({
      emoji: left <= 3 ? '🏁' : '🥺',
      title: left <= 3 ? 'So close! Just ' + left + ' to go' : 'Leaving already?',
      text: 'You\'ve answered ' + at + ' of ' + total + '. ' + (key ? 'Next time you continue from here.' : 'Everything you answered is saved.'),
      extra: h('div.ask-progress',
        h('div.progress', h('div.progress-bar', { style: 'width:' + pct + '%' })),
        h('div.ask-stats', h('span', pct + '% done'), h('span', Math.round(c.okFirst / c.asked * 100) + '% correct'), h('span', '+' + c.xp + ' XP'))),
      buttons: [
        { label: '💪 Keep going', cls: 'primary', value: 'stay' },
        { label: 'End session', cls: 'ghost', value: 'quit' },
        c.opts.fresh && { label: '↺ Start over', cls: 'ghost', value: 'over' }
      ].filter(Boolean)
    }).then(v => {
      if (this.cur !== c) return;
      if (v === 'over') return c.opts.fresh();
      if (v !== 'quit') return;
      this.cur = null; go(c.opts.back || '#/');
    });
  },

  // dir: 'back' | 'fwd' = moving between questions already shown (only changes the animation)
  render(dir) {
    const c = this.cur, view = $('#view');
    if (!c) return go('#/');
    if (c.i >= c.queue.length) {
      if (c.opts.type === 'endless') c.queue.push(c.opts.gen());
      else return this.finish();
    }
    const total = c.opts.type === 'endless' ? null : c.queue.length;
    const at = c.base + Math.max(c.i, c.pages.length - 1);
    view.innerHTML = '';
    const top = h('div.s-top',
      h('button.btn-icon', { type: 'button', 'aria-label': 'Гарах', onclick: () => this.exit() }, '✕'),
      total ? h('div.progress', h('div.progress-bar', { style: 'width:' + Math.round(at / (c.base + total) * 100) + '%' }))
        : h('div.s-endless', '∞ ' + c.asked + ' асуулт'),
      h('div.combo' + (c.combo >= 5 ? '.hot' : ''), c.combo >= 5 ? '🔥×2' : (c.combo ? c.combo + '✓' : '')));
    window.scrollTo(0, 0);
    const old = c.pages[c.i];
    if (old) {
      old.card.classList.remove('slide-in', 'slide-back', 'slide-fwd');
      if (dir) old.card.classList.add(dir === 'back' ? 'slide-back' : 'slide-fwd');
      view.append(top, old.card, old.foot);
      return;
    }
    const q = c.queue[c.i], item = Content.get(q.id);
    Speech.prefetch([cleanSpeak(item.en || ''), item.quote, item.example, item.full, item.key]);
    const card = h('div.card.q-card.slide-in');
    const foot = h('div.s-foot' + (c.opts.type === 'endless' ? '.two' : ''));   // two buttons after an answer: keep their room free
    const page = c.pages[c.i] = { card, foot, done: false };
    view.append(top, card, foot);
    const ctx = { q, item, card, foot, page, done: (ok, extra) => this.answer(q, item, ok, ctx, extra) };
    if (q.intro) return this.renderIntro(ctx);
    (Q[q.mode] || Q.meaning)(ctx);
  },
  // draw the current (unanswered) question again
  redraw() { const c = this.cur; if (c) { c.pages.length = c.i; this.render(); } },

  // swipe right: the previous question; false when there is none
  back() {
    const c = this.cur;
    if (!c || c.i === 0) return false;
    if (Speech.audio) Speech.audio.pause();
    c.i--; this.render('back');
    return true;
  },
  // swipe left: forward again, never past an unanswered question
  forward() {
    const c = this.cur;
    if (!c || !c.pages[c.i] || !c.pages[c.i].done) return false;
    c.i++; this.render('fwd');
    return true;
  },

  // after every answer: a lesson left half-way goes on from the next question (startLesson reads this back)
  saveRun() {
    const c = this.cur, key = c.opts.lessonKey;
    if (!key) return;
    State.data.runs[key] = {
      i: c.base + c.i + 1, q: c.queue.slice(c.i + 1).map(x => [x.id, x.mode]), bad: Object.keys(c.retried),
      asked: c.asked, ok: c.okFirst, n: c.n, xp: c.xp, max: c.maxCombo
    };
  },

  renderIntro(ctx) {
    const { item, card, foot } = ctx;
    ctx.page.done = true;
    card.classList.add('is-intro');
    card.append(h('div.badge.badge-new', 'ШИНЭ'), infoBlock(item, true));
    if (['friends', 'gali_term', 'gali_pattern', 'lecture'].indexOf(item.kind) >= 0) Speech.auto(cleanSpeak(item.en || ''));
    foot.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { this.cur.i++; this.render(); } }, 'Ойлголоо ▶'));
  },

  answer(q, item, ok, ctx, extra) {
    const c = this.cur;
    const firstTime = !c.first[q.id + q.mode];
    if (firstTime) { c.first[q.id + q.mode] = true; c.asked++; if (ok) c.okFirst++;
      if (c.opts.type === 'review') State.day().rev = SRS.reviewDone() + 1; }
    SRS.grade(q.id, ok);
    Game.skill(q.mode);
    if (q.mode === 'w2' && !(extra && extra.skipped)) Game.addWrite();
    let gain = 0;
    if (ok) {
      c.combo++; c.maxCombo = Math.max(c.maxCombo, c.combo);
      gain = 10 * (c.combo >= 5 ? 2 : 1);
      c.xp += gain;
      Game.addXP(gain);
      Sfx.play('ok');
    } else {
      c.combo = 0;
      Sfx.play('bad');
      if (!c.opts.noRetry && !c.retried[q.id + q.mode]) {
        c.retried[q.id + q.mode] = true;
        c.queue.push({ id: q.id, mode: q.mode });
      }
    }
    this.saveRun();
    State.save();
    if (navigator.vibrate) navigator.vibrate(ok ? 15 : [40, 40, 40]);

    // feedback
    const { card, foot } = ctx;
    ctx.page.done = true;
    card.classList.add('answered', ok ? 'is-ok' : 'is-bad');
    const banner = h('div.fb-banner' + (ok ? '.ok' : '.bad'),
      ok ? ('Зөв! +' + gain + ' XP' + (gain > 10 ? ' 🔥' : '')) : 'Буруу — дараа дахин асууна');
    // the explanation goes to the top of the card. In choice questions it fills the area above the word,
    // so the word and the answer buttons stay exactly where they are
    const info = extra && extra.noInfo ? null : h('div.fb-info', infoBlock(item, false, ctx.skip));
    if (info && ctx.above) {
      const a = ctx.above, was = ctx.main.offsetHeight, room = parseFloat(getComputedStyle(a).minHeight) || 0;
      a.replaceChildren(banner, info); a.scrollTop = 0;
      if (ctx.onAnswer) ctx.onAnswer();
      // a filled-in sentence may need one more line: take it from the room above, not from the answers
      a.style.minHeight = Math.max(80, room - (ctx.main.offsetHeight - was)) + 'px';   // (0 when removed)
      const more = () => a.classList.toggle('more', a.scrollHeight - a.scrollTop - a.clientHeight > 4);   // fades out while there is more to scroll
      a.addEventListener('scroll', more, { passive: true }); more();
    } else card.prepend(banner, info || '');
    foot.innerHTML = '';
    const next = h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { c.i++; this.render(); } }, 'Цааш ▶');
    foot.append(next);
    if (c.opts.type === 'endless') foot.append(h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => this.finish() }, 'Дуусгах'));
    setTimeout(() => next.focus({ preventScroll: true }), 50);
    if (!ctx.above) setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 60);   // the explanation is at the top
    // Lv1: after choosing the meaning, hear the word inside its sentence
    const ex = item.quote || item.example;
    if (q.mode === 'meaning' && ex) setTimeout(() => { if (this.cur === c && c.pages[c.i] === ctx.page) Speech.auto(ex); }, 450);
    // the listening line once more after a right answer
    if (q.mode === 'dictate' && ok) setTimeout(() => { if (this.cur === c && c.pages[c.i] === ctx.page) Speech.auto(item.line); }, 450);
    updateHeaderStats();
  },

  finish() {
    const c = this.cur, view = $('#view');
    if (!c) return go('#/');
    const o = c.opts;
    const pct = c.asked ? Math.round(c.okFirst / c.asked * 100) : 0;
    if (o.type === 'lesson' && o.lessonKey) {
      const L = State.data.lessons[o.lessonKey] || { best: 0 };
      const n = c.n;
      if (n > SESSION_MAX && L.n !== n) L.best = 0;   // the old score was for the first 12 phrases only
      L.n = n;
      L.best = Math.max(L.best || 0, pct); L.done = true; L.date = today();
      State.data.lessons[o.lessonKey] = L;
      delete State.data.runs[o.lessonKey];
    }
    State.save();
    this.cur = null;
    Sfx.play('done');
    if (c.asked) confetti();
    view.innerHTML = '';
    const card = h('div.card.summary.slide-in',
      h('div.summary-emoji', pct >= 80 ? '🎉' : pct >= 50 ? '👍' : '💪'),
      h('h2', o.title + ' — дууслаа'),
      h('div.summary-stats',
        stat(pct + '%', 'эхний оролдлогоор зөв'),
        stat('+' + c.xp, 'XP'),
        stat(c.maxCombo, 'хамгийн урт combo')));
    view.append(card);
    const btns = h('div.stack');
    const nx = o.next && o.next();
    if (nx) btns.append(nextLevelButton(o.unit, nx, card));
    else if (o.unit && o.unit.type === 'friends') btns.append(...practiceButtons(o.unit, o.lv));
    if (o.type === 'review') {
      const left = SRS.todayLeft();
      if (left > 0) btns.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: startReview }, '▶ Дахиад (' + left + ' үлдсэн)'));
    }
    if (o.again) btns.append(h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: o.again }, '🔁 Дахин хийх'));
    btns.append(h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go(o.back || '#/') }, o.back ? '← Буцах' : '🏠 Нүүр хуудас'));
    view.append(btns);
    function stat(v, l) { return h('div.stat', h('div.stat-v', String(v)), h('div.stat-l', l)); }
  }
};

/* "▶ Lv3 · …" after a finished level. A level not done yet opens by itself after a few seconds, unless the user
   has already gone somewhere else; `anchor` = an element of the page the button belongs to. */
const NEXT_WAIT = 4;   // seconds: long enough to see the score
function nextLevelButton(u, L, anchor) {
  const text = '▶ Lv' + L.no + ' · ' + L.ico + ' ' + L.name;
  const btn = h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => openLevel(u, L) }, text);
  if (levelRec(u, L.lv).done) return btn;
  let left = NEXT_WAIT;
  const stay = h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => stop() }, 'Энд үлдэх');
  const stop = () => { clearInterval(timer); btn.textContent = text; stay.remove(); };
  const paint = () => { btn.textContent = text + ' (' + left + ')'; };
  const timer = setInterval(() => {
    if (!anchor.isConnected) return clearInterval(timer);
    if (--left > 0) return paint();
    clearInterval(timer); openLevel(u, L);
  }, 1000);
  paint();
  return h('div.stack', btn, stay);
}

/* 🎙️ Хэлэх and ✍️ Бичих are not levels: after the last level they are offered, never opened by themselves. */
function practiceButtons(u, not) {
  return unitPractice(u).filter(L => L.lv !== not).map(L =>
    h('button.btn.btn-block.btn-' + L.cls, { type: 'button', onclick: () => openLevel(u, L) }, L.ico + ' ' + L.name));
}

/* ---------- info shown in intro cards & after answers ---------- */
// skip: {word, quote} = leave out what already stands above the answers (quote = the sentence and its translation)
function infoBlock(it, big, skip) {
  skip = skip || {};
  const box = h('div.info' + (big ? '.big' : ''));
  if (it.kind === 'w2') {
    box.append(h('div.info-en', it.en, speakBtn(it.en)), h('div.info-mn', it.mn), h('div.info-src', it.src));
    return box;
  }
  if (it.kind === 'insight') {
    box.append(h('div.info-q', '🧠 ' + it.q));
    box.append(h('ol.steps-list', it.steps.map(t => h('li', t))));
    box.append(keyBox(it));
    if (it.ref) box.append(h('div.info-src', it.ref));
    return box;
  }
  if (it.kind === 'myth') {
    box.append(h('div.tf-verdict' + (it.truth ? '.yes' : '.no'), it.truth ? '✅ Үнэн' : '❌ Худал'),
      h('div.info-q', it.claim), h('div.info-simple', it.why));
    if (it.ref) box.append(h('div.info-src', it.ref));
    return box;
  }
  if (it.kind === 'rq') {
    box.append(h('div.info-simple', it.why_mn), h('div.info-quote', it.sent, speakBtn(it.sent)), h('div.info-quote-mn', it.sent_mn));
    return box;
  }
  if (it.kind === 'hear') {
    box.append(h('div.info-quote', it.line, speakBtn(it.line)),
      h('div.info-mn', it.mn), sayTricks(it.line, it), ruleButton(it.rule),
      h('div.info-src', '— ' + it.speaker + (it.time ? ' · ' + it.time : '')));
    return box;
  }
  if (it.kind === 'layered') {
    box.append(h('div.info-quote', it.full, speakBtn(it.full)), h('div.info-mn', it.mn), h('div.info-src', 'Galí, p.' + it.page));
    return box;
  }
  const quote = it.quote || it.example;
  if (!skip.word) box.append(h('div.info-en', quote ? h('span.word-tap', { onclick: () => Speech.say(quote, 1) }, it.en) : it.en, speakBtn(cleanSpeak(it.en))));
  box.append(h('div.info-mn', it.mn));
  if (it.en_simple) box.append(h('div.info-simple', '= ' + it.en_simple));
  if (it.explain_mn) box.append(h('div.info-simple', it.explain_mn));
  if (it.tip_mn && big) box.append(h('div.info-tip', '💡 ' + it.tip_mn));
  if (quote) {
    if (!skip.quote) box.append(h('div.info-quote', '“' + quote + '”', speakBtn(quote)));
    if (!skip.quote && (it.quote_mn || it.example_mn)) box.append(h('div.info-quote-mn', it.quote_mn || it.example_mn));
    if (it.speaker) box.append(h('div.info-src', '— ' + it.speaker + (it.time ? ' · ' + it.time : '')));
    else if (it.page) box.append(h('div.info-src', 'Galí, p.' + it.page));
  }
  if (it.kind === 'lecture' && it.ref) box.append(h('div.info-src', it.ref));
  return box;
}

// lecture card: the one-line takeaway in English (with sound) + Mongolian + optional formula
function keyBox(it) {
  return h('div.key-box',
    h('div.q-label', '💡 Гол санаа'),
    it.formula ? h('div.formula', it.formula) : null,
    h('div.key-en', it.key, speakBtn(it.key)),
    h('div.info-mn', it.key_mn));
}

function cleanSpeak(s) {
  return s.replace(/\([^)]*\)/g, ' ').replace(/\.\.\.|…/g, ' ').replace(/\b[XY]\b/g, ' ').replace(/\s+/g, ' ').trim();
}

/* ---------- distractors ---------- */
function options(item, field, n) {
  const mine = item[field];
  const seen = {}; seen[mine.toLowerCase()] = 1;
  let pool = Content.ofKind(item.kind).filter(x => x.id !== item.id);
  pool = shuffle(pool).filter(x => {
    const v = x[field]; if (!v || seen[v.toLowerCase()] || (x.mn && x.mn === item.mn)) return false;      // same meaning = also right
    seen[v.toLowerCase()] = 1; return true;
  });
  return shuffle([mine].concat(pool.slice(0, n || 3).map(x => x[field])));
}

function clozeParts(it) {
  if (it.kind === 'gali_pattern') return { sentence: it.example, part: it.blank, mn: it.example_mn, field: 'blank' };
  return { sentence: it.quote, part: it.in_quote, mn: it.quote_mn || null, field: 'in_quote' };
}

/* ---------- multiple choice ----------
   main = the word or sentence asked about: right above the answers, and it never moves.
   above = empty until the answer (the user wants only the word and the choices), then the explanation is there. */
function mc(ctx, above, main, opts, answer, cls) {
  const { card } = ctx;
  card.append(ctx.above = h('div.q-above', above), ctx.main = h('div.q-main', main));
  const list = h('div.options');
  let locked = false;
  opts.forEach(text => {
    const b = h('button.opt' + (cls ? '.' + cls : ''), { type: 'button' }, text);
    b.addEventListener('click', () => {
      if (locked) return; locked = true;
      const ok = text === answer;
      b.classList.add(ok ? 'ok' : 'bad');
      list.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (x.textContent === answer) x.classList.add('ok'); });
      ctx.done(ok);
    });
    list.append(b);
  });
  card.append(list);
}

// a sentence with the studied phrase highlighted
function markPart(sentence, part) {
  const i = part ? sentence.toLowerCase().indexOf(part.toLowerCase()) : -1;
  if (i < 0) return h('span', sentence);
  return h('span', sentence.slice(0, i), h('b.talk-hl', sentence.slice(i, i + part.length)), sentence.slice(i + part.length));
}

function label(text) { return h('div.q-label', text); }

/* ---------- question types ---------- */
const Q = {
  meaning(ctx) {
    const it = ctx.item;
    // nothing but the word and the answers; tapping the word reads its sentence aloud
    const ex = it.quote || it.example, say = { role: 'button', onclick: () => Speech.say(ex, 1) };
    ctx.skip = { word: true };
    mc(ctx, null,
      h('div.prompt-en', ex ? h('span.word-tap', say, it.en) : it.en, speakBtn(cleanSpeak(it.en))),
      options(it, 'mn'), it.mn, 'mn');
    if (it.kind !== 'insight' && it.kind !== 'myth') Speech.auto(cleanSpeak(it.en || ''));   // hear the English first
  },

  reverse(ctx) {
    const it = ctx.item;
    mc(ctx, label('Англиар аль нь вэ?'), h('div.prompt-mn', it.mn), options(it, 'en'), it.en);
  },

  listen(ctx) {
    const it = ctx.item, text = cleanSpeak(it.en);
    let rate = 1;
    const play = (r) => { rate = r || rate; Speech.say(text, rate); };
    const prompt = h('div.listen-box',
      h('button.play-big', { type: 'button', 'aria-label': 'Тоглуулах', onclick: () => play() }, '🔊'),
      h('div.speed',
        h('button.chip', { type: 'button', onclick: () => play(0.7) }, '🐢 0.7x'),
        h('button.chip', { type: 'button', onclick: () => play(1) }, '1.0x')));
    ctx.onAnswer = () => ctx.main.remove();   // the explanation has its own sound buttons
    mc(ctx, label('Сонсоод аль нь болохыг сонго'), prompt, options(it, 'en'), it.en);
    play(1);   // inside the tap that opened the question, so iOS allows sound
  },

  cloze(ctx) {
    const it = ctx.item, c = clozeParts(it);
    if (!c.sentence || !c.part) return Q.meaning(ctx);
    const box = h('div.prompt-quote', clozeNode(c.sentence, c.part));
    if (it.kind === 'rword') ctx.card.classList.add('read-cloze');      // sentences of a paper are long
    ctx.skip = { quote: !!c.mn };             // the sentence and its translation stay: only the blank is filled in
    ctx.onAnswer = () => box.replaceChildren(markPart(c.sentence, c.part), ' ', speakBtn(c.sentence));
    mc(ctx, !c.mn && it.page ? h('div.info-src', 'Galí, p.' + it.page) : null,
      [box, c.mn ? h('div.prompt-tr', '🇲🇳 ' + c.mn) : null], options(it, c.field), c.part);   // translation under the English
  },

  write(ctx) {
    const it = ctx.item, c = clozeParts(it);
    if (!c.sentence || !c.part) return Q.meaning(ctx);
    const { card, foot } = ctx;
    card.append(label('✍️ Англиар бич'), h('div.prompt-mn', it.mn), h('div.prompt-quote', clozeNode(c.sentence, c.part)),
      c.mn ? h('div.prompt-tr', '🇲🇳 ' + c.mn) : '');
    const inp = h('input.text-in', { type: 'text', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Энд бич…', enterkeyhint: 'done' });
    card.append(inp);
    const check = () => {
      if (!inp.value.trim()) return inp.focus();
      inp.disabled = true;
      const res = compareText(c.part, inp.value);
      if (!res.exact) card.prepend(diffView(res));
      ctx.done(res.exact);
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    foot.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: check }, 'Шалгах'),
      h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => { inp.value = ''; inp.disabled = true; card.prepend(diffView(compareText(c.part, ''))); ctx.done(false); } }, 'Мэдэхгүй байна'));
    setTimeout(() => inp.focus(), 300);
  },

  /* ✍️ Бичих of an episode: the whole sentence from its Mongolian translation. Right = at least 80 % of the words with the
     studied phrase among them; otherwise the differences are shown and the user decides (another wording can be right too). */
  sentence(ctx) {
    const it = ctx.item, c = clozeParts(it), { card, foot } = ctx;
    if (!c.sentence || !c.mn) return Q.write(ctx);
    card.append(label('✍️ Өгүүлбэрийг англиар бүтнээр нь бич'), h('div.prompt-mn', c.mn));
    const ta = h('textarea.text-in', { rows: 3, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Энд бич…', enterkeyhint: 'done' });
    const start = tokenize(c.sentence).slice(0, 2).map(t => t.raw).join(' ');
    const hintBtn = h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => {
      hintBtn.replaceWith(h('div.hint-line', '💡 ' + start + ' … · ', h('b', it.en))); ta.focus();
    } }, '💡 Сануулга');
    card.append(ta, hintBtn);
    const finish = ok => ctx.done(ok, { noInfo: true });
    const check = () => {
      if (ta.disabled) return;
      if (!ta.value.trim()) return ta.focus();
      const res = compareText(c.sentence, ta.value);
      show(res);
      if (res.exact || (res.accuracy >= 0.8 && compareText(c.part, ta.value).accuracy === 1)) return finish(true);
      foot.replaceChildren(
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => finish(true) }, '✓ Утга нь зөв байсан — зөвд тооц'),
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => finish(false) }, '✗ Буруу гэж тооцох'));
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 60);
    };
    const show = res => { ta.disabled = true; hintBtn.remove(); card.prepend(diffView(res), h('div.fb-info', infoBlock(it, false))); };
    ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
    foot.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: check }, 'Шалгах'),
      h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => { ta.value = ''; show(compareText(c.sentence, '')); finish(false); } }, 'Мэдэхгүй байна'));
    setTimeout(() => ta.focus(), 300);
  },

  // W2: write the English sentence from its Mongolian translation
  w2(ctx) {
    const it = ctx.item, { card, foot } = ctx;
    card.append(label('✍️ Англиар бич (W2)'), h('div.prompt-mn', it.mn), h('div.info-src', it.src));
    const ta = h('textarea.text-in', { rows: 4, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'English…' });
    card.append(ta);
    const firstWord = it.en.split(/\s+/).slice(0, 2).join(' ');
    const hintBtn = h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => { hintBtn.replaceWith(hint('Эхлэл: ' + firstWord + ' …', true)); } }, '💡 Эхлэлийг харах');
    const check = () => {
      if (!ta.value.trim()) return ta.focus();
      ta.disabled = true;
      const res = compareText(it.en, ta.value);
      const dv = diffView(res);
      card.prepend(dv);
      card.classList.add('answered');
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 50);
      foot.innerHTML = '';
      if (res.accuracy >= 0.8) return ctx.done(true, { noInfo: true });
      foot.append(
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => ctx.done(true, { noInfo: true }) }, '✓ Утга нь зөв байсан — зөвд тооц'),
        h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => ctx.done(false, { noInfo: true }) }, '✗ Буруу гэж тооцох'));
    };
    foot.append(h('button.btn.btn-primary.btn-block', { type: 'button', onclick: check }, 'Шалгах'), hintBtn);
  },

  // Layered sentence: translate yourself → reveal layers → compare → self-rate
  layers(ctx) {
    const it = ctx.item, { card, foot } = ctx;
    const saved = State.data.layered[it.id] || (State.data.layered[it.id] = { myMn: '', myEn: '' });
    card.append(label('📘 Өгүүлбэр задлах · Galí p.' + it.page),
      h('div.prompt-quote.sentence-full', it.full, speakBtn(it.full)));
    const ta = h('textarea.text-in', { rows: 3, placeholder: 'Эхлээд өөрөө монгол руу орчуулж үз…' });
    ta.value = saved.myMn || '';
    ta.addEventListener('input', () => { saved.myMn = ta.value; State.save(); });
    card.append(ta);
    const steps = h('div.layers');
    card.append(steps);
    let shown = 0;
    const N = it.layers.length;
    const btn = h('button.btn.btn-primary.btn-block', { type: 'button' });
    const setLabel = () => { btn.textContent = shown === 0 ? 'Харах: гол цөм ▶' : 'Харах (' + (shown + 1) + '/' + N + ') ▶'; };
    btn.addEventListener('click', () => {
      const L = it.layers[shown];
      const words = shown === 0 ? tokenize(L.en).map(t => ({ raw: t.raw, isNew: false })) : addedWords(it.layers[shown - 1].en, L.en);
      const en = h('div.layer-en', words.map(w => h('span' + (w.isNew ? '.added' : (shown === 0 ? '.core' : '')), w.raw + ' ')));
      steps.append(h('div.layer.slide-in',
        h('div.layer-n', shown === 0 ? 'Гол цөм' : 'Шат ' + (shown + 1) + (shown === N - 1 ? ' · бүтэн' : '')),
        en, h('div.layer-mn', L.mn), L.added ? h('div.layer-added', '＋ ' + L.added) : null));
      shown++;
      if (shown < N) { setLabel(); btn.scrollIntoView({ behavior: 'smooth', block: 'end' }); return; }
      btn.remove();
      ta.disabled = true;
      card.append(h('div.compare',
        h('div.compare-col', h('div.q-label', 'Таны орчуулга'), h('div', saved.myMn.trim() || '(бичээгүй)')),
        h('div.compare-col', h('div.q-label', 'Орчуулга'), h('div', it.layers[N - 1].mn))));
      foot.append(
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { foot.innerHTML = ''; ctx.done(true, { noInfo: true }); } }, '👍 Ойлгосон'),
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => { foot.innerHTML = ''; ctx.done(false, { noInfo: true }); } }, '🔁 Сайн ойлгоогүй — дахин давтъя'));
      setTimeout(() => card.lastChild.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    });
    setLabel();
    foot.append(btn);
  }
};

/* ---------- lecture question types ---------- */
Object.assign(Q, {
  // Think first (optionally write), then open the logic chain step by step, then rate yourself
  explain(ctx) {
    const it = ctx.item, { card, foot } = ctx;
    card.append(label('🧠 Эхлээд өөрөө бодоод үз'), h('div.prompt-mn', it.q));
    if (it.ref) card.append(h('div.info-src', it.ref));
    const ta = h('textarea.text-in', { rows: 3, placeholder: 'Өөрийн үгээр товч хариулж үз (заавал биш)…' });
    card.append(ta);
    const steps = h('div.layers');
    card.append(steps);
    let shown = 0;
    const N = it.steps.length;
    const btn = h('button.btn.btn-primary.btn-block', { type: 'button' });
    const setLabel = () => { btn.textContent = shown === 0 ? 'Логикийг харах ▶' : 'Дараагийн алхам (' + (shown + 1) + '/' + N + ') ▶'; };
    btn.addEventListener('click', () => {
      steps.append(h('div.layer.slide-in', h('div.layer-n', 'Алхам ' + (shown + 1) + (shown === N - 1 ? ' · дүгнэлт' : '')), h('div.step-text', it.steps[shown])));
      shown++;
      if (shown < N) { setLabel(); btn.scrollIntoView({ behavior: 'smooth', block: 'end' }); return; }
      btn.remove();
      ta.disabled = true;
      const kb = keyBox(it);
      card.append(kb);
      foot.append(
        h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => { foot.innerHTML = ''; ctx.done(true, { noInfo: true }); } }, '👍 Мэдэж байсан / ойлгосон'),
        h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => { foot.innerHTML = ''; ctx.done(false, { noInfo: true }); } }, '🔁 Сайн мэдээгүй — дахин давтъя'));
      setTimeout(() => kb.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    });
    setLabel();
    foot.append(btn);
  },

  // Tap the steps of the logic chain in the right order
  order(ctx) {
    const it = ctx.item, { card } = ctx;
    if (!it.steps || it.steps.length < 3) return Q.explain(ctx);
    const N = it.steps.length;
    card.append(label('🧩 Логикийн гинжийг зөв дарааллаар дар'), h('div.prompt-mn', it.q));
    const picked = h('div.layers');
    const list = h('div.options');
    card.append(picked, list);
    let idx = N > 1 ? shuffle(it.steps.map((_, i) => i)) : [0];
    if (idx.every((v, i) => v === i)) idx.push(idx.shift());   // never already in order
    let next = 0, locked = false;
    idx.forEach(i => {
      const b = h('button.opt.opt-step', { type: 'button' }, it.steps[i]);
      b.addEventListener('click', () => {
        if (locked) return;
        if (i === next) {
          b.remove();
          picked.append(h('div.layer.slide-in', h('div.layer-n', 'Алхам ' + (next + 1)), h('div.step-text', it.steps[i])));
          next++;
          if (next === N) { locked = true; card.append(keyBox(it)); ctx.done(true, { noInfo: true }); }
        } else {
          locked = true;
          b.classList.add('bad');
          list.querySelectorAll('.opt').forEach(x => { x.disabled = true; });
          ctx.done(false);   // the right order is shown below
        }
      });
      list.append(b);
    });
  },

  truefalse(ctx) {
    const it = ctx.item, { card } = ctx;
    card.append(label('Үнэн үү, худал уу?'), h('div.prompt-mn', it.claim));
    const list = h('div.tf-row');
    let locked = false;
    [[true, '✅ Үнэн'], [false, '❌ Худал']].forEach(([v, text]) => {
      const b = h('button.opt', { type: 'button' }, text);
      b.addEventListener('click', () => {
        if (locked) return; locked = true;
        const ok = v === !!it.truth;
        b.classList.add(ok ? 'ok' : 'bad');
        list.querySelectorAll('.opt').forEach(x => { x.disabled = true; });
        ctx.done(ok);
      });
      list.append(b);
    });
    card.append(list);
  }
});

/* ---------- Friends listening level: listen to a real line and rebuild it ---------- */
// word tiles: no punctuation; lower case except I/I'm…, names used to address someone ("Ross,") and words inside the line
function lineTiles(line) {
  return line.replace(/[—–]/g, ' ').split(/\s+/).filter(Boolean).map((w, i, all) => {
    const bare = w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
    if (!bare) return null;
    const keepCap = /^I('|$)/.test(bare) || (i > 0 && /^[A-Z]/.test(bare)) || (i === 0 && /,$/.test(w) && all.length > 2);
    return keepCap ? bare : bare.toLowerCase();
  }).filter(Boolean);
}

Object.assign(Q, {
  dictate(ctx) {
    const it = ctx.item, { card, foot } = ctx;
    const typing = State.data.settings.dictType === 'type';
    let rate = 1;
    const play = (r) => { rate = r || rate; Speech.say(it.line, rate); };
    const listenBox = h('div.listen-box', label('🎧 Сонсоод юу гэснийг бүрдүүл'),
      h('button.play-big', { type: 'button', 'aria-label': 'Тоглуулах', onclick: () => play() }, '🔊'),
      h('div.speed',
        h('button.chip', { type: 'button', onclick: () => play(0.7) }, '🐢 0.7x'),
        h('button.chip', { type: 'button', onclick: () => play(1) }, '1.0x')),
      h('div.info-src', '— ' + it.speaker));
    card.append(listenBox);

    let getAnswer, lock, hasAnswer;
    const checkBtn = h('button.btn.btn-primary.btn-block', { type: 'button', disabled: true, onclick: () => check() }, 'Шалгах');
    if (!typing) {
      /* A word can also go in the middle: tap the gap between two words (the next words go in there), or drag a word
         to another place. Tapping a word takes it out. `caret` = where the next word goes. */
      const line = h('div.dict-line', { onclick: e => { if (e.target === line && !locked) { caret = picked.length; refresh(); } } });
      const bank = h('div.dict-bank');
      const picked = [];
      let locked = false, caret = 0;
      const refresh = () => {
        line.innerHTML = '';
        if (!picked.length) line.append(h('span.dict-ph', 'Үгсийг сонссон дарааллаар нь дар. Үгсийн завсрыг дарвал дунд нь үг орно.'));
        picked.forEach((p, k) => {
          const tile = h('button.tile-w.in', { type: 'button', onclick: () => {
            if (locked) return;
            p.btn.classList.remove('used'); picked.splice(k, 1); if (k < caret) caret--; refresh();
          } }, p.w);
          const slot = h('span.dict-slot', h('button.dict-gap' + (k === caret ? '.on' : ''), {
            type: 'button', 'aria-label': 'Энд үг оруулах', onclick: () => { if (!locked) { caret = k; refresh(); } }
          }), tile);
          dragTile(tile, line, slot, () => locked, at => { picked.splice(k, 1); picked.splice(at, 0, p); caret = picked.length; refresh(); });
          line.append(slot);
        });
        checkBtn.disabled = !picked.length;
      };
      refresh();
      shuffle(lineTiles(it.line).concat(it.traps || [])).forEach(w => {
        const b = h('button.tile-w', { type: 'button' }, w);
        b.addEventListener('click', () => {
          if (locked || b.classList.contains('used')) return;
          b.classList.add('used'); picked.splice(caret++, 0, { w, btn: b }); refresh();
          if (State.data.settings.sound) Sfx.play('tap');
        });
        bank.append(b);
      });
      card.append(line, bank);
      getAnswer = () => picked.map(p => p.w).join(' ');
      lock = () => { locked = true; caret = picked.length; refresh(); line.classList.add('locked'); bank.classList.add('locked'); };
    } else {
      const ta = h('textarea.text-in', { rows: 2, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Сонссоноо англиар бич…' });
      ta.addEventListener('input', () => { checkBtn.disabled = !ta.value.trim(); });
      card.append(ta);
      getAnswer = () => ta.value;
      lock = () => { ta.disabled = true; };
    }
    const switchBtn = h('button.btn.btn-ghost.btn-small', {
      type: 'button', onclick: () => { State.data.settings.dictType = typing ? 'tiles' : 'type'; State.save(); Session.redraw(); }
    }, typing ? '🧩 Үгээр бүрдүүлэх' : '⌨️ Бичиж оруулах');
    card.append(h('div.dict-switch', switchBtn));

    function check(giveUp) {
      lock(); switchBtn.remove();
      const res = compareText(it.line, giveUp ? '' : getAnswer());
      const ok = !giveUp && (res.exact || (typing && res.accuracy >= 0.85));
      // the explanation (with its own play buttons) replaces the player at the top; the user's tiles stay below
      listenBox.replaceWith(hearReveal(it));
      if (!res.exact) card.prepend(diffView(res));
      foot.innerHTML = '';
      ctx.done(ok, { noInfo: true });
    }
    foot.append(checkBtn, h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => check(true) }, 'Сонсогдсонгүй — хариуг харах'));
    play(1);   // inside the tap that opened the question (iOS)
  }
});

/* Drag a placed word tile to another place in its line. onDrop(index among the other words); a short tap stays a click. */
function dragTile(tile, line, slot, off, onDrop) {
  tile.addEventListener('pointerdown', e => {
    if (off() || e.button) return;
    const x0 = e.clientX, y0 = e.clientY;
    const others = Array.from(line.querySelectorAll('.dict-slot')).filter(s => s !== slot)
      .map(s => ({ r: s.lastChild.getBoundingClientRect(), gap: s.firstChild }));
    let moved = false, at = -1;
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
      if (!moved) { moved = true; tile.classList.add('drag'); }
      tile.style.transform = 'translate(' + (ev.clientX - x0) + 'px,' + (ev.clientY - y0) + 'px)';
      at = others.findIndex(o => ev.clientY < o.r.top - 4 || (ev.clientY <= o.r.bottom + 4 && ev.clientX < (o.r.left + o.r.right) / 2));
      if (at < 0) at = others.length;
      line.querySelectorAll('.dict-gap').forEach(g => g.classList.toggle('on', !!others[at] && others[at].gap === g));
    };
    const end = ev => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!moved) return;
      tile.addEventListener('click', c => c.stopImmediatePropagation(), { capture: true, once: true });   // the drag is not a tap
      if (ev.type === 'pointerup' && !off()) return onDrop(at);
      tile.classList.remove('drag'); tile.style.transform = '';
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);   // on window: a fast finger leaves the tile
  });
}

// after answering: how the line really sounds and why
function hearReveal(it) {
  return h('div.fb-info.hear-reveal',
    h('div.speed',
      h('button.chip', { type: 'button', onclick: () => Speech.say(it.line, 0.7) }, '🐢 0.7x'),
      h('button.chip', { type: 'button', onclick: () => Speech.say(it.line, 1) }, '🔊 1.0x')),
    h('div.info-en', it.line), h('div.info-mn', it.mn),
    sayTricks(it.line, it),
    ruleButton(it.rule),
    h('p.small.muted', '🗣 Одоо дуутай нь зэрэг чангаар дагаж хэлээрэй (2–3 удаа).'));
}

/* «Ингэж хэлнэ»: the whole line as it sounds + which words change and how they are read in Mongolian letters
   ("come and help" → come 'n help «камэн хэлп»). hand = {sounds, tip_mn} written by hand (Season 1 listening lines) comes first,
   every other line is in data/say.json. */
function sayTricks(line, hand) {
  const S = Content.say[line] || [], sounds = (hand && hand.sounds) || S[0], rows = S[1] || [];
  if (!sounds) return null;
  return h('div.say-how', h('div.q-label', '🗣 Ингэж хэлнэ'),
    sounds !== line ? h('div.sounds-like', sounds) : null,
    hand && hand.tip_mn ? h('div', '💡 ' + hand.tip_mn)
      : rows.map(([en, as, mn]) => h('div.say-row', h('b', en), ' → ', as !== en ? [h('i', as), ' '] : null, h('span.say-mn', '«' + mn + '»'))));
}

function soundRule(id) { return Content.sounds && Content.sounds.rules.find(r => r.id === id); }

function ruleButton(id) {
  const r = soundRule(id);
  if (!r) return null;
  return h('button.btn.btn-secondary.btn-block.rule-btn', { type: 'button', onclick: (e) => { e.stopPropagation(); showRule(id); } },
    '📖 Дүрэм ' + r.n + ': ' + r.name);
}

// one sound rule in a bottom sheet (stays inside the session)
function showRule(id) {
  const r = soundRule(id);
  if (!r) return;
  askSheet({ emoji: '👂', title: r.n + '. ' + r.title_mn, text: r.explain_mn, extra: ruleExamples(r),
    buttons: [{ label: 'Ойлголоо 👍', cls: 'primary', value: 'ok' }] });
}

function ruleExamples(r) {
  return h('div.rule-ex', r.examples.map(e => h('div.rule-ex-row',
    h('div', h('div.rule-ex-en', e.en), h('div.sounds-like.small', '👂 ' + e.sounds)),
    speakBtn(e.en))));
}

function hint(text, open) {
  const d = h('details.hint', open ? { open: true } : null, h('summary', '🇲🇳 Монгол орчуулга'), h('div', text));
  return d;
}

/* ---------- session starters ---------- */
// one round of the daily review; when today's part is done, a tap gives an extra round
function startReview() {
  const size = Math.min(SESSION_MAX, SRS.todayLeft() || SESSION_MAX);
  const due = shuffle(SRS.due()).slice(0, size);
  const blocks = due.map(id => [{ id, mode: SRS.nextMode(id) }]);
  const room = Math.min(size - blocks.length, SRS.newLeftToday());
  SRS.newPool().slice(0, Math.max(0, room)).forEach(id => {
    const kind = Content.get(id).kind, b = [];
    if (NO_INTRO_KINDS.indexOf(kind) < 0) b.push({ id, intro: true });
    b.push({ id, mode: MODES[kind][0] });
    blocks.push(b);
  });
  const queue = [].concat.apply([], shuffle(blocks));   // a different order every time
  if (!queue.length) { toast('Өнөөдөр давтах үг үлдсэнгүй 👏 ∞ горимоор үргэлжлүүлж болно', 3000); return; }
  State.save();
  Session.start({ title: 'Өнөөдрийн давталт', type: 'review', queue });
}

function startEndless() {
  const pool = SRS.learned().filter(id => ['layered', 'rq', 'rsent', 'rsum'].indexOf(Content.get(id).kind) < 0);
  if (pool.length < 4) { toast('Эхлээд хэдэн хичээл хийгээрэй (4+ item хэрэгтэй)'); return; }
  let last = null;
  Session.start({
    title: '∞ Төгсгөлгүй горим', type: 'endless', queue: [],
    gen() {
      let id;
      do { id = pick(pool); } while (id === last && pool.length > 1);
      last = id;
      return { id, mode: pick(MODES[Content.get(id).kind]) };
    }
  });
}
