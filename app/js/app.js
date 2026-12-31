import { APP, DEMO, CONFIG } from './config.js';
import { createStore } from './data.js';
import { h, star, logo, toast, download } from './dom.js';
import { t, lang, setLang } from './i18n.js';
import { loadPassage, formatReference, krvLink } from './bible.js';
import { today, addDays, isDay, parse, monthGrid, currentStreak, longestStreak, formatDay } from './dates.js';
import { drawCard, loadImage, loadFonts, toBlob } from './card.js';
import { starsView, membersView, planView } from './admin.js';
import { pushState, saveLang, allowNotifications, subscribe, unsubscribe, preview, isIos } from './push.js';

const root = document.getElementById('app');
export const dayUnit = () => (lang === 'ko' ? '일' : ' days');
const inKakao = /KAKAOTALK/i.test(navigator.userAgent);
let store, uid = null, me = null, turn = 0;
let editor = null; // 지금 쓰고 있는 묵상: { dirty, save, discard }
let here = '';

export const ctx = { get store() { return store; }, get me() { return me; } };
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
export const fail = (e) => { console.error(e); toast(t('error')); };
export const btn = (cls, label, onclick, props = {}) => h('button', { type: 'button', className: cls, onclick, ...props }, label);
export const avatar = (person, cls = 'avatar') => {
  const url = store.avatarUrl(person.avatar_path);
  return url ? h('img', { className: cls, src: url, alt: '' })
    : h('span', { className: `${cls} initial`, 'aria-hidden': 'true' }, [...(person.display_name || '?')][0]);
};
const langButton = () => btn('lang', lang === 'ko' ? 'EN' : '한글', () => guarded(() => { setLang(lang === 'ko' ? 'en' : 'ko'); saveLang(lang); render(); }),
  { 'aria-label': lang === 'ko' ? 'Switch to English' : '한국어로 바꾸기' });

// ---------- 틀 ----------
export function shell(active, ...content) {
  const tabs = [['today', '#/today'], ['feed', '#/feed'], ['calendar', '#/calendar'], ['me', '#/me']];
  if (me.role === 'admin') tabs.push(['admin', '#/stars']);
  else if (me.role === 'keeper') tabs.push(['tent', '#/stars']);
  root.replaceChildren(
    h('header', { className: 'top' }, h('a', { className: 'brand', href: '#/today' }, logo(), APP.name[lang]), langButton()),
    DEMO && h('p', { className: 'demo' }, t('demoNote')),
    h('main', {}, ...content),
    h('nav', { className: 'tabs', 'aria-label': APP.name[lang] }, tabs.map(([key, href]) =>
      h('a', { href, className: key === active ? 'on' : '', 'aria-current': key === active ? 'page' : null }, t(key)))),
  );
}

// 저장하지 않은 글이 있으면 먼저 물어보고 이동
let asking = null;
function guarded(proceed) {
  if (!editor?.dirty()) return proceed();
  if (asking) { asking.proceed = proceed; return; }
  asking = { proceed };
  const target = editor;
  const leaveNow = () => { const next = asking.proceed; dialog.close(); editor = null; next(); };
  const save = btn('primary', t('askSave'), async () => {
    save.disabled = true;
    if (await target.save()) leaveNow(); else save.disabled = false;
  });
  const dialog = h('dialog', { className: 'sheet ask', 'aria-labelledby': 'ask-title', onclose: () => { dialog.remove(); asking = null; } },
    h('div', { className: 'sheet-in' }, h('h2', { id: 'ask-title' }, t('askTitle')), h('p', {}, t('askBody')), save,
      btn('ghost', t('askStay'), () => dialog.close()),
      btn('text', t('askDiscard'), () => { target.discard(); leaveNow(); })));
  document.body.append(dialog);
  dialog.showModal();
}
function onHash() {
  if (location.hash === here) return;
  const target = location.hash;
  if (editor?.dirty()) {
    history.replaceState(null, '', here);
    guarded(() => go(target));
  } else render();
}

