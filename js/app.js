/* app.js — start-up, theme, router, service worker */
'use strict';

const APP_VERSION = '1.22.0';
let newVersion = false;      // a new version is waiting: shown at the next visit to home, never in the middle of something
let shownDay = '';

function applyTheme() {
  const t = State.data.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#1C1520' : '#FBF5EC';
}

function route() {
  const view = $('#view');
  const hash = location.hash || '#/';
  const inSession = hash === '#/session';
  if (newVersion && hash === '#/' && !Session.cur) return location.reload();
  shownDay = today();
  // the phone's own back gesture inside a session: one question back, not out of the lesson (✕ leaves it)
  if (!inSession && Session.cur && Session.cur.i > 0) {
    history.pushState(null, '', '#/session');
    Session.back();
    return;
  }
  document.body.classList.toggle('in-session', inSession);
  document.body.classList.toggle('in-practice', /^#\/(speak|reader)\//.test(hash));   // 🎙️ lines: no header, more room
  if (inSession) { if (Session.cur) return Session.render(); return go('#/'); }
  if (Session.cur) Session.cur = null;            // left a session with the back button
  Talks.only = hash.indexOf('#/talk/') === 0;
  Talks.view = null;                              // the player redraws itself on #/talks
  Reader.leave();
  Speak.leave();                                  // stop recording / playback of 🎙️
  view.innerHTML = '';
  view.className = 'view fade-in';
  void view.offsetWidth;
  let m;
  if (!State.data.profile.name) viewProfile(view, true);       // first open: ask the name
  else if (hash === '#/profile') viewProfile(view, false);
  else if (hash === '#/rules') viewRules(view);
  else if (hash === '#/read') viewRead(view);
  else if (hash === '#/full') viewFull(view);
  else if ((m = hash.match(/^#\/reader\/(.+)$/))) Reader.open(view, decodeURIComponent(m[1]));
  else if (hash === '#/sounds') viewSounds(view);
  else if ((m = hash.match(/^#\/talk\/(.+)$/))) viewTalks(view, decodeURIComponent(m[1]));   // one talk = a level of its episode
  else if ((m = hash.match(/^#\/talks(?:\/(.+))?$/))) viewTalks(view, m[1] ? decodeURIComponent(m[1]) : null);
  else if ((m = hash.match(/^#\/speak(?:\/(.+))?$/))) viewSpeak(view, m[1] ? decodeURIComponent(m[1]) : null);
  else if ((m = hash.match(/^#\/rank(\/all)?$/))) viewRank(view, m[1] ? 'all' : 'week');
  else if ((m = hash.match(/^#\/u\/(.+)$/))) viewUnit(view, decodeURIComponent(m[1]));
  else if ((m = hash.match(/^#\/list\/(.+)$/))) viewList(view, decodeURIComponent(m[1]));
  else if ((m = hash.match(/^#\/pick\/friends(?:\/(\d+))?$/))) viewPickFriends(view, m[1] ? +m[1] : 0);
  else if (hash === '#/pick/gali' && HIDDEN_TYPES.indexOf('gali') < 0) viewPickGali(view);
  else if (hash === '#/settings') viewSettings(view);
  else viewHome(view);
  updateHeaderStats();
  window.scrollTo(0, 0);
}

async function init() {
  State.load();
  applyTheme();
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(applyTheme);
  }
  Speech.init();
  $('.hdr-xp').addEventListener('click', () => go('#/rules'));   // tap the level bar → rules
  // iOS needs the first sound to start inside a tap
  document.addEventListener('touchend', () => { if (State.data.settings.sound) Sfx.ensure(); }, { once: true, passive: true });

  try {
    await Promise.all([Content.load(), Speech.loadClips(), Talks.load().catch(() => {})]);
  } catch (e) {
    $('#view').innerHTML = '';
    $('#view').append(h('div.card', h('h2', '⚠️ Контент ачаалж чадсангүй'),
      h('p', 'Интернэт холболтоо шалгаад дахин оролдоно уу.'), h('p.muted.small', String(e.message || e)),
      h('button.btn.btn-primary.btn-block', { type: 'button', onclick: () => location.reload() }, '🔄 Дахин ачаалах')));
    return;
  }
  // a reload during a session lands on home
  if (location.hash === '#/session') history.replaceState(null, '', '#/');
  window.addEventListener('hashchange', route);
  // sideways swipe = one step back (left = forward again): questions, 🎙️ lines, the 🎧 talk page
  onSwipe($('#view'), dir => {
    if (Session.cur) {
      if (!(dir > 0 ? Session.back() : Session.forward()) && dir > 0) toast('Өмнөх асуулт алга');
    } else if (location.hash.indexOf('#/speak/') === 0 && Speak.view) Speak.goLine(Speak.i - dir);
    else if (Reader.view) Reader.step(-dir);
    else if (/^#\/talks?\//.test(location.hash) && dir > 0) go(Talks.backTo(Talks.view && Talks.view.id));
  });
  route();
  // a new day may start while the app stays open
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {                                // the app is being closed: send score + backup now
      Rank.push().catch(() => {});
      if (Cloud.dirty) Cloud.push().catch(() => {});
      if (Speak.rec) Speak.cancelRec();
      Speak.closeMic();
      Reader.hide();
    }
    else if (Reader.view) Reader.show();
    else if (!Session.cur && !Speak.view && shownDay !== today()) route();      // otherwise the page stays where the user left it
  });
  Rank.schedule(1500);
  if (State.data.profile.name) Cloud.schedule(2000);    // at each opening: take over what another copy saved, then save
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // when a new version takes over, reload once so the phone shows it now, not on the next launch
  const hadSW = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW || reloaded) return;
    reloaded = true;
    if ((location.hash || '#/') === '#/' && !Session.cur && performance.now() < 10000) location.reload(); else newVersion = true;
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
}

document.addEventListener('DOMContentLoaded', init);
