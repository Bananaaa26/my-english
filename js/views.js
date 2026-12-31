/* views.js — screens: home, unit, list, settings */
'use strict';

function go(hash) {
  if (location.hash === hash || (hash === '#/' && !location.hash)) route();
  else location.hash = hash;
}

/* ---------- header (level, XP, streak) ---------- */
function updateHeaderStats() {
  const L = Game.levelInfo(State.data.xp);
  $('#hdr-level').textContent = 'Lv' + L.level + ' · ' + L.title;
  $('#hdr-xpbar').style.width = Math.round(L.pct * 100) + '%';
  $('#hdr-xp').textContent = L.cur + '/' + L.need + ' XP';
  $('#hdr-streak').textContent = '🔥 ' + Game.streak();
}

/* ---------- coffee cup (daily goal) ---------- */
function cupSVG(p, full) {
  const H = 62, off = Math.round(H * (1 - p));
  return '<svg class="cup' + (full ? ' full' : '') + '" viewBox="0 0 120 120" aria-hidden="true">' +
    '<defs><clipPath id="cupClip"><path d="M24 40h62v32c0 18-14 32-31 32S24 90 24 72z"/></clipPath></defs>' +
    '<g class="steam"><path d="M44 30c-6-8 6-12 0-22"/><path d="M58 30c-6-8 6-12 0-22"/><path d="M72 30c-6-8 6-12 0-22"/></g>' +
    '<ellipse cx="55" cy="108" rx="44" ry="7" class="saucer"/>' +
    // clip on the group so the clip area stays put while the coffee rises
    '<g clip-path="url(#cupClip)"><rect x="24" y="40" width="62" height="' + (H + 4) + '" class="coffee" style="transform:translateY(' + off + 'px)"/></g>' +
    '<path d="M86 50h7a13 13 0 0 1 0 26h-8" class="cup-line"/>' +
    '<path d="M24 40h62v32c0 18-14 32-31 32S24 90 24 72z" class="cup-line"/>' +
    '</svg>';
}

/* ---------- home ---------- */
function viewHome(view) {
  const d = State.day();
  const n = SRS.todayLeft(), done = SRS.reviewDone(), all = done + n;
  const goalXp = Game.goalXp(), p = Math.min(d.xp, goalXp) / goalXp;
  if (!d.goal && p >= 1) { d.goal = true; State.save(); }   // the goal was lowered in Settings below today's XP

  const pf = State.data.profile;
  view.append(
    h('button.hello', { type: 'button', onclick: () => go('#/profile'), 'aria-label': 'Профайл засах' },
      h('span.hello-ava', pf.avatar || '🙂'),
      h('span.hello-text', 'Сайн уу, ', h('b', pf.name), '!'),
      h('span.hello-edit', '✏️')),

    h('div.card.goal',      // the first card (user's request), without explanations: they are on #/rules
      h('div.goal-cup', { html: cupSVG(p, p >= 1) }),
      h('div.goal-text',
        h('div.goal-title', 'Өнөөдрийн зорилго: ' + goalXp + ' XP'),
        goalRow('⭐', d.xp + ' / ' + goalXp + ' XP', p >= 1),
        h('div.goal-streak', '🔥 Streak: ' + Game.streak() + ' өдөр дараалан'))),

    h('button.btn-hero', { type: 'button', onclick: startReview },
      h('span.hero-main', n ? '▶ Өнөөдрийн давталт' : 'Өнөөдрийн давталт дууслаа 👏'),
      h('span.hero-count', n ? done + '/' + all : '✓'),
      h('span.hero-sub', n ? REVIEW_SCOPE.label + ' · өнөөдөр ' + all + ' үг'
        : SRS.available() ? 'Хүсвэл дарж нэмж давтаарай' : 'Маргааш шинээр гарна')));
  const extras = h('div.home-extras',      // below Friends (the user's order)
    h('button.card.talk-home', { type: 'button', onclick: startEndless },
      h('span.tile-ico', '∞'),
      h('span', h('b', 'Төгсгөлгүй горим'), h('br'), h('span.muted.small', 'Сурсан бүхнээ хүссэн хэрээрээ давт')),
      h('span.chev', '›')),
    h('button.card.talk-home', { type: 'button', onclick: () => go('#/talks') },
      h('span.tile-ico', '🎧'),
      h('span', h('b', 'Замын яриа'), h('br'), h('span.muted.small', 'Үзсэн ангиудын хэллэгээр зохиосон яриа — замдаа сонс')),
      h('span.chev', '›')),
    h('button.card.talk-home', { type: 'button', onclick: () => go('#/speak') },
      h('span.tile-ico', '🎙️'),
      h('span', h('b', 'Дуудлага'), h('br'), h('span.muted.small', 'Эх дууг сонс → дагаж хэл → өөрийгөө сонс')),
      h('span.chev', '›')));

  // Friends & Galí: the last opened units + a picker for any episode / section
  [['friends', '📺 Friends', '🎬 Анги сонгох (1–10-р улирал)', '#/pick/friends'],
   ['gali', '📘 Galí (2015)', '📖 Бүлэг сонгох (1–9-р бүлэг)', '#/pick/gali']].filter(x => HIDDEN_TYPES.indexOf(x[0]) < 0).forEach(([type, name, pickLabel, pickHash]) => {
    view.append(h('h2.sec', name));
    view.append(h('button.btn.btn-secondary.btn-block.pick-btn', { type: 'button', onclick: () => go(pickHash) }, pickLabel));   // above the episodes (user's request)
    const recent = recentUnits(type, 2);
    if (recent.length) view.append(h('div.sec-note', 'Сүүлд нээсэн'));
    recent.forEach(u => view.append(unitCard(u)));
  });
  view.append(extras);
  const lectures = Content.units.filter(u => u.type === 'lecture');
  if (lectures.length) {
    view.append(h('h2.sec', '🎓 Лекц'));
    let course = null;
    lectures.forEach(u => {
      if (u.data.course && u.data.course !== course) { course = u.data.course; view.append(h('div.sec-note', course)); }
      view.append(unitCard(u));
    });
  }

  // the progress has not reached the server for a week
  const learnedN = SRS.learned().length, since = State.daysSinceBackup();
  if (learnedN >= 20 && since >= 7) {
    view.append(h('button.card.backup-nudge', { type: 'button', onclick: () => go('#/settings') },
      h('span.tile-ico', '📡'),
      h('span', h('b', 'Явц серверт хадгалагдаагүй байна'), h('br'),
        h('span.muted.small', (since === Infinity ? '' : 'Сүүлд ' + since + ' хоногийн өмнө. ') + 'Интернэтээ шалгаад энд дарна уу'))));
  }

  // 📖 last on the page (the user's order)
  if (Content.units.some(u => u.type === 'read')) {
    view.append(h('h2.sec', '📖 Унших'), h('button.card.talk-home', { type: 'button', onclick: () => go('#/read') },
      h('span.tile-ico', '📖'),
      h('span', h('b', 'Мэдээ · paper'), h('br'), h('span.muted.small', 'Унш → ойлго → өөрийн үгээр бич')),
      h('span.chev', '›')));
    recentUnits('read', 1).filter(u => State.data.opened[u.key] && READ_OFF.indexOf(u.data.id) < 0).forEach(u => view.append(unitCard(u)));
  }

  const learned = SRS.learned().length;
  view.append(h('button.btn.btn-ghost.btn-block.rules-link', { type: 'button', onclick: () => go('#/rules') }, 'ℹ️ Дүрэм: давталт, XP, streak, ранк'));
  view.append(h('p.foot-note', '🗂 Item сан: ' + learned + ' / ' + Content.order.length + ' сурсан'));
}