export async function render() {
  const mine = ++turn;
  const live = () => mine === turn;
  editor = null;
  here = location.hash;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const [, page = 'today', arg] = location.hash.split('/');
  try {
    if (!store) return loginView();
    if (page === 'share' && arg) return await shareView(arg, live);
    if (!uid) return loginView();
    if (!me.approved) return waitingView();
    if (page === 'feed') await feedView(live);
    else if (page === 'calendar') await calendarView(arg, live);
    else if (page === 'me') await meView(live);
    else if (page === 'stars' && me.role !== 'member') await starsView(arg, live);
    else if (page === 'members' && me.role === 'admin') await membersView(live);
    else if (page === 'plan' && me.role === 'admin') await planView(arg, live);
    else await dayView(isDay(arg) ? arg : today(), live);
    if (live()) window.scrollTo(0, 0);
  } catch (e) {
    if (!live()) return;
    console.error(e);
    root.replaceChildren(h('div', { className: 'empty' }, h('p', {}, t('error')), btn('ghost', t('retry'), render)));
  }
}

// ---------- 로그인 ----------
function loginView() {
  const login = (provider) => () => store.signIn(provider).catch(fail);
  let actions;
  if (!store) actions = h('p', {}, t('notReady'));
  else if (DEMO) actions = [btn('primary', t('demoEnter'), login('demo')), h('p', { className: 'hint' }, t('demoNote'))];
  else actions = [
    APP.providers.includes('kakao') && btn('kakao', t('kakao'), login('kakao')),
    APP.providers.includes('google') && btn('google', t('google'), login('google')),
    inKakao && h('p', { className: 'hint' }, t('inApp'), ' ',
      h('a', { href: `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}` }, t('openBrowser'))),
  ];
  root.replaceChildren(h('div', { className: 'login' },
    h('div', { className: 'login-top' }, langButton()),
    h('div', { className: 'login-copy' }, logo('logo big'), h('h1', { className: 'wordmark', 'aria-label': APP.name[lang] }, h('span', {}, 'EMBRACE'), h('em', {}, 'DAILY'), h('span', {}, 'BIBLE')),
      h('p', { className: 'lead' }, t('loginLead')), h('p', {}, t('loginSub'))),
    h('div', { className: 'login-actions' }, actions)));
}

function waitingView() {
  root.replaceChildren(h('div', { className: 'login' },
    h('div', { className: 'login-top' }, langButton()),
    h('div', { className: 'login-copy' }, logo('logo big'), h('h1', {}, t('waitTitle')), h('p', {}, t('waitBody', { name: me.display_name || t('noName') }))),
    h('div', { className: 'login-actions' }, btn('primary', t('waitCheck'), () => location.reload()), btn('text', t('logout'), signOut))));
}

// ---------- 사진 ----------
async function shrink(file, max) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return toBlob(canvas, 'image/jpeg'); // 다시 그리면서 위치 정보 등은 사라짐
}
let pickers = 0;
// value: undefined = 바꾸지 않음, null = 뺌, Blob = 새 사진
function photoPicker(currentUrl, onchange) {
  const id = `photo-${++pickers}`;
  const box = h('div', { className: 'picker' });
  const picker = { el: box, value: undefined };
  function draw(url) {
    const input = h('input', { type: 'file', accept: 'image/*', className: 'sr', id, onchange: async () => {
      if (!input.files[0]) return;
      try {
        picker.value = await shrink(input.files[0], 1440);
        draw(URL.createObjectURL(picker.value));
        onchange();
      } catch (e) { console.error(e); input.value = ''; toast(t('photoFail')); }
    } });
    box.replaceChildren(...[url && h('img', { src: url, alt: t('photoAlt') }), h('div', { className: 'picker-row' },
      input, h('label', { className: 'button ghost', htmlFor: id }, t(url ? 'photoChange' : 'photoAdd')),
      url && btn('text', t('photoRemove'), () => { picker.value = null; draw(null); onchange(); }))].filter(Boolean));
  }
  picker.reset = (url) => { picker.value = undefined; draw(url); };
  draw(currentUrl);
  return picker;
}

