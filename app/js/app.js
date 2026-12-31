import { APP, DEMO, CONFIG } from './config.js';
import { createStore } from './data.js';
import { h, star, toast, download } from './dom.js';
import { t, lang, setLang } from './i18n.js';
import { loadPassage, formatReference, krvLink, parsePlan } from './bible.js';
import { today, addDays, isDay, parse, monthGrid, currentStreak, longestStreak, formatDay } from './dates.js';
import { drawCard, loadImage, toBlob } from './card.js';

const root = document.getElementById('app');
const dayUnit = () => (lang === 'ko' ? '일' : ' days');
const inKakao = /KAKAOTALK/i.test(navigator.userAgent);
let store, uid = null, me = null, turn = 0;
let leave = null; // 화면을 떠나기 전에 할 일 (묵상 저장)

const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const fail = (e) => { console.error(e); toast(t('error')); };
const btn = (cls, label, onclick, props = {}) => h('button', { type: 'button', className: cls, onclick, ...props }, label);
const avatar = (person, cls = 'avatar') => {
  const url = store.avatarUrl(person.avatar_path);
  return url ? h('img', { className: cls, src: url, alt: '' })
    : h('span', { className: `${cls} initial`, 'aria-hidden': 'true' }, [...(person.display_name || '?')][0]);
};
const langButton = () => btn('lang', lang === 'ko' ? 'EN' : '한글', () => { setLang(lang === 'ko' ? 'en' : 'ko'); render(); },
  { 'aria-label': lang === 'ko' ? 'Switch to English' : '한국어로 바꾸기' });

// ---------- 틀 ----------
function shell(active, ...content) {
  const tabs = [['today', '#/today'], ['calendar', '#/calendar'], ['me', '#/me']];
  if (me?.role === 'admin') tabs.push(['admin', '#/admin']);
  root.replaceChildren(
    h('header', { className: 'top' }, h('a', { className: 'brand', href: '#/today' }, star(), APP.name[lang]), langButton()),
    DEMO && h('p', { className: 'demo' }, t('demoNote')),
    h('main', {}, ...content),
    h('nav', { className: 'tabs', 'aria-label': APP.name[lang] }, tabs.map(([key, href]) =>
      h('a', { href, className: key === active ? 'on' : '', 'aria-current': key === active ? 'page' : null }, t(key)))),
  );
}

async function render() {
  const mine = ++turn;
  const live = () => mine === turn;
  const flush = leave;
  leave = null;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const [, page = 'today', arg] = location.hash.split('/');
  try {
    if (flush) await flush();
    if (!live()) return;
    if (!store) return loginView();
    if (page === 'share' && arg) return await shareView(arg, live);
    if (!uid) return loginView();
    if (page === 'calendar') await calendarView(arg, live);
    else if (page === 'me') meView();
    else if (page === 'admin' && me.role === 'admin') await adminView(arg, live);
    else await dayView(isDay(arg) ? arg : today(), live);
    if (live()) window.scrollTo(0, 0);
  } catch (e) {
    if (!live()) return;
    console.error(e);
    shell(page, h('div', { className: 'empty' }, h('p', {}, t('error')), btn('ghost', t('retry'), render)));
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
    h('div', { className: 'login-copy' }, star('star big'), h('p', { className: 'church' }, APP.name[lang]),
      h('h1', {}, t('loginLead')), h('p', {}, t('loginSub'))),
    h('div', { className: 'login-actions' }, actions)));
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
  const draftKey = `cdb.draft.${uid}.${day}`;
  const draft = localStorage.getItem(draftKey);
  const entry = { note: '', visible_to_admin: false, completed_at: null, ...saved };
  if (draft !== null) entry.note = draft;
  const isFuture = day > today();

  const status = h('span', { className: 'status', role: 'status' });
  const area = h('textarea', { value: entry.note, placeholder: t('notePh'), maxLength: 10000, rows: 7, id: 'note' });
  let timer, chain = Promise.resolve();

  // 저장은 순서대로 한 번에 하나씩. 실패해도 글은 이 기기에 남아 있음
  const persist = (patch) => { chain = chain.catch(() => {}).then(() => store.saveEntry(day, patch)); return chain; };
  async function saveNote() {
    clearTimeout(timer);
    const note = area.value;
    if (localStorage.getItem(draftKey) === null) return;
    status.textContent = t('saving');
    try {
      await persist({ note });
      if (localStorage.getItem(draftKey) === note) localStorage.removeItem(draftKey);
      status.textContent = t('saved');
    } catch (e) {
      console.error(e);
      status.textContent = t('saveFail');
    }
  }
  area.addEventListener('input', () => {
    localStorage.setItem(draftKey, area.value);
    status.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(saveNote, 1000);
  });
  area.addEventListener('blur', saveNote);
  leave = saveNote;
  if (draft !== null) saveNote();

  const visible = h('input', { type: 'checkbox', checked: entry.visible_to_admin, onchange: async () => {
    try { await persist({ visible_to_admin: visible.checked }); } catch (e) { visible.checked = !visible.checked; fail(e); }
  } });

  const finish = h('section', { className: 'finish' });
  async function setDone(done, button) {
    button.disabled = true;
    try {
      await saveNote();
      const completed_at = done ? new Date().toISOString() : null;
      await persist({ completed_at });
      entry.completed_at = completed_at;
      drawFinish(done);
    } catch (e) { button.disabled = false; fail(e); }
  }
  function drawFinish(pop = false) {
    if (isFuture) return finish.replaceChildren(h('p', { className: 'hint' }, t('future')));
    if (!entry.completed_at) {
      return finish.replaceChildren(btn('primary big', [star(), t('complete')], (e) => setDone(true, e.currentTarget)));
    }
    finish.replaceChildren(
      h('div', { className: `earned${pop ? ' pop' : ''}` }, star('star big'), h('p', {}, t('completed'))),
      btn('primary', t('share'), async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try { await saveNote(); await shareDialog(day, reading, area.value); } catch (err) { fail(err); }
        b.disabled = false;
      }),
      btn('text', t('undo'), (e) => setDone(false, e.currentTarget)));
  }
  drawFinish();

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
      h('label', { className: 'check' }, visible, t('visible'))),
    finish);
}