function goalRow(ico, text, done) {
  return h('div.goal-row' + (done ? '.done' : ''), h('span', ico), h('span', text), done ? h('span.check', '✓') : null);
}

function unitCard(u) {
  const levels = unitLevels(u).filter(L => !L.locked);
  const learned = u.itemIds.filter(id => State.data.items[id]).length;
  return h('button.card.unit-card', { type: 'button', onclick: () => go('#/u/' + u.key) },
    h('div.unit-label', u.label),
    h('div.unit-body',
      h('div.unit-title', u.title),
      h('div.unit-meta', levels.map(x => {
        const L = levelRec(u, x.lv), P = levelProgress(u, x.lv);
        return h('span.lv-dot' + (L.done ? '.done' : P.pct ? '.part' : ''), 'Lv' + x.no + (L.done ? ' ' + (x.needs === 'talk' || x.needs === 'reader' ? '✓' : L.best + '%') : P.pct ? ' ' + P.part : ''));
      }), h('span.unit-count', learned + '/' + u.itemIds.length))),
    h('div.chev', '›'));
}

function hasHear(u) { return u.type === 'friends' && !!(u.data.listening && u.data.listening.length); }

function recentUnits(type, n) {
  const op = State.data.opened;
  return Content.units.filter(u => u.type === type)
    .map((u, i) => ({ u, i, t: op[u.key] || 0 }))
    .sort((a, b) => (b.t - a.t) || (a.i - b.i))
    .slice(0, n).map(x => x.u);
}

// the 🎧 dialogue written from this episode's phrases (level key 5), if there is one
function talkOf(u) { const t = Talks.list.find(x => x.unit === u.key); return t && Talks.audioIdx[t.id] ? t : null; }

function friendsIds(u) { return u.itemIds.filter(id => Content.get(id).kind === 'friends'); }

/* The levels an episode really has, numbered 1, 2, 3 … without gaps (`no` = the number on the screen; `lv` = the fixed key
   progress is saved under, never renumber it). Four where a talk was written, three without one. */
function unitLevels(u) {
  return (LEVELS[u.type] || []).filter(L => !L.practice)
    .filter(L => L.needs === 'hear' ? hasHear(u) : L.needs === 'talk' ? !!talkOf(u) : true)
    .map((L, i) => Object.assign({}, L, { no: i + 1 }));
}
// 🎙️ Хэлэх and ✍️ Бичих: no number, under their own title (the user's request, 2026-12-30)
function unitPractice(u) { return (LEVELS[u.type] || []).filter(L => L.practice); }
function levelNo(u, lv) { const L = unitLevels(u).find(x => x.lv === lv); return L ? L.no : lv; }

// what opens by itself after a level: Lv1 and Lv2 (in any order) → Lv3 → Lv4 → …
function nextLevel(u, lv) {
  if (!u || (u.type !== 'friends' && u.type !== 'read')) return null;
  const L = unitLevels(u), i = L.findIndex(x => x.lv === lv);
  if (i < 0) return null;
  if (u.type === 'read') return L[i + 1] || null;
  if (i < 2) return L.slice(0, 2).find(x => !levelRec(u, x.lv).done) || L[2] || null;
  return L[i + 1] || null;
}

function openLevel(u, L) {
  if (L.locked) return toast('🔒 ' + L.locked + '-д нэмэгдэнэ');
  Speak.unlock();                                       // inside the tap: the 🎙️ lines may play by themselves later (iOS)
  if (L.needs === 'talk') return go('#/talk/' + talkOf(u).id);
  if (L.needs === 'reader') return go('#/reader/' + u.data.id);
  if (L.needs === 'speak') { Speak.back = '#/u/' + u.key; return go('#/speak/' + encodeURIComponent('u:' + u.key)); }
  startLesson(u.key, L.lv);
}

/* A lesson left half-way: State.data.runs[key], or the old 12-phrase half of a 27-phrase lesson made into the same shape. */
const LESSON_MODE = { 1: 'meaning', 3: 'cloze', 7: 'sentence' };
function levelRun(u, lv) {
  const key = u.key + ':' + lv, run = State.data.runs[key];
  if (run) return run;
  const ids = u.type === 'friends' && LESSON_MODE[lv] ? friendsIds(u) : [], n = ids.length;
  const L = State.data.lessons[key], P = State.data.lessons[key + ':p2'];
  const a = !!(L && L.done), b = !!(P && P.done);
  if (n <= SESSION_MAX || (a && L.n >= n) || a === b) return null;
  const left = a ? ids.slice(12) : ids.slice(0, 12), asked = n - left.length;
  return { i: asked, q: shuffle(left).map(id => [id, LESSON_MODE[lv]]), bad: [], asked, ok: Math.round((a ? L : P).best / 100 * asked), n, xp: 0, max: 0 };
}

/* The two numbers of a level: pct = how much is done, score = how much of it was right (null where nothing is checked:
   a talk is only listened to, a spoken line has a score once the app has listened to it). part = short text for the episode card. */