// ---------- 본문 ----------
function passageBox(reading) {
  const KEY = 'cdb.text';
  let mode = localStorage.getItem(KEY) ?? lang;
  const body = h('div', { className: 'verses' });
  const tabs = h('div', { className: 'seg', role: 'group' });
  let run = 0;
  const english = () => (CONFIG.esv ? store.esv(reading) : loadPassage('WEB', reading));

  async function show() {
    const mine = ++run;
    tabs.replaceChildren(...[['ko', 'textKo'], ['en', 'textEn'], ['both', 'textBoth']].map(([m, label]) =>
      btn(m === mode ? 'on' : '', t(label), () => { mode = m; localStorage.setItem(KEY, m); show(); }, { 'aria-pressed': String(m === mode) })));
    body.replaceChildren(h('p', { className: 'hint' }, t('loading')));
    try {
      const [ko, en] = await Promise.all([mode !== 'en' ? loadPassage('KRV', reading) : null, mode !== 'ko' ? english() : null]);
      if (mine !== run) return;
      const other = new Map((ko && en ? en : []).map((v) => [`${v.chapter}:${v.verse}`, v]));
      const base = ko ?? en;
      let last = null;
      const rows = base.flatMap((v) => {
        const pair = other.get(`${v.chapter}:${v.verse}`);
        const head = v.chapter !== last && reading.end_chapter > reading.start_chapter
          ? h('h3', {}, lang === 'ko' ? `${v.chapter}${reading.book === 19 ? '편' : '장'}` : `Chapter ${v.chapter}`) : null;
        last = v.chapter;
        return [head, h('div', { className: 'verse' }, h('sup', {}, String(v.verse)),
          h('div', {}, h('p', { lang: ko ? 'ko' : 'en' }, v.text), pair && h('p', { lang: 'en', className: 'second' }, pair.text)))];
      });
      const credit = h('p', { className: 'credit' }, ko && t('krvCredit'), ko && en && ' · ',
        en && (CONFIG.esv ? [h('a', { href: 'https://www.esv.org', target: '_blank', rel: 'noopener' }, 'ESV'),
          ' · Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.'] : t('webCredit')));
      body.replaceChildren(...rows.filter(Boolean), credit);
    } catch (e) {
      console.error(e);
      if (mine === run) body.replaceChildren(h('p', {}, t('textFail')), btn('ghost', t('retry'), show));
    }
  }
  show();
  return h('section', { className: 'passage' }, tabs, body);
}

// ---------- 하루 ----------
async function dayView(day, live) {
  const [reading, saved] = await Promise.all([store.reading(day), store.entry(day)]);
  if (!live()) return;
  const photoUrl = saved?.post?.photo_path ? (await store.photoUrls([saved.post.photo_path])).get(saved.post.photo_path) : null;
  if (!live()) return;
  const draftKey = `cdb.draft.${uid}.${day}`;
  const draft = localStorage.getItem(draftKey); // 저장 전에 앱이 꺼졌을 때를 위한 임시 보관
  const entry = { note: '', completed_at: null, post: null, ...saved };
  const isFuture = day > today();

  const status = h('span', { className: 'status', role: 'status' });
  const area = h('textarea', { value: draft ?? entry.note, placeholder: t('notePh'), maxLength: 10000, rows: 7, id: 'note', readOnly: isFuture });
  const feed = h('input', { type: 'checkbox', checked: Boolean(entry.post), disabled: isFuture, onchange: refresh });
  const photo = photoPicker(photoUrl, () => refresh());
  const saveButton = btn('primary', t('save'), () => save());
  const shareButton = btn('ghost', t('share'), async () => {
    if (dirty() || !entry.completed_at) return toast(t('saveFirst'));
    shareButton.disabled = true;
    try { await shareDialog(day, reading, entry.note); } catch (e) { fail(e); }
    shareButton.disabled = false;
  });
  let busy = false;

  function dirty() { return area.value !== entry.note || feed.checked !== Boolean(entry.post) || (feed.checked && photo.value !== undefined); }
  function refresh() {
    const changed = dirty();
    photo.el.hidden = !feed.checked;
    status.textContent = changed ? t('unsaved') : '';
    saveButton.textContent = t(busy ? 'saving' : changed || !entry.completed_at ? 'save' : 'saved');
    // 빈 칸으로는 별을 받을 수 없음. 저장했던 글을 모두 지우고 저장하면 별도 사라짐
    saveButton.disabled = busy || !changed || (!area.value.trim() && !entry.completed_at && !entry.note);
  }
  async function save() {
    if (busy) return false;
    busy = true;
    refresh();
    const picked = photo.value, wasPosted = Boolean(entry.post);
    const hasText = Boolean(area.value.trim());
    const next = { note: area.value, feed: feed.checked && hasText, photo: picked,
      completed_at: area.value.trim() ? entry.completed_at ?? new Date().toISOString() : null };
    const newStar = next.completed_at && !entry.completed_at;
    let ok = true;
    try {
      const post = await store.saveEntry(day, next, entry.post);
      Object.assign(entry, { note: next.note, completed_at: next.completed_at, post });
      if (photo.value === picked) photo.value = undefined;
      if (!post) { feed.checked = false; photo.reset(null); }
      if (localStorage.getItem(draftKey) === next.note) localStorage.removeItem(draftKey);
      toast(t(newStar ? 'savedStar' : post && !wasPosted ? 'posted' : 'savedOk'));
    } catch (e) { ok = false; console.error(e); toast(t('saveFail')); }
    busy = false;
    refresh();
    return ok;
  }
  area.addEventListener('input', () => {
    if (area.value === entry.note) localStorage.removeItem(draftKey); else localStorage.setItem(draftKey, area.value);
    refresh();
  });
  refresh();
  const finish = isFuture ? h('p', { className: 'hint' }, t('future')) : h('div', { className: 'pair' }, saveButton, shareButton);

  const isToday = day === today();
  shell('today',
    h('div', { className: 'daybar' },
      h('a', { href: `#/today/${addDays(day, -1)}`, 'aria-label': t('prev') }, '‹'),
      h('p', {}, formatDay(day, lang)),
      h('a', { href: `#/today/${addDays(day, 1)}`, 'aria-label': t('next') }, '›')),
    !isToday && h('p', { className: 'center' }, h('a', { href: '#/today' }, t('goToday'))),
    reading ? [h('h1', { className: 'ref' }, formatReference(reading, lang)), reading.title && h('p', { className: 'title' }, reading.title)]
      : h('div', { className: 'empty' }, h('p', {}, h('strong', {}, t('noReading'))), h('p', {}, t('noReadingHint'))),
    h('div', { className: 'links' },
      isToday && h('a', { href: 'https://sum.su.or.kr:8888/bible/today', target: '_blank', rel: 'noopener' }, t('openSU')),
      reading && h('a', { href: krvLink(reading), target: '_blank', rel: 'noopener' }, t('openKrv'))),
    reading && passageBox(reading),
    h('section', { className: 'write' },
      h('div', { className: 'row' }, h('label', { htmlFor: 'note' }, t('note')), status), area,
      h('label', { className: 'check' }, feed, t('toFeed')), photo.el),
    finish);
  editor = { dirty, save, discard: () => localStorage.removeItem(draftKey) };
}

