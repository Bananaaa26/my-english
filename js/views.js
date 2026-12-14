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
  const n = SRS.todayCount();
  const xpP = Math.min(d.xp, GOAL_XP) / GOAL_XP, wP = Math.min(d.writeN, 1);
  const p = (xpP + wP) / 2;

  view.append(
    h('button.btn-hero', { type: 'button', onclick: startReview },
      h('span.hero-main', '▶ Өнөөдрийн давталт'),
      h('span.hero-count', String(n)),
      h('span.hero-sub', n ? '≈ 5–10 минут · нэг удаад ' + Math.min(n, SESSION_MAX) : 'Бүгд хийгдсэн 👏 — ∞ горим руу')),

    h('div.card.goal',
      h('div.goal-cup', { html: cupSVG(p, d.goal) }),
      h('div.goal-text',
        h('div.goal-title', d.goal ? 'Зорилго биеллээ ☕' : 'Өнөөдрийн зорилго'),
        goalRow('⭐', Math.min(d.xp, GOAL_XP) + ' / ' + GOAL_XP + ' XP', xpP >= 1),
        goalRow('✍️', Math.min(d.writeN, 1) + ' / 1 бичих дасгал', wP >= 1),
        h('div.goal-streak', '🔥 Streak: ' + Game.streak() + ' өдөр'))),

    h('div.grid2',
      h('button.tile', { type: 'button', onclick: startEndless }, h('span.tile-ico', '∞'), h('span', 'Төгсгөлгүй горим')),
      h('button.tile', { type: 'button', onclick: startWriting }, h('span.tile-ico', '✍️'), h('span', 'Өнөөдрийн бичих'))));

  const groups = [['friends', '📺 Friends'], ['gali', '📘 Galí (2015)'], ['lecture', '🎓 Лекц']];
  groups.forEach(([type, name]) => {
    const units = Content.units.filter(u => u.type === type);
    if (!units.length) return;
    view.append(h('h2.sec', name));
    units.forEach(u => view.append(unitCard(u)));
  });

  const learned = SRS.learned().length;
  view.append(h('p.foot-note', '🗂 Item сан: ' + learned + ' / ' + Content.order.length + ' сурсан · давтах: ' + SRS.due().length));
}

function goalRow(ico, text, done) {
  return h('div.goal-row' + (done ? '.done' : ''), h('span', ico), h('span', text), done ? h('span.check', '✓') : null);
}

function unitCard(u) {
  const levels = u.type === 'friends' || u.type === 'gali' ? [1, 2, 3] : [1, 2];
  const learned = u.itemIds.filter(id => State.data.items[id]).length;
  return h('button.card.unit-card', { type: 'button', onclick: () => go('#/u/' + u.key) },
    h('div.unit-label', u.label),
    h('div.unit-body',
      h('div.unit-title', u.title),
      h('div.unit-meta', levels.map(lv => {
        const L = State.data.lessons[u.key + ':' + lv];
        return h('span.lv-dot' + (L && L.done ? '.done' : ''), 'Lv' + lv + (L && L.done ? ' ' + L.best + '%' : ''));
      }), h('span.unit-count', learned + '/' + u.itemIds.length))),
    h('div.chev', '›'));
}

/* ---------- unit page ---------- */
const LEVELS = {
  friends: [
    { lv: 1, name: 'Мэдэх', desc: 'Хэллэг → монгол утга (4 сонголт)', ico: '💡' },
    { lv: 2, name: 'Таних', desc: 'Сонсоод аль хэллэг болохыг сонгох', ico: '🎧' },
    { lv: 3, name: 'Контекст', desc: 'Ангид гарсан өгүүлбэрт хоосон зай нөхөх', ico: '🎬' },
    { lv: 4, name: 'Хэлэх', desc: 'Сонсоод давтах, бичлэг хийх', ico: '🎙', locked: 'Үе шат 2' }
  ],
  gali: [
    { lv: 1, name: 'Нэр томьёо', desc: 'Нэр томьёоны утгыг сонгох', ico: '🔤' },
    { lv: 2, name: 'Академик загвар', desc: 'Хоосон зайд зөв хэллэгийг сонгох', ico: '🧩' },
    { lv: 3, name: 'Өгүүлбэр задлах', desc: 'Орчуулах → шат шатаар нээх → англиар бичих', ico: '🔍' },
    { lv: 4, name: 'Хураангуй', desc: '3 түлхүүр үгээр 2–3 өгүүлбэр бичих', ico: '📝', locked: 'Үе шат 3' }
  ]
};