function levelProgress(u, lv) {
  const rec = levelRec(u, lv), part = p => Math.min(99, Math.max(1, Math.round(p * 100)));   // 100 = finished
  if (u.type === 'friends' && lv === 5) {
    const t = talkOf(u), r = (t && State.data.talks[t.id]) || {}, pct = r.pos > 1 ? part(r.pos / Talks.audioIdx[t.id].dur) : rec.done ? 100 : 0;
    return { pct, score: null, part: pct + '%' };
  }
  if (u.type === 'friends' && lv === 6) {
    const lines = speakUnitLines(u), rs = lines.map(l => State.data.speak[l.key]).filter(speakDone), sc = rs.filter(r => r.best != null);
    return { pct: rec.done ? 100 : rs.length ? part(rs.length / lines.length) : 0, part: rs.length + '/' + lines.length,
      score: sc.length ? Math.round(sc.reduce((s, r) => s + r.best, 0) / sc.length) : null };
  }
  if (u.type === 'read' && lv === 2) {
    const n = u.data.sents.length, pos = Math.min(n, (State.data.reads[u.data.id] || {}).pos || 0);
    return { pct: pos ? part(pos / n) : rec.done ? 100 : 0, score: null, part: pos + '/' + n };
  }
  if (allWords(u, lv)) {
    const n = u.itemIds.length, k = u.itemIds.filter(id => State.data.items[id]).length, L = State.data.lessons[u.key + ':1'];
    return { pct: k === n ? 100 : k ? part(k / n) : 0, score: L ? L.best : null, part: k + '/' + n };
  }
  const run = levelRun(u, lv);
  if (run && run.asked) return { pct: part(run.asked / run.n), score: Math.round(run.ok / run.asked * 100), part: run.asked + '/' + run.n };
  return rec.done ? { pct: 100, score: rec.best } : { pct: 0, score: null };
}
// level 1 of a part of the paper: counted by words, because a word learned in another part is already known here
function allWords(u, lv) { return u.type === 'read' && lv === 1 && !!u.gloss; }

function progressRow(P) {
  return P.pct ? h('div.lv-prog' + (P.pct === 100 ? '.full' : ''),
    h('div.progress', h('div.progress-bar', { style: 'width:' + P.pct + '%' })),
    h('div.lv-nums', h('span', h('b', P.pct + '%'), ' хийсэн'), P.score == null ? null : h('span.lv-score', h('b', P.score + '%'), ' зөв'))) : null;
}

/* Result of one level: {done, best} or {done: false}.
   S05E19–S06 once had their 27 phrases in two parts (keys "<unit>:<lv>" and "<unit>:<lv>:p2"): a first part done
   alone does not finish the merged lesson, both parts together do. */
function levelRec(u, lv) {
  const rec = State.data.lessons, L = rec[u.key + ':' + lv];
  if (u.type === 'friends' && lv === 5) {
    const t = talkOf(u), r = t && State.data.talks[t.id];
    return { done: !!(r && r.n), best: 100 };
  }
  if (u.type === 'friends' && lv === 6) {
    const lines = speakUnitLines(u);
    return { done: lines.length > 0 && lines.every(l => speakDone(State.data.speak[l.key])), best: 100 };
  }
  if (allWords(u, lv)) return u.itemIds.every(id => State.data.items[id]) ? { done: true, best: L ? L.best : 100 } : { done: false };
  const n = u.type === 'friends' && lv <= 3 ? friendsIds(u).length : 0;
  if (n > SESSION_MAX && !(L && L.n >= n)) {
    const P = rec[u.key + ':' + lv + ':p2'], a = !!(L && L.done), b = !!(P && P.done);
    if (a && b) return { done: true, best: Math.round((L.best + P.best) / 2) };
    return { done: false };
  }
  return L && L.done ? { done: true, best: L.best } : { done: false };
}

function unitDone(key, levels) {
  const u = Content.unit(key);
  return !!u && levels.every(lv => levelRec(u, lv).done);
}
const FRIENDS_DONE = [1, 3];   // level keys (shown as Lv1, Lv2) that make an episode "done" in the picker

/* ---------- pickers: any Friends episode, any Galí section ---------- */
const FRIENDS_SEASONS = [24, 24, 25, 24, 24, 25, 24, 24, 24, 18];   // 236 episodes
const pad2 = n => (n < 10 ? '0' : '') + n;

function pickHead(view, kicker, title, back) {
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go(back || '#/') }, '‹'),
    h('div', h('div.page-kicker', kicker), h('h1.page-title', title))));
}

function viewPickFriends(view, season) {
  season = Math.min(10, Math.max(1, season || State.data.pickSeason || 1));
  State.data.pickSeason = season; State.save();
  pickHead(view, '📺 Friends', 'Анги сонгох');
  const chips = h('div.chips');
  FRIENDS_SEASONS.forEach((_, i) => {
    const s = i + 1;
    const has = Content.units.some(u => u.type === 'friends' && u.data.season === s);
    chips.append(h('button.chip' + (s === season ? '.on' : '') + (has ? '.has' : ''), {
      type: 'button', onclick: () => go('#/pick/friends/' + s)
    }, 'S' + s));
  });
  view.append(chips);
  view.append(h('p.muted.small', 'Нил ягаан = бэлэн · ногоон = Lv1, Lv2 дууссан · саарал = хараахан нэмэгдээгүй'));
  const grid = h('div.ep-grid');
  for (let e = 1; e <= FRIENDS_SEASONS[season - 1]; e++) {
    const code = 's' + pad2(season) + 'e' + pad2(e);
    // two-part episodes share one unit (e.g. S05E23–24)
    const u = Content.unit('friends/' + code) || Content.units.find(x => x.covers && x.covers.indexOf(code) >= 0);
    const key = u ? u.key : 'friends/' + code;
    const label = 'S' + pad2(season) + 'E' + pad2(e);
    const cls = !u ? '.none' : unitDone(key, FRIENDS_DONE) ? '.done' : '.avail';
    grid.append(h('button.ep' + cls, {
      type: 'button', 'aria-label': label,
      onclick: () => u ? go('#/u/' + u.key) : notReady(label, 'Friends ' + label + ' нэм')
    }, h('span.ep-n', 'E' + e), u ? h('span.ep-t', unitDone(key, FRIENDS_DONE) ? '✓' : '▶') : null));
  }
  view.append(grid);
  const ready = Content.units.filter(u => u.type === 'friends' && u.data.season === season);
  ready.forEach(u => view.append(unitCard(u)));
}