// ---------- 공유 ----------
const daySet = (entries) => new Set(entries.filter((e) => e.completed_at).map((e) => e.day));

async function shareDialog(day, reading, note) {
  const [share, entries, face] = await Promise.all([store.openShare(day), store.entries(), loadImage(store.avatarUrl(me.avatar_path))]);
  const url = `${location.origin}${location.pathname}#/share/${share.token}`;
  const streak = currentStreak(daySet(entries), day);
  const preview = h('img', { className: 'card-preview', alt: t('imageTitle') });
  let jpg = null, previewUrl = '', version = 0;

  async function draw() {
    const mine = ++version;
    const canvas = drawCard({
      name: me.display_name || t('noName'), avatar: face, church: APP.name[lang],
      date: formatDay(day, lang, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }),
      reference: reading ? formatReference(reading, lang) : lang === 'ko' ? '오늘의 묵상' : 'Daily Bible',
      title: reading?.title, note: include.checked ? note.trim() : '',
      streak: streak > 1 ? `${t('streak')} ${streak}${lang === 'ko' ? '일' : ' days'}` : '',
    });
    const blob = await toBlob(canvas, 'image/jpeg');
    if (mine !== version) return;
    jpg = blob;
    URL.revokeObjectURL(previewUrl);
    preview.src = previewUrl = URL.createObjectURL(jpg);
  }
  const include = h('input', { type: 'checkbox', checked: share.include_note, disabled: !note.trim(), onchange: async () => {
    include.disabled = true;
    try { await store.updateShare(share.token, include.checked); } catch (e) { include.checked = !include.checked; fail(e); }
    include.disabled = false;
    await draw().catch(fail);
  } });
  const field = h('input', { readOnly: true, value: url, 'aria-label': t('copy'), onfocus: () => field.select() });

  async function copy() {
    try { await navigator.clipboard.writeText(url); } catch { field.select(); if (!document.execCommand('copy')) return; }
    toast(t('copied'));
  }
  // 아이폰은 바로 내려받으면 사진 앱이 아닌 '파일'에 들어가므로, 공유 창의 '이미지 저장'을 씀
  async function saveImage() {
    const file = new File([jpg], `embrace-daily-bible-${day}.jpg`, { type: 'image/jpeg' });
    if (isIos && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    download(file, file.name);
  }
  const dialog = h('dialog', { className: 'sheet', 'aria-label': t('shareTitle'), onclose: () => { dialog.remove(); URL.revokeObjectURL(previewUrl); },
    onclick: (e) => { if (e.target === dialog) dialog.close(); } },
    h('div', { className: 'sheet-in' },
      h('div', { className: 'row' }, h('h2', {}, t('shareTitle')), btn('text', t('close'), () => dialog.close())),
      h('label', { className: 'check' }, include, t('includeNote')),
      field,
      h('div', { className: 'pair' }, btn('primary', t('copy'), copy),
        navigator.share && btn('ghost', t('send'), () => navigator.share({ title: APP.name[lang], url }).catch(() => {}))),
      h('p', { className: 'hint' }, t('linkInfo'), ' ', btn('text inline', t('revoke'), async () => {
        try { await store.deleteShare(share.token); dialog.close(); toast(t('revoked')); } catch (e) { fail(e); }
      })),
      h('h3', {}, t('imageTitle')), preview,
      btn('primary', t('saveImage'), saveImage),
      h('p', { className: 'hint' }, t('imgHint'))));
  await loadFonts();
  await draw();
  document.body.append(dialog);
  dialog.showModal();
}