// ---------- 공유 ----------
const daySet = (entries) => new Set(entries.filter((e) => e.completed_at).map((e) => e.day));

async function shareDialog(day, reading, note) {
  const [share, entries, face] = await Promise.all([store.openShare(day), store.entries(), loadImage(store.avatarUrl(me.avatar_path))]);
  const url = `${location.origin}${location.pathname}#/share/${share.token}`;
  const streak = currentStreak(daySet(entries), day);
  const preview = h('img', { className: 'card-preview', alt: t('imageTitle') });
  let blobs = {}, previewUrl = '', version = 0;

  async function draw() {
    const mine = ++version;
    const canvas = drawCard({
      name: me.display_name || t('noName'), avatar: face, church: APP.name[lang],
      date: formatDay(day, lang, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }),
      reference: reading ? formatReference(reading, lang) : lang === 'ko' ? '오늘의 묵상' : 'Daily Bible',
      title: reading?.title, note: include.checked ? note.trim() : '',
      streak: streak > 1 ? `${t('streak')} ${streak}${lang === 'ko' ? '일' : ' days'}` : '',
    });
    const [png, jpg] = await Promise.all([toBlob(canvas, 'image/png'), toBlob(canvas, 'image/jpeg')]);
    if (mine !== version) return;
    blobs = { png, jpg };
    URL.revokeObjectURL(previewUrl);
    preview.src = previewUrl = URL.createObjectURL(png);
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
  async function image(ext) {
    const file = new File([blobs[ext]], `daily-bible-${day}.${ext}`, { type: blobs[ext].type });
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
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
      h('div', { className: 'pair' }, btn('ghost', t('imgPng'), () => image('png')), btn('ghost', t('imgJpg'), () => image('jpg'))),
      h('p', { className: 'hint' }, t('imgHint'))));
  await draw();
  document.body.append(dialog);
  dialog.showModal();
}

async function shareView(token, live) {
  const s = await store.shared(token);
  if (!live()) return;
  const name = s && (s.display_name || t('noName'));
  root.replaceChildren(
    h('header', { className: 'top' }, h('a', { className: 'brand', href: '#/today' }, star(), APP.name[lang]), langButton()),
    h('main', { className: 'shared' }, s ? [
      h('div', { className: 'who' }, avatar(s, 'avatar large'), h('div', {}, h('p', {}, h('strong', {}, t('shareBy', { name }))), h('p', { className: 'hint' }, formatDay(s.day, lang))), star('star big')),
      s.book && h('h1', { className: 'ref' }, formatReference(s, lang)), s.title && h('p', { className: 'title' }, s.title),
      s.note && h('blockquote', {}, s.note),
    ] : h('p', { className: 'empty' }, t('shareGone')),
    h('a', { className: 'button primary', href: '#/today' }, t('start'))));
}