function viewPickGali(view) {
  pickHead(view, '📘 Galí (2015)', 'Бүлэг сонгох');
  view.append(h('p.muted.small', 'Нил ягаан = бэлэн · ногоон = 3 түвшин дууссан · саарал = хараахан нэмэгдээгүй'));
  const toc = Content.galiToc;
  if (!toc) return view.append(h('div.card', 'Агуулгын жагсаалт ачаалсангүй.'));
  toc.chapters.forEach(c => {
    const card = h('div.card.ch-card', h('div.ch-title', 'Ch' + c.ch + ' · ' + c.title), h('div.page-sub', c.mn));
    c.sections.forEach(sec => {
      const key = 'gali/ch' + pad2(c.ch) + '_s' + sec.s, u = Content.unit(key);
      const label = c.ch + '.' + sec.s;
      const cls = !u ? '.none' : unitDone(key, [1, 2, 3]) ? '.done' : '.avail';
      card.append(h('button.sec-btn' + cls, {
        type: 'button', onclick: () => u ? go('#/u/' + key) : notReady('Galí ' + label, 'Galí Ch' + label + ' нэм')
      }, h('span.sec-n', label), h('span.sec-t', h('span', sec.title), h('span.sec-mn', sec.mn + ' · p.' + sec.page)),
        h('span.sec-s', !u ? '' : unitDone(key, [1, 2, 3]) ? '✓' : '▶')));
    });
    view.append(card);
  });
}

// Content is written by Claude Code from the transcript/book, so a missing unit becomes a request.
function notReady(label, cmd) {
  const sheet = h('div.sheet', { onclick: e => { if (e.target === sheet) close(); } },
    h('div.sheet-card',
      h('div.sheet-emoji', '🛠'),
      h('h2', label + ' хараахан нэмэгдээгүй'),
      h('p', 'Компьютер дээрх Claude Code-д доорх командыг бичвэл хэдэн минутын дотор нэмэгдэнэ (хэллэг, дасгал, дуу бүгд):'),
      h('div.cmd', cmd),
      h('button.btn.btn-primary.btn-block', {
        type: 'button', onclick: () => copyText(cmd).then(ok => { toast(ok ? '📋 Хуулагдлаа: ' + cmd : cmd); close(); })
      }, '📋 Командыг хуулах'),
      h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => close() }, 'Хаах')));
  function close() { sheet.classList.remove('show'); setTimeout(() => sheet.remove(), 250); }
  document.body.appendChild(sheet);
  requestAnimationFrame(() => sheet.classList.add('show'));
}

/* ---------- unit page ---------- */
const LEVELS = {
  friends: [   // lv = key of the saved progress (2 was removed), not the number shown: see unitLevels()
    { lv: 1, name: 'Мэдэх', desc: 'Хэллэг → монгол утга (4 сонголт)', ico: '💡' },
    { lv: 3, name: 'Контекст', desc: 'Ангид гарсан өгүүлбэрт хоосон зай нөхөх', ico: '🎬' },
    { lv: 4, name: 'Сонсож ойлгох', desc: 'Ангийн жинхэнэ мөрийг сонсоод үгсээр бүрдүүлэх → яг яаж сонсогддогийг мэдэх', ico: '🎧', needs: 'hear' },
    { lv: 5, name: 'Замын яриа', desc: 'Энэ ангийн хэллэгээр зохиосон яриа: сонсох → асуулт → давтах', ico: '🚶', needs: 'talk' },
    { lv: 6, name: 'Хэлэх', desc: 'Эх дууг сонсоод дагаж хэлэх, өөрийгөө бичиж сонсох', ico: '🎙️', needs: 'speak', practice: true, cls: 'say' },
    { lv: 7, name: 'Бичих', desc: 'Монгол орчуулгыг нь хараад өгүүлбэрийг англиар бүтнээр нь бичих', ico: '✍️', practice: true, cls: 'write' }
  ],
  read: [
    { lv: 1, name: 'Үг', desc: 'Текстийн түлхүүр 8 үг', ico: '🔤' },
    { lv: 2, name: 'Унших', desc: 'Өгүүлбэр бүрийг задалж ойлгоод, бүтнээр нь унших', ico: '👓', needs: 'reader' },
    { lv: 3, name: 'Ойлгох', desc: 'Асуулт: гол санаа, холбоос үг, логик', ico: '🧠' },
    { lv: 4, name: 'Бичих', desc: 'Өгүүлбэр угсрах → үг бичих → өөрийн үгээр 2–3 өгүүлбэр', ico: '✍️' }
  ],
  gali: [
    { lv: 1, name: 'Нэр томьёо', desc: 'Нэр томьёоны утгыг сонгох', ico: '🔤' },
    { lv: 2, name: 'Академик загвар', desc: 'Хоосон зайд зөв хэллэгийг сонгох', ico: '🧩' },
    { lv: 3, name: 'Өгүүлбэр задлах', desc: 'Орчуулах → шат шатаар нээх → англиар бичих', ico: '🔍' },
    { lv: 4, name: 'Хураангуй', desc: '3 түлхүүр үгээр 2–3 өгүүлбэр бичих', ico: '📝', locked: 'Үе шат 3' }
  ],
  lecture: [
    { lv: 1, name: 'Нэр томьёо', desc: 'Англи нэр томьёо → монгол утга', ico: '🔤' },
    { lv: 2, name: 'Логик тайлбар', desc: 'Асуулт → өөрөө бодох → логикийг алхам алхмаар нээх', ico: '🧠' },
    { lv: 3, name: 'Шалгах', desc: 'Логикийн дараалал + Үнэн/Худал (түгээмэл алдаа)', ico: '🧩' }
  ]
};