async function shareView(token, live) {
  const s = await store.shared(token);
  if (!live()) return;
  const name = s && (s.display_name || t('noName'));
  root.replaceChildren(
    h('header', { className: 'top' }, h('a', { className: 'brand', href: '#/today' }, logo(), APP.name[lang]), langButton()),
    h('main', { className: 'shared' }, s ? [
      h('div', { className: 'who' }, avatar(s, 'avatar large'), h('div', {}, h('p', {}, h('strong', {}, t('shareBy', { name }))), h('p', { className: 'hint' }, formatDay(s.day, lang))), star('star big')),
      s.book && h('h1', { className: 'ref' }, formatReference(s, lang)), s.title && h('p', { className: 'title' }, s.title),
      s.note && h('blockquote', {}, s.note),
    ] : h('p', { className: 'empty' }, t('shareGone')),
    h('a', { className: 'button primary', href: '#/today' }, t('start'))));
}

// ---------- 달력 ----------
export const monthArg = (arg) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(arg ?? '') ? arg : today().slice(0, 7));
export function monthBar(month, base) {
  const [y, m] = month.split('-').map(Number);
  const link = (d) => `${base}/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return h('div', { className: 'daybar' },
    h('a', { href: link(new Date(y, m - 2, 1)), 'aria-label': t('prev') }, '‹'),
    h('p', {}, formatDay(`${month}-01`, lang, { year: 'numeric', month: 'long' })),
    h('a', { href: link(new Date(y, m, 1)), 'aria-label': t('next') }, '›'));
}

async function calendarView(arg, live) {
  const month = monthArg(arg);
  const done = daySet(await store.entries());
  if (!live()) return;
  const [y, m] = month.split('-').map(Number);
  const { lead, days } = monthGrid(y, m);
  const stat = (label, n, main) => h('div', { className: main ? 'main' : '' }, h('dd', {}, String(n), h('small', {}, dayUnit())), h('dt', {}, t(label)));
  const week = Array.from({ length: 7 }, (_, i) => parse(`2027-01-0${i + 3}`).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-AU', { weekday: 'narrow' }));
  shell('calendar',
    h('dl', { className: 'stats' }, stat('streak', currentStreak(done), true), stat('thisMonth', days.filter((d) => done.has(d)).length),
      stat('best', longestStreak(done)), stat('total', done.size)),
    monthBar(month, '#/calendar'),
    h('div', { className: 'week', 'aria-hidden': 'true' }, week.map((w) => h('span', {}, w))),
    h('div', { className: 'grid' }, Array.from({ length: lead }, () => h('span')), days.map((d) => {
      const has = done.has(d), future = d > today();
      return h(future ? 'span' : 'a', {
        className: `day${has ? ' has' : ''}${d === today() ? ' now' : ''}${future ? ' future' : ''}`,
        href: future ? null : `#/today/${d}`, 'aria-label': `${formatDay(d, lang)}, ${t(has ? 'done' : 'notDone')}`,
      }, has && star(), h('b', {}, String(Number(d.slice(8)))));
    })),
    !done.size && h('p', { className: 'empty' }, t('calEmpty')));
}