// ---------- 달력 ----------
const monthArg = (arg) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(arg ?? '') ? arg : today().slice(0, 7));
function monthBar(month, base) {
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
function meView() {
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
    h('div', { className: 'stack' },
      btn('ghost', t('export'), async () => {
        try {
          const rows = await store.entries({ notes: true });
          const text = rows.map((e) => `${e.day}${e.completed_at ? ' ⭐' : ''}\n${e.note}\n`).join('\n');
          download(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }), `daily-bible-${today()}.txt`);
        } catch (e) { fail(e); }
      }),
      btn('text', t('logout'), () => store.signOut().catch(fail))));
}

// ---------- 관리자 ----------
async function adminView(arg, live) {
  const month = monthArg(arg);
  const { days } = monthGrid(...month.split('-').map(Number));
  const from = days[0], to = days.at(-1), now = today();
  const [members, notes, count, todays] = await Promise.all([
    store.overview(from, to), store.notes(from, to), store.countReadings(from, to), store.overview(now, now)]);
  if (!live()) return;
  const doneNow = todays.filter((p) => p.days.length).length;

  const area = h('textarea', { rows: 6, placeholder: t('planEx'), id: 'plan', oninput: check });
  const result = h('div', { className: 'plan-result' });
  const save = btn('primary', '', async () => {
    const { rows } = parsePlan(area.value);
    save.disabled = true;
    try { await store.saveReadings(rows); toast(t('savedOk')); render(); } catch (e) { save.disabled = false; fail(e); }
  });
  function check() {
    const { rows, errors } = parsePlan(area.value);
    save.textContent = t('planSave', { n: rows.length });
    save.disabled = !rows.length || errors.length > 0;
    result.replaceChildren(
      ...(errors.length ? [h('p', { className: 'bad' }, t('planBad')), h('ul', {}, errors.map((e) => h('li', {}, `${e.line}: ${e.text}${e.duplicate ? ` (${t('planDup')})` : ''}`)))] : []),
      ...(rows.length ? [h('ul', {}, rows.map((r) => h('li', {}, `${r.day} · ${formatReference(r, lang)}${r.title ? ` · ${r.title}` : ''}`)))] : []));
  }
  check();

  shell('admin',
    h('dl', { className: 'stats two' }, h('div', { className: 'main' }, h('dd', {}, `${doneNow} / ${todays.length}`), h('dt', {}, t('doneToday'))),
      h('div', {}, h('dd', {}, String(members.length)), h('dt', {}, t('members')))),
    monthBar(month, '#/admin'),
    h('section', {}, h('h2', {}, t('members')), h('ul', { className: 'members' }, members.map((p) => {
      const set = new Set(p.days);
      return h('li', {}, avatar(p), h('div', {}, h('div', { className: 'row' }, h('strong', {}, p.display_name || t('noName')), h('span', {}, p.days.length + dayUnit())),
        h('div', { className: 'dots', 'aria-hidden': 'true' }, days.map((d) => h('i', { className: set.has(d) ? 'on' : '', title: d })))));
    }))),
    h('section', {}, h('h2', {}, t('sharedNotes')), notes.length ? notes.map((n) => h('article', { className: 'note' },
      h('p', { className: 'hint' }, `${n.display_name || t('noName')} · ${formatDay(n.day, lang)}`), h('p', { className: 'pre' }, n.note))) : h('p', { className: 'hint' }, t('noNotes'))),
    h('section', {}, h('h2', {}, t('plan')), h('p', { className: 'hint' }, t('planCount', { n: count })),
      h('label', { htmlFor: 'plan', className: 'hint' }, t('planHint')), area, result, save));
}

// ---------- 시작 ----------
async function start() {
  setLang(lang);
  try {
    store = await createStore();
    uid = store ? await store.session() : null;
    if (uid) me = await store.me();
    store?.onSignedOut(() => { uid = null; me = null; leave = null; go('#/today'); });
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div', { className: 'empty' }, h('p', {}, t('error')), btn('ghost', t('retry'), () => location.reload())));
    return;
  }
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave?.(); });
  render();
}
start();