function viewUnit(view, key) {
  const u = Content.unit(key);
  if (!u) return go('#/');
  const d = u.data;
  State.data.opened[key] = Date.now(); State.save();
  const back = u.type === 'friends' ? '#/pick/friends/' + d.season : u.type === 'gali' ? '#/pick/gali' : u.type === 'read' ? '#/read' : '#/';
  const kicker = u.type === 'friends' ? 'Friends · ' + u.label
    : u.type === 'gali' ? 'Galí · ' + u.label + ' · p.' + d.pages
    : u.type === 'read' ? READ_SHELVES.find(S => S.id === d.shelf).name + ' · ' + READ_LEVEL[d.level] + ' · ' + readWords(u) + ' үг'
    : '🎓 ' + (d.course ? d.course + ' · ' : '') + u.label;
  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go(back) }, '‹'),
      h('div', h('div.page-kicker', kicker),
        h('h1.page-title', d.title), d.title_mn ? h('div.page-sub', d.title_mn) : null,
        d.source ? h('div.page-sub.small', '📄 ' + d.source) : null)),
    h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => go('#/list/' + key) }, '📖 Жагсаалтыг харах'));
  if (u.type === 'read') view.append(h('div.card.read-intro', d.intro_mn));

  const levelCard = L => {
    const rec = levelRec(u, L.lv);
    return h('button.card.level-card' + (L.cls ? '.p-' + L.cls : '') + (L.locked ? '.locked' : '') + (rec.done ? '.done' : ''), { type: 'button', onclick: () => openLevel(u, L) },
      h('div.level-ico', L.ico),
      h('div.level-body', h('div.level-name', (L.no ? 'Lv' + L.no + ' · ' : '') + L.name), h('div.level-desc', allWords(u, L.lv) ? 'Lv2 дээр тайлбарласан бүх үг: ' + u.itemIds.length : L.desc),
        L.locked ? null : progressRow(levelProgress(u, L.lv))),
      h('div.level-state', L.locked ? '🔒' : rec.done ? '✓' : '▶'));
  };
  unitLevels(u).forEach(L => view.append(levelCard(L)));
  if (u.type === 'friends' && !talkOf(u)) view.append(h('p.muted.small', '🚶 Энэ ангийн «Замын яриа»-г хараахан зохиогоогүй байна.'));
  if (hasHear(u)) view.append(h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go('#/sounds') }, '👂 Ярианы 10 дууны дүрэм'));
  const practice = unitPractice(u);
  if (practice.length) view.append(h('h2.sec', '💪 Өөрөө хэлж, бичиж үзэх'), ...practice.map(levelCard));
  if (u.type === 'read') {
    const np = FullText.after(u), easy = FullText.easyOf(u), full = FullText.partsOf(d.id);
    if (np) view.append(h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => go('#/u/' + np.key) }, 'Дараагийн хэсэг: ' + np.title + ' ›'));
    if (easy.length) view.append(h('h2.sec', '🌱 Хялбар хувилбар'), h('div.sec-note', 'Хэцүү байвал эхлээд үүнийг унш'), ...easy.map(unitCard));
    if (full.length) view.append(h('h2.sec', '📄 Эх бичвэр'), ...full.map(unitCard));      // the same pages, word for word
    if (d.speak) view.append(h('button.card.level-card', { type: 'button', onclick: () => { Speak.unlock(); Speak.back = '#/u/' + key; go('#/speak/' + encodeURIComponent('u:' + key)); } },
      h('div.level-ico', '🎙️'),
      h('div.level-body', h('div.level-name', 'Илтгэлээ чангаар хэлэх'), h('div.level-desc', 'Өгүүлбэр бүрийг сонсоод дагаж хэлэх')),
      h('div.level-state', '▶')));
    if (d.url || d.link) view.append(h('a.btn.btn-ghost.btn-block', { href: d.url || d.link, target: '_blank', rel: 'noopener' }, '🌐 Эх бичвэрийг нээх'));
    if (d.book) view.append(h('div.card.read-intro', (d.src ? '📄 ' : '📘 ') + d.book));
  } else if (u.type !== 'friends') {
    view.append(h('button.card.level-card', { type: 'button', onclick: () => { Speak.unlock(); Speak.back = '#/u/' + key; go('#/speak/' + encodeURIComponent('u:' + key)); } },
      h('div.level-ico', '🎙️'),
      h('div.level-body', h('div.level-name', 'Дуудлага'), h('div.level-desc', 'Энэ хэсгийн өгүүлбэрүүдийг сонсоод дагаж хэлэх')),
      h('div.level-state', '▶')));
  }

  if (u.type === 'friends') {
    const favId = State.data.fav[key], fav = favId && Content.get(favId);
    view.append(h('div.card.fav',
      h('div.q-label', '⭐ Хамгийн таалагдсан хэллэг'),
      fav ? h('div.fav-phrase', fav.phrase) : h('div.muted', 'Одоогоор сонгоогүй'),
      h('button.btn.btn-ghost', { type: 'button', onclick: () => favPicker(view, key) }, fav ? 'Солих' : 'Сонгох')));
  }
}