// ---------- 내 정보 ----------
async function squareJpeg(file) {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height), canvas = h('canvas', { width: 320, height: 320 });
  canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
  return toBlob(canvas, 'image/jpeg');
}
const signOut = async () => {
  try {
    const endpoint = await unsubscribe().catch(() => null); // 다음 사람에게 내 알림이 가지 않게
    if (endpoint) await store.dropDevice(endpoint).catch(console.error);
    await store.signOut();
  } catch (e) { fail(e); }
};
function reminderBox(saved) {
  const state = pushState();
  const on = h('input', { type: 'checkbox', checked: Boolean(saved?.enabled) && state === 'ok' && Notification.permission === 'granted', disabled: state !== 'ok' });
  const at = h('input', { type: 'time', value: (saved?.at ?? '07:00').slice(0, 5), 'aria-label': t('remindAt'), required: true, disabled: state !== 'ok' });
  const apply = async () => {
    if (!at.value) return;
    on.disabled = at.disabled = true;
    try {
      if (on.checked) {
        if (!await allowNotifications()) { on.checked = false; toast(t('remindBlocked')); return; }
        const endpoint = await subscribe();
        if (endpoint) await store.saveDevice(endpoint);
      }
      await store.saveReminder({ enabled: on.checked, at: at.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      toast(on.checked ? t('remindOn', { time: at.value }) : t('remindOff'));
    } catch (e) { on.checked = !on.checked; fail(e); } finally { on.disabled = at.disabled = false; test.hidden = !on.checked; }
  };
  on.onchange = apply;
  at.onchange = () => { if (on.checked) apply(); };
  const test = btn('text', t('remindTest'), () => preview().catch(fail), { hidden: !on.checked });
  const why = { install: 'remindInstall', unsupported: 'remindUnsupported', blocked: 'remindBlocked' }[state];
  return h('section', { className: 'reminder' }, h('h2', {}, t('remind')),
    h('div', { className: 'row' }, h('label', { className: 'check' }, on, t('remindLabel')), at),
    why ? h('p', { className: 'hint' }, t(why)) : test, DEMO && h('p', { className: 'hint' }, t('remindDemo')));
}
async function meView(live = () => true) {
  const saved = await store.reminder();
  if (!live()) return;
  const name = h('input', { id: 'name', value: me.display_name, maxLength: 40, autocomplete: 'name' });
  const file = h('input', { type: 'file', accept: 'image/*', className: 'sr', id: 'photo', onchange: async () => {
    if (!file.files[0]) return;
    try {
      me.avatar_path = await store.saveAvatar(await squareJpeg(file.files[0]), me.avatar_path);
      toast(t('savedOk'));
      meView();
    } catch (e) { console.error(e); file.value = ''; toast(t('photoFail')); }
  } });
  shell('me',
    h('div', { className: 'profile' }, avatar(me, 'avatar huge'), file, h('label', { className: 'button ghost', htmlFor: 'photo' }, t('photo'))),
    h('form', { className: 'field', onsubmit: async (e) => {
      e.preventDefault();
      try { await store.saveName(name.value.trim()); me.display_name = name.value.trim(); toast(t('savedOk')); meView(); } catch (err) { fail(err); }
    } }, h('label', { htmlFor: 'name' }, t('name')), h('div', { className: 'inline-form' }, name, h('button', { className: 'primary' }, t('save')))),
    h('p', { className: 'hint' }, me.tents ? `TENT: ${me.tents.name}` : t('noTent'), h('br'), t('starsSeen')),
    reminderBox(saved),
    h('div', { className: 'stack' },
      btn('ghost', t('export'), async () => {
        try {
          const rows = await store.entries({ notes: true });
          const text = rows.map((e) => `${e.day}${e.completed_at ? ' ⭐' : ''}\n${e.note}\n`).join('\n');
          download(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }), `embrace-daily-bible-${today()}.txt`);
        } catch (e) { fail(e); }
      }),
      btn('text', t('logout'), signOut)));
}