function viewUnit(view, key) {
  const u = Content.unit(key);
  if (!u) return go('#/');
  const d = u.data;
  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/') }, '‹'),
      h('div', h('div.page-kicker', u.type === 'friends' ? 'Friends · ' + u.label : 'Galí · ' + u.label + ' · p.' + d.pages),
        h('h1.page-title', d.title), d.title_mn ? h('div.page-sub', d.title_mn) : null)),
    h('button.btn.btn-secondary.btn-block', { type: 'button', onclick: () => go('#/list/' + key) }, '📖 Жагсаалтыг харах'));

  (LEVELS[u.type] || []).forEach(L => {
    const rec = State.data.lessons[key + ':' + L.lv];
    view.append(h('button.card.level-card' + (L.locked ? '.locked' : '') + (rec && rec.done ? '.done' : ''), {
      type: 'button', onclick: () => L.locked ? toast('🔒 ' + L.locked + '-д нэмэгдэнэ') : startLesson(key, L.lv)
    },
      h('div.level-ico', L.ico),
      h('div.level-body', h('div.level-name', 'Lv' + L.lv + ' · ' + L.name), h('div.level-desc', L.desc)),
      h('div.level-state', L.locked ? '🔒' : rec && rec.done ? rec.best + '%' : '▶')));
  });

  if (u.type === 'friends') {
    const favId = State.data.fav[key], fav = favId && Content.get(favId);
    view.append(h('div.card.fav',
      h('div.q-label', '⭐ Хамгийн таалагдсан хэллэг'),
      fav ? h('div.fav-phrase', fav.phrase) : h('div.muted', 'Lv3-ийн дараа сонгоно'),
      h('button.btn.btn-ghost', { type: 'button', onclick: () => favPicker(view, key) }, fav ? 'Солих' : 'Сонгох')),
      h('button.card.level-card.locked', { type: 'button', onclick: () => toast('🔒 📺 Үзэх горим Үе шат 2-д нэмэгдэнэ') },
        h('div.level-ico', '📺'), h('div.level-body', h('div.level-name', 'Үзэх горим'), h('div.level-desc', 'Эхнэртэйгээ үзэхэд: хэллэг сонссон бол +1')), h('div.level-state', '🔒')));
  }
}