function favPicker(view, key) {
  const u = Content.unit(key);
  const box = h('div.card.fav-picker.slide-in', h('div.q-label', '⭐ Аль хэллэг хамгийн их таалагдсан бэ?'));
  friendsIds(u).forEach(id => {
    const it = Content.get(id);
    box.append(h('button.opt' + (State.data.fav[key] === id ? '.ok' : ''), {
      type: 'button', onclick: () => { State.data.fav[key] = id; State.save(); toast('⭐ ' + it.phrase); go('#/u/' + key); }
    }, it.phrase));
  });
  view.append(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// goes on where the lesson was left; fresh = from the first question
function startLesson(key, lv, fresh) {
  const u = Content.unit(key);
  const ids = u.itemIds;
  const ofKind = k => ids.filter(id => Content.get(id).kind === k);
  let queue, title, noRetry = false;
  if (u.type === 'friends') {
    const mode = LESSON_MODE[lv];
    queue = lv === 4 ? shuffle(ofKind('hear')).map(id => ({ id, mode: 'dictate' }))
      : shuffle(friendsIds(u)).map(id => ({ id, mode }));
    title = u.label + (lv === 7 ? ' ✍️ Бичих' : ' Lv' + levelNo(u, lv));
  } else if (u.type === 'gali') {
    if (lv === 1) queue = shuffle(ofKind('gali_term')).map(id => ({ id, mode: 'meaning' }));
    if (lv === 2) queue = shuffle(ofKind('gali_pattern')).map(id => ({ id, mode: 'cloze' }));
    if (lv === 3) {
      queue = [];
      shuffle(ofKind('layered')).forEach(id => { queue.push({ id, mode: 'layers' }); queue.push({ id: 'w2:' + id, mode: 'w2' }); });
      noRetry = true;
    }
    title = 'Galí ' + u.label + ' Lv' + lv;
  } else if (u.type === 'lecture') {
    if (lv === 1) queue = shuffle(ofKind('lecture')).map(id => ({ id, mode: 'meaning' }));
    if (lv === 2) { queue = shuffle(ofKind('insight')).map(id => ({ id, mode: 'explain' })); noRetry = true; }
    if (lv === 3) {
      queue = shuffle(ofKind('insight').filter(id => Content.get(id).steps.length >= 3).map(id => ({ id, mode: 'order' }))
        .concat(ofKind('myth').map(id => ({ id, mode: 'truefalse' }))));
    }
    title = u.label + ' Lv' + lv;
  }
  if (u.type === 'read') {
    if (lv === 1) {
      const left = allWords(u, 1) && !fresh ? ids.filter(id => !State.data.items[id]) : [];      // only the words not met yet; all of them when none is left
      queue = shuffle(left.length ? left : ids).map(id => ({ id, mode: 'meaning' }));
    }
    if (lv === 3) queue = u.askIds.map(id => ({ id, mode: 'choice' })).concat(u.chainId ? { id: u.chainId, mode: 'order' } : []);
    if (lv === 4) queue = u.buildIds.map(id => ({ id, mode: 'chunks' }))
      .concat(u.data.type_words.map(i => ({ id: ids[i], mode: 'write' })), { id: u.sumId, mode: 'summary' });
    title = u.label + ' Lv' + lv;
  }
  if (!queue || !queue.length) return toast('Энэ түвшинд контент алга');
  let run = fresh || allWords(u, lv) ? null : levelRun(u, lv);
  if (run && run.n !== new Set(queue.map(x => x.id)).size) run = null;      // the content of the lesson has changed
  if (run && lv === 7) {      // ✍️ runs saved before v1.15.0 say 'write' (only the phrase was typed)
    run.q.forEach(x => { x[1] = LESSON_MODE[7]; });
    run.bad = run.bad.map(k => k.replace(/write$/, LESSON_MODE[7]));
  }
  if (run) queue = run.q.filter(x => Content.get(x[0])).map(([id, mode]) => ({ id, mode }));
  if (!run) delete State.data.runs[key + ':' + lv];
  Session.start({ title, type: 'lesson', queue, run, fresh: () => startLesson(key, lv, true), lessonKey: key + ':' + lv, noRetry, next: () => nextLevel(u, lv), unit: u, lv, back: '#/u/' + key, again: () => startLesson(key, lv) });
}

/* ---------- list ---------- */
function viewList(view, key) {
  const u = Content.unit(key);
  if (!u) return go('#/');
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/u/' + key) }, '‹'),
    h('div', h('div.page-kicker', '📖 Жагсаалт'), h('h1.page-title', u.data.title))));
  const sections = u.type === 'gali'
    ? [['gali_term', 'Нэр томьёо'], ['gali_pattern', 'Академик загвар'], ['layered', 'Задлах өгүүлбэр']]
    : u.type === 'lecture'
      ? [['lecture', 'Нэр томьёо'], ['insight', 'Логик тайлбар'], ['myth', 'Үнэн / Худал']]
      : u.type === 'read' ? [['rword', null]]
      : [['friends', null], ['hear', '🎧 Сонсголын мөрүүд']];
  sections.forEach(([kind, name]) => {
    if (name) view.append(h('h2.sec', name));
    u.itemIds.filter(id => Content.get(id).kind === kind).forEach(id => {
      const it = Content.get(id), r = State.data.items[id];
      const card = h('div.card.list-item', infoBlock(it, true));
      if (r) card.append(h('div.srs-tag', 'Шат ' + (r.s + 1) + '/6 · дараагийн давталт ' + r.due));
      view.append(card);
    });
  });
}

/* ---------- the 10 sound rules of spoken English (#/sounds) ---------- */
function viewSounds(view) {
  const S = Content.sounds;
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => history.length > 1 ? history.back() : go('#/') }, '‹'),
    h('div', h('div.page-kicker', '🎧 Сонсож ойлгох'), h('h1.page-title', '👂 Ярианы 10 дууны дүрэм'))));
  if (!S) return view.append(h('div.card', 'Дүрмүүдийг ачаалж чадсангүй.'));
  view.append(h('p.muted', S.intro_mn));
  S.rules.forEach(r => view.append(h('div.card.rule-card',
    h('div.rule-head', h('span.rule-n', String(r.n)), h('div', h('div.rule-name', r.name), h('div.page-sub', r.title_mn))),
    h('p', r.explain_mn), ruleExamples(r))));
}

/* ---------- profile (name + picture; progress itself always stays on this phone) ---------- */
const AVATARS = ['☕', '🦖', '🦆', '🐣', '🦞', '🍕', '🎸', '🛋️', '🐱', '🦉', '🌸', '🐻', '🚀', '📘', '🎓', '⭐'];