// ---------- 피드 ----------
const KINDS = [['amen', '🙏'], ['heart', '❤️'], ['cheer', '💪']];
function when(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  const rel = new Intl.RelativeTimeFormat(lang === 'ko' ? 'ko' : 'en', { numeric: 'auto' });
  if (min < 1) return t('justNow');
  if (min < 60) return rel.format(-min, 'minute');
  if (min < 1440) return rel.format(-Math.floor(min / 60), 'hour');
  if (min < 10080) return rel.format(-Math.floor(min / 1440), 'day');
  return new Date(iso).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-AU', { year: 'numeric', month: 'short', day: 'numeric' });
}
function postCard(p, urls) {
  const mine = new Set(p.mine), counts = { ...p.counts };
  const reactions = h('div', { className: 'reactions' }, KINDS.map(([kind, icon]) => {
    const count = h('span', {});
    const b = btn('', [h('span', { 'aria-hidden': 'true' }, icon), t(kind), count], async () => {
      const on = !mine.has(kind);
      const flip = (to) => { if (to) mine.add(kind); else mine.delete(kind); counts[kind] = (counts[kind] ?? 0) + (to ? 1 : -1); draw(); };
      b.disabled = true;
      flip(on);
      try { await store.react(p.id, kind, on); } catch (e) { flip(!on); fail(e); }
      b.disabled = false;
    });
    const draw = () => { count.textContent = counts[kind] || ''; b.className = mine.has(kind) ? 'on' : ''; b.setAttribute('aria-pressed', String(mine.has(kind))); };
    draw();
    return b;
  }));
  const card = h('article', { className: 'post' },
    h('div', { className: 'post-head' }, avatar(p), h('div', {}, h('strong', {}, p.display_name || t('noName')),
      h('p', { className: 'hint' }, [p.tent, when(p.created_at)].filter(Boolean).join(' · '))),
      (p.user_id === uid || me.role === 'admin') && btn('text', t('delete'), async (e) => {
        if (!confirm(t('deleteAsk'))) return;
        e.target.disabled = true;
        try { await store.deletePost(p); card.remove(); toast(t('deleted')); } catch (err) { e.target.disabled = false; fail(err); }
      })),
    p.photo_path && h('img', { className: 'post-photo', src: urls.get(p.photo_path) ?? '', alt: t('photoAlt'), loading: 'lazy' }),
    p.book && h('p', { className: 'post-ref' }, star(), formatReference(p, lang)),
    p.body && h('p', { className: 'pre' }, p.body), reactions);
  return card;
}
async function feedView(live) {
  const load = async (last) => {
    const posts = await store.feed(last);
    return { posts, urls: await store.photoUrls(posts.map((p) => p.photo_path).filter(Boolean)) };
  };
  const first = await load();
  if (!live()) return;
  const area = h('textarea', { rows: 2, maxLength: 2000, placeholder: t('postPh'), 'aria-label': t('postPh'), oninput: refresh });
  const photo = photoPicker(null, () => refresh());
  const send = btn('primary', t('postSend'), async () => { if (await submit()) render(); });
  let busy = false;
  const dirty = () => Boolean(area.value.trim() || photo.value);
  function refresh() { send.disabled = busy || !dirty(); }
  async function submit() {
    if (busy) return false;
    busy = true;
    refresh();
    try {
      await store.addPost(area.value.trim(), photo.value);
      area.value = '';
      photo.reset(null);
      toast(t('posted'));
      return true;
    } catch (e) { fail(e); return false; } finally { busy = false; refresh(); }
  }
  refresh();

  const list = h('div', { className: 'feed' });
  const more = btn('ghost', t('more'), async () => {
    more.disabled = true;
    try { add(await load(more.last)); } catch (e) { fail(e); }
    more.disabled = false;
  });
  function add({ posts, urls }) {
    list.append(...posts.map((p) => postCard(p, urls)));
    more.last = posts.at(-1);
    more.hidden = posts.length < 20;
  }
  add(first);
  shell('feed', h('section', { className: 'composer' }, area, photo.el, send),
    first.posts.length ? list : h('p', { className: 'empty' }, t('feedEmpty')), more);
  editor = { dirty, save: submit, discard() {} };
}

// ---------- 시작 ----------
async function start() {
  setLang(lang);
  saveLang(lang);
  try {
    store = await createStore();
    uid = store ? await store.session() : null;
    if (uid) me = await store.me();
    store?.onSignedOut(() => { uid = null; me = null; editor = null; go('#/today'); });
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div', { className: 'empty' }, h('p', {}, t('error')), btn('ghost', t('retry'), () => location.reload())));
    return;
  }
  if (!location.hash) history.replaceState(null, '', '#/today');
  window.addEventListener('hashchange', onHash);
  window.addEventListener('beforeunload', (e) => { if (editor?.dirty()) e.preventDefault(); });
  render();
}
start();