function favPicker(view, key) {
  const u = Content.unit(key);
  const box = h('div.card.fav-picker.slide-in', h('div.q-label', '⭐ Аль хэллэг хамгийн их таалагдсан бэ?'));
  u.itemIds.forEach(id => {
    const it = Content.get(id);
    box.append(h('button.opt' + (State.data.fav[key] === id ? '.ok' : ''), {
      type: 'button', onclick: () => { State.data.fav[key] = id; State.save(); toast('⭐ ' + it.phrase); go('#/u/' + key); }
    }, it.phrase));
  });
  view.append(box);
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function startLesson(key, lv) {
  const u = Content.unit(key);
  const ids = u.itemIds;
  const ofKind = k => ids.filter(id => Content.get(id).kind === k);
  let queue, title, noRetry = false, onFinish = null;
  if (u.type === 'friends') {
    const mode = { 1: 'meaning', 2: 'listen', 3: 'cloze' }[lv];
    queue = shuffle(ofKind('friends')).map(id => ({ id, mode }));
    title = u.label + ' Lv' + lv;
    if (lv === 3) onFinish = (view) => { if (!State.data.fav[key]) favPicker(view, key); };
  } else if (u.type === 'gali') {
    if (lv === 1) queue = shuffle(ofKind('gali_term')).map(id => ({ id, mode: 'meaning' }));
    if (lv === 2) queue = shuffle(ofKind('gali_pattern')).map(id => ({ id, mode: 'cloze' }));
    if (lv === 3) {
      queue = [];
      ofKind('layered').forEach(id => { queue.push({ id, mode: 'layers' }); queue.push({ id: 'w2:' + id, mode: 'w2' }); });
      noRetry = true;
    }
    title = 'Galí ' + u.label + ' Lv' + lv;
  }
  if (!queue || !queue.length) return toast('Энэ түвшинд контент алга');
  Session.start({ title, type: 'lesson', queue, lessonKey: key + ':' + lv, noRetry, onFinish, back: '#/u/' + key, again: () => startLesson(key, lv) });
}

/* ---------- list ---------- */
function viewList(view, key) {
  const u = Content.unit(key);
  if (!u) return go('#/');
  view.append(h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/u/' + key) }, '‹'),
    h('div', h('div.page-kicker', '📖 Жагсаалт'), h('h1.page-title', u.data.title))));
  const sections = u.type === 'gali'
    ? [['gali_term', 'Нэр томьёо'], ['gali_pattern', 'Академик загвар'], ['layered', 'Задлах өгүүлбэр']]
    : [[u.type === 'friends' ? 'friends' : 'lecture', null]];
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

/* ---------- settings ---------- */
function viewSettings(view) {
  const s = State.data.settings;
  const seg = (name, val, opts) => h('div.seg', opts.map(([v, l]) => h('button' + (val === v ? '.on' : ''), {
    type: 'button', onclick: () => { s[name] = v; State.save(); applyTheme(); go('#/settings'); }
  }, l)));
  const exportTa = h('textarea.text-in.mono', { rows: 4, readonly: true });
  exportTa.value = State.exportText();
  const importTa = h('textarea.text-in.mono', { rows: 4, placeholder: 'Нөгөө төхөөрөмжөөс хуулсан JSON-оо энд буулга…' });

  view.append(
    h('div.page-head', h('button.btn-icon', { type: 'button', 'aria-label': 'Буцах', onclick: () => go('#/') }, '‹'), h('h1.page-title', '⚙️ Тохиргоо')),
    h('div.card.set',
      h('div.set-row', h('span', 'Өнгө'), seg('theme', s.theme, [['auto', 'Авто'], ['light', '☀️'], ['dark', '🌙']])),
      h('div.set-row', h('span', 'Шинэ item / өдөр'),
        h('div.stepper',
          h('button.btn-icon', { type: 'button', onclick: () => { s.newPerDay = Math.max(0, s.newPerDay - 5); State.save(); go('#/settings'); } }, '−'),
          h('b', String(s.newPerDay)),
          h('button.btn-icon', { type: 'button', onclick: () => { s.newPerDay = Math.min(50, s.newPerDay + 5); State.save(); go('#/settings'); } }, '+'))),
      h('div.set-row', h('span', 'Дуу (зөв/буруу)'),
        h('button.toggle' + (s.sound ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!s.sound), onclick: () => { s.sound = !s.sound; State.save(); if (s.sound) Sfx.play('ok'); go('#/settings'); } }, h('span')))),

    h('h2.sec', '🔄 Явц экспорт / импорт'),
    h('div.card.set',
      h('p.muted', '1) Энэ төхөөрөмж дээр «Хуулах» дар. 2) Нөгөө төхөөрөмж дээр доорх талбарт буулгаад «Импортлох» дар.'),
      exportTa,
      h('button.btn.btn-primary.btn-block', {
        type: 'button', onclick: () => copyText(exportTa.value).then(ok => {
          if (ok) toast('📋 Хуулагдлаа'); else { exportTa.focus(); exportTa.select(); toast('Сонгогдлоо — «Copy» дарна уу'); }
        })
      }, '📋 Хуулах'),
      importTa,
      h('button.btn.btn-secondary.btn-block', {
        type: 'button', onclick: () => {
          if (!importTa.value.trim()) return importTa.focus();
          if (!confirm('Энэ төхөөрөмжийн одоогийн явцыг импортоор солих уу?')) return;
          try { State.importText(importTa.value.trim()); applyTheme(); toast('✅ Импортлогдлоо'); go('#/'); }
          catch (e) { alert('Алдаа: ' + e.message); }
        }
      }, '⬇️ Импортлох')),

    h('h2.sec', 'Бусад'),
    h('div.card.set',
      h('p.muted', 'Item сан: ' + SRS.learned().length + ' сурсан · нийт контент ' + Content.order.length + ' · XP ' + State.data.xp),
      h('button.btn.btn-danger.btn-block', {
        type: 'button', onclick: () => {
          if (confirm('Бүх явцыг устгах уу? (Буцаах боломжгүй)') && confirm('Үнэхээр итгэлтэй байна уу?')) { State.reset(); applyTheme(); go('#/'); }
        }
      }, '🗑 Бүх явцыг устгах'),
      h('p.muted.small', 'Friends & Galí English · v' + APP_VERSION)));
}