function viewProfile(view, first) {
  const pf = State.data.profile;
  let ava = pf.avatar || AVATARS[0];
  const nameIn = h('input.text-in', { type: 'text', maxlength: 20, placeholder: 'e.g. Sarah', autocomplete: 'given-name',
    autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', lang: 'en', value: pf.name || '' });
  const nameErr = h('div.name-err', { 'aria-live': 'polite' });
  // the name is English letters only (it is shown on the shared leaderboard)
  const LATIN = /^[A-Za-z][A-Za-z .'-]*$/;
  const checkName = () => {
    const v = nameIn.value.trim();
    const bad = v && !LATIN.test(v);
    nameErr.textContent = bad ? 'Please use English letters only (A–Z)' : '';
    nameIn.classList.toggle('is-bad', !!bad);
    return !bad;
  };
  nameIn.addEventListener('input', checkName);
  const grid = h('div.ava-grid', AVATARS.map(a => h('button.ava' + (a === ava ? '.on' : ''), {
    type: 'button', 'aria-label': a, onclick: (e) => {
      ava = a;
      grid.querySelectorAll('.ava').forEach(b => b.classList.toggle('on', b === e.currentTarget));
    }
  }, a)));
  async function save() {
    const name = nameIn.value.trim().replace(/\s+/g, ' ');
    if (!name) { nameIn.focus(); toast('Please type your name'); return; }
    if (!checkName()) { nameIn.focus(); return; }
    // one person per name (without internet it is let through; Rank.push checks again later)
    if (Rank.norm(name) !== Rank.norm(pf.name)) {
      saveBtn.disabled = true;
      const taken = await Rank.taken(name).catch(() => false);
      saveBtn.disabled = false;
      if (!nameIn.isConnected) return;
      if (taken) {
        nameErr.textContent = '"' + name + '" is already taken. Please choose another name.' + (first ? ' If it is you, use your recovery code below.' : '');
        nameIn.classList.add('is-bad'); nameIn.focus();
        return;
      }
    }
    pf.name = name; pf.avatar = ava; State.save(); Rank.schedule(0);
    if (first) toast('👋 Welcome, ' + name + '!', 2600);
    go(first ? '#/' : '#/settings');
  }
  const saveBtn = h('button.btn.btn-primary.btn-block', { type: 'button', onclick: save }, first ? "Let's go ▶" : '✅ Save');
  nameIn.addEventListener('keydown', e => { if (e.key === 'Enter' && !saveBtn.disabled) save(); });

  view.append(
    first ? h('div.welcome', h('div.welcome-emoji', '☕'), h('h1.page-title', 'Welcome to Friends & Fun!'),
      h('p.muted', 'Type your name in English and pick an avatar.'))
      : h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Back', onclick: () => go('#/settings') }, '‹'), h('h1.page-title', '🙂 Profile')),
    h('div.card',
      h('label.small.muted', 'Your name (English letters)'), nameIn, nameErr,
      h('div.small.muted', 'Avatar'), grid,
      saveBtn),
    first ? h('button.btn.btn-ghost.btn-block', {
      type: 'button', onclick: () => restoreFromCode(true).then(ok => { if (ok) go('#/'); })
    }, '🔑 I already have a recovery code') : null);
  checkName();
  if (first) setTimeout(() => nameIn.focus(), 300);
}

/* ---------- rules: how XP, levels, goal, streak and the ranking work (#/rules) ---------- */
function viewRules(view) {
  const L = Game.levelInfo(State.data.xp), s = State.data.settings;
  const row = (a, b) => h('tr', h('td', a), h('td', b));
  const lv = LEVEL_XP.map((x, i) => h('tr' + (L.level === i + 1 ? '.on' : ''),
    h('td', 'Lv' + (i + 1)), h('td', TITLES[i]), h('td', x.toLocaleString('en-US').replace(/,/g, ' ') + ' XP')));
  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => history.length > 1 ? history.back() : go('#/') }, '‹'),
      h('h1.page-title', 'ℹ️ Дүрэм')),

    h('h2.sec', '🔁 Өнөөдрийн давталт'),
    h('div.card.rules',
      h('p', 'Өдөрт ', h('b', s.reviewMax + ' үг'), ', ' + SESSION_MAX + '-аар хуваагаад. Одоогоор зөвхөн ', h('b', REVIEW_SCOPE.label), ' ангиудаас холиод, санамсаргүй дарааллаар.'),
      h('p', 'Эхлээд давтах өдөр нь болсон үгс, зай үлдвэл шинэ үг (өдөрт ихдээ ' + s.newPerDay + ').'),
      h('p', 'Зөв хариулсан үг улам хол зайтай эргэж ирнэ: ' + INTERVALS.join(' → ') + ' хоног. Буруу бол маргааш дахин.'),
      h('p.muted.small', 'Амжаагүй үг алга болохгүй, дараагийн өдрүүдэд ээлжлэн гарна. Өдрийн тоог Тохиргоонд өөрчилнө.')),

    h('h2.sec', '⭐ XP яаж авах вэ'),
    h('div.card.rules',
      h('table', row('Зөв хариулт', '+10 XP'), row('5 удаа дараалан зөв (🔥×2)', 'дараагийн зөв бүр +20 XP'), row('Буруу хариулт', '0 XP'), row('🎧 Замын яриаг дуустал сонсох', '+5 XP (яриа бүрт өдөрт 1 удаа)'), row('📖 Текстийг бүтнээр нь унших', '+10 XP (текст бүрт өдөрт 1 удаа)'), row('🎙️ Дуудлагын мөр үнэлэх', '+2 XP (мөр бүрт өдөрт 1 удаа)')),
      h('p.muted.small', 'Буруу хариулсан асуулт тухайн давталтын төгсгөлд дахин гарна. Буруу хариулт combo-г 0 болгоно.')),

    h('h2.sec', '🏅 Level (цол)'),
    h('div.card.rules',
      h('p', 'Нийт XP өсөхөд цол ахина. Одоо: ', h('b', 'Lv' + L.level + ' · ' + L.title), ' — дараагийн цол хүртэл ', h('b', (L.need - L.cur) + ' XP'), '.'),
      h('table.lv', h('tr', h('th', 'Level'), h('th', 'Цол'), h('th', 'Нийт XP')), lv),
      h('p.muted.small', 'Friend-ээс хойш 2 000 XP тутамд Friend ★1, ★2 … болно. Дээд талын «123/150 XP» = одоогийн level дотор цуглуулсан / хэрэгтэй XP.')),

    h('h2.sec', '☕ Өдрийн зорилго ба 🔥 streak'),
    h('div.card.rules',
      h('p', 'Зорилго = нэг өдөрт ', h('b', Game.goalXp() + ' XP'), ' цуглуулах. Хэмжээг нь Тохиргоонд өөрчилнө. Хичээл, давталт, 🎧, 🎙️, ✍️ — бүгдийн XP тоологдоно.'),
      h('p', 'Биелмэгц аяга дүүрч, ', h('b', '🔥 streak +1 өдөр'), ' болно. Өдөрт нэг л удаа нэмэгдэнэ.'),
      h('p', 'Streak = зорилгоо ', h('b', 'дараалан'), ' биелүүлсэн өдрийн тоо. Жишээ: Даваа, Мягмар, Лхагвад ' + Game.goalXp() + ' XP → 🔥 3.'),
      h('p', 'Нэг өдөр ' + Game.goalXp() + ' XP хүрээгүй бол streak 0 болж, дахин эхэлнэ. Өдөр шөнийн 00:00-д солигдоно.'),
      h('p.muted.small', 'Өнөөдрийн давталтыг заавал бүгдийг хийх албагүй: streak зөвхөн XP-ээс хамаарна.')),

    h('h2.sec', '🏆 Ранк'),
    h('div.card.rules',
      h('p', h('b', 'Энэ 7 хоног'), ' — Даваа гаригаас хойш авсан XP. Даваа бүр хүн бүр 0-ээс эхэлнэ, тиймээс шинэ хүн ч тэргүүлж болно.'),
      h('p', h('b', 'Нийт XP'), ' — анх эхэлснээс хойших бүх XP.'),
      h('p', 'Оноо тань асуултад хариулах, апп нээх, хаах үед автоматаар илгээгдэнэ.'),
      h('p.muted.small', 'Нэг нэрээр нэг л хүн бүртгүүлнэ. Ижил нэр байвал илүү оноотой нь үлдэнэ.'),
      h('p.muted.small', '🔒 Ранк руу зөвхөн нэр, дүрс, XP, level, streak, мөн ижил нэрийг ялгах нууц дугаар очно. Бусад явц тань нууц кодтой нөөц болж хадгалагдах бөгөөд кодгүй хүн харж чадахгүй. ' +
        'Ранкаас гарах: Тохиргоо → «🏆 Ранкад оролцох»-ыг унтраах.'),
      h('p.muted.small', '⚠️ Safari болон нүүр дэлгэцийн апп хоёрын явц ижил нууц кодтой үед л нэгдэнэ. Аль болох нэг л газраас ороорой.')));
}

/* ---------- secret code card (Settings): the only thing the user needs to keep; everything else is on the server ---------- */
function codeCard() {
  const c = State.data.cloud, pad = pad2;
  const st = h('p.small'), box = h('div');
  const paint = () => {
    const w = c.at ? new Date(c.at) : null;
    st.textContent = Cloud.status === 'denied' ? '⚠️ Сервер хүлээж авсангүй'
      : Cloud.status === 'offline' || Cloud.status === 'error' ? '📡 Сервертэй холбогдсонгүй. Интернэт ормогц өөрөө хадгална'
      : w ? '✅ Серверт хадгалсан: ' + dateKey(w) + ' ' + pad(w.getHours()) + ':' + pad(w.getMinutes()) : '⏳ Хадгалж байна…';
    if (Cloud.valid(c.code)) box.replaceChildren(h('div.code-box', c.code),
      h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => copyText(c.code).then(ok => toast(ok ? '📋 Код хуулагдлаа' : c.code)) }, '📋 Кодоо хуулах'));
  };
  paint();
  if (Cloud.dirty || !c.at) Cloud.push().catch(() => {}).then(paint);     // opening this page = save now
  return h('div.card.set.cloud-card',
    h('p.muted', 'Явц тань серверт өөрөө хадгалагдана. Утсаа солих, эсвэл апп-аа дахин суулгах үед энэ кодоор үргэлжлүүлнэ.'),
    box, st,
    h('p.small.muted', 'Кодоо тэмдэглэж аваад бусдад бүү өгөөрэй.'),
    h('button.btn.btn-ghost.btn-block', { type: 'button', onclick: () => restoreFromCode(false).then(ok => { if (ok) go('#/'); }) }, '🔑 Надад код байгаа'));
}

/* ---------- settings ---------- */
function viewSettings(view) {
  const s = State.data.settings;
  const seg = (name, val, opts) => h('div.seg', opts.map(([v, l]) => h('button' + (val === v ? '.on' : ''), {
    type: 'button', onclick: () => { s[name] = v; State.save(); applyTheme(); go('#/settings'); }
  }, l)));
  const stepper = (name, step, min, max) => {
    const set = v => { s[name] = Math.min(max, Math.max(min, v)); State.save(); go('#/settings'); };
    return h('div.stepper',
      h('button.btn-icon', { type: 'button', 'aria-label': 'Багасгах', onclick: () => set(s[name] - step) }, '−'), h('b', String(s[name])),
      h('button.btn-icon', { type: 'button', 'aria-label': 'Нэмэх', onclick: () => set(s[name] + step) }, '+'));
  };

  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/') }, '‹'), h('h1.page-title', '⚙️ Тохиргоо')),
    h('div.card.set',
      h('div.set-row', h('span', 'Профайл'),
        h('button.btn.btn-secondary', { type: 'button', onclick: () => go('#/profile') },
          (State.data.profile.avatar || '🙂') + ' ' + State.data.profile.name + ' ✏️')),
      h('div.set-row', h('span', '🏆 Ранкад оролцох'),
        h('button.toggle' + (s.rank !== false ? '.on' : ''), { type: 'button', 'aria-pressed': String(s.rank !== false), onclick: () => {
          if (s.rank !== false) {
            if (!confirm('Ранкаас гарах уу? Таны нэр, оноо жагсаалтаас устна (явц тань энэ утсанд хэвээр үлдэнэ).')) return;
            s.rank = false; State.save(); Rank.leave().catch(() => {}); toast('Ранкаас гарлаа');
          } else { s.rank = true; State.save(); Rank.schedule(0); toast('🏆 Ранкад нэгдлээ'); }
          go('#/settings');
        } }, h('span'))),
      h('div.set-row', h('span', 'Өнгө'), seg('theme', s.theme, [['auto', 'Авто'], ['light', '☀️'], ['dark', '🌙']])),
      h('div.set-row', h('span', '☕ Өдрийн зорилго (XP)'), stepper('goalXp', 10, 10, 500)),
      h('div.set-row', h('span', '🔁 Өдөрт давтах үг'), stepper('reviewMax', SESSION_MAX, SESSION_MAX, 90)),
      h('div.set-row', h('span', 'Үүнээс шинэ үг (ихдээ)'), stepper('newPerDay', 5, 0, 50)),
      h('div.set-row', h('span', '🔊 Англиар автоматаар уншуулах'),
        h('button.toggle' + (s.autoplay !== false ? '.on' : ''), { type: 'button', 'aria-pressed': String(s.autoplay !== false), onclick: () => { s.autoplay = s.autoplay === false; State.save(); go('#/settings'); } }, h('span'))),
      h('div.set-row', h('span', 'Дуу (зөв/буруу)'),
        h('button.toggle' + (s.sound ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!s.sound), onclick: () => { s.sound = !s.sound; State.save(); if (s.sound) Sfx.play('ok'); go('#/settings'); } }, h('span')))),

    h('h2.sec', '🔑 Нууц код'),
    codeCard(),
    h('p.foot-note', 'Friends & Fun · v' + APP_VERSION));
}
