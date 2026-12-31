// TENT KEEPER와 관리자 화면
import { ctx, btn, avatar, shell, fail, render, dayUnit, monthArg, monthBar } from './app.js';
import { h, toast, download } from './dom.js';
import { t, lang } from './i18n.js';
import { parsePlan, formatReference } from './bible.js';
import { today, monthGrid } from './dates.js';
import { rankStars, toCsv } from './stats.js';

const subnav = (active) => ctx.me.role === 'admin' && h('div', { className: 'seg' },
  [['stars', 'tabStars'], ['members', 'tabMembers'], ['plan', 'tabPlan']].map(([page, label]) =>
    h('a', { href: `#/${page}`, className: page === active ? 'on' : '', 'aria-current': page === active ? 'page' : null }, t(label))));
const tab = () => (ctx.me.role === 'admin' ? 'admin' : 'tent');
const nameOf = (p) => p.display_name || t('noName');

let tentFilter = '';
export async function starsView(arg, live) {
  const now = today();
  const isYear = /^20\d\d$/.test(arg ?? '');
  const month = isYear ? null : monthArg(arg);
  const days = isYear ? null : monthGrid(...month.split('-').map(Number)).days;
  const from = isYear ? `${arg}-01-01` : days[0], to = isYear ? `${arg}-12-31` : days.at(-1);
  const [people, todays] = await Promise.all([ctx.store.stars(from, to), ctx.store.stars(now, now)]);
  if (!live()) return;

  const names = [...new Set(people.map((p) => p.tent ?? ''))].sort();
  if (!names.includes(tentFilter)) tentFilter = '*';
  const body = h('section', {});
  function draw() {
    const show = (p) => tentFilter === '*' || (p.tent ?? '') === tentFilter;
    const list = people.filter(show), current = todays.filter(show);
    const summary = h('dl', { className: 'stats two' },
      h('div', { className: 'main' }, h('dd', {}, `${current.filter((p) => p.days.length).length} / ${current.length}`), h('dt', {}, t('doneToday'))),
      h('div', {}, h('dd', {}, String(list.reduce((n, p) => n + p.days.length, 0))), h('dt', {}, `⭐ ${isYear ? arg : t('thisMonthStars')}`)));
    let content;
    if (!list.length) content = h('p', { className: 'empty' }, t('noPeople'));
    else if (isYear) {
      const ranked = rankStars(list, arg, now);
      content = [h('div', { className: 'table' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, t('rank')), h('th', {}, t('name')), h('th', { className: 'num' }, t('stars')), h('th', { className: 'num' }, t('rate')), h('th', { className: 'num' }, t('best')))),
        h('tbody', {}, ranked.map((p) => h('tr', {}, h('td', {}, String(p.rank)),
          h('td', {}, h('strong', {}, nameOf(p)), h('div', { className: 'hint' }, p.tent ?? t('noTentShort'))),
          h('td', { className: 'num' }, String(p.stars)), h('td', { className: 'num' }, `${p.rate}%`), h('td', { className: 'num' }, p.streak + dayUnit())))))),
        btn('ghost', t('csv'), () => {
          const rows = [[t('rank'), t('name'), 'TENT', t('stars'), `${t('rate')} (%)`, t('best')], ...ranked.map((p) => [p.rank, nameOf(p), p.tent ?? '', p.stars, p.rate, p.streak])];
          download(new Blob(['\ufeff', toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `embrace-stars-${arg}.csv`);
        })];
    } else {
      content = h('ul', { className: 'members' }, list.map((p) => {
        const set = new Set(p.days);
        return h('li', {}, avatar(p), h('div', {}, h('div', { className: 'row' }, h('strong', {}, nameOf(p)), h('span', {}, `⭐ ${p.days.length}`)),
          h('div', { className: 'hint' }, p.tent ?? t('noTentShort')),
          h('div', { className: 'dots', 'aria-hidden': 'true' }, days.map((d) => h('i', { className: set.has(d) ? 'on' : '', title: d })))));
      }));
    }
    body.replaceChildren(summary, ...[content].flat());
  }
  draw();

  const year = Number(isYear ? arg : month.slice(0, 4));
  shell(tab(), subnav('stars'),
    h('div', { className: 'seg' },
      h('a', { href: `#/stars/${isYear ? (String(year) === now.slice(0, 4) ? now.slice(0, 7) : `${year}-01`) : month}`, className: isYear ? '' : 'on' }, t('month')),
      h('a', { href: `#/stars/${year}`, className: isYear ? 'on' : '' }, t('year'))),
    isYear ? h('div', { className: 'daybar' }, h('a', { href: `#/stars/${year - 1}`, 'aria-label': t('prev') }, '‹'), h('p', {}, String(year)), h('a', { href: `#/stars/${year + 1}`, 'aria-label': t('next') }, '›'))
      : monthBar(month, '#/stars'),
    ctx.me.role === 'admin' && names.length > 1 && h('select', { 'aria-label': 'TENT', onchange: (e) => { tentFilter = e.target.value; draw(); } },
      h('option', { value: '*' }, t('allTents')), names.map((n) => h('option', { value: n, selected: n === tentFilter }, n || t('noTentShort')))),
    body);
}

export async function membersView(live) {
  const [people, tents] = await Promise.all([ctx.store.members(), ctx.store.tents()]);
  if (!live()) return;
  const act = async (el, work) => {
    el.disabled = true;
    try { await work(); toast(t('savedOk')); render(); } catch (e) { el.disabled = false; fail(e); render(); }
  };
  const tentSelect = (p) => h('select', { 'aria-label': `${nameOf(p)} TENT` }, h('option', { value: '' }, t('noTentShort')),
    tents.map((x) => h('option', { value: x.id, selected: x.id === p.tent_id }, x.name)));
  const joined = (p) => new Date(p.created_at).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-AU');

  const waiting = people.filter((p) => !p.approved).map((p) => {
    const tent = tentSelect(p);
    return h('li', { className: 'person' }, h('div', { className: 'post-head' }, avatar(p), h('div', {}, h('strong', {}, nameOf(p)), h('p', { className: 'hint' }, joined(p)))),
      h('div', { className: 'pair' }, tent, btn('primary', t('approve'), (e) => act(e.target, () =>
        ctx.store.setMember({ id: p.id, approved: true, role: 'member', tent_id: tent.value || null })))));
  });
  const active = people.filter((p) => p.approved).map((p) => {
    const self = p.id === ctx.me.id;
    const tent = tentSelect(p);
    const role = h('select', { 'aria-label': `${nameOf(p)} ${t('role')}`, disabled: self },
      [['member', 'roleMember'], ['keeper', 'roleKeeper'], ['admin', 'roleAdmin']].map(([v, label]) => h('option', { value: v, selected: v === p.role }, t(label))));
    const update = (e) => act(e.target, () => ctx.store.setMember({ id: p.id, approved: true, role: role.value, tent_id: tent.value || null }));
    tent.onchange = role.onchange = update;
    return h('li', { className: 'person' }, h('div', { className: 'post-head' }, avatar(p), h('div', {}, h('strong', {}, nameOf(p))),
      !self && btn('text', t('remove'), (e) => { if (confirm(t('removeAsk', { name: nameOf(p) }))) act(e.target, () => ctx.store.setMember({ ...p, approved: false, role: 'member' })); })),
      h('div', { className: 'pair' }, tent, role));
  });
  const name = h('input', { placeholder: t('tentName'), 'aria-label': t('tentName'), maxLength: 40, required: true });
  shell('admin', subnav('members'),
    waiting.length > 0 && h('section', {}, h('h2', {}, `${t('pending')} (${waiting.length})`), h('ul', { className: 'people' }, waiting)),
    h('section', {}, h('h2', {}, `${t('members')} (${active.length})`), h('ul', { className: 'people' }, active)),
    h('section', {}, h('h2', {}, t('tents')),
      h('ul', {}, tents.map((x) => h('li', { className: 'tent-row' }, h('span', {}, `${x.name} (${people.filter((p) => p.approved && p.tent_id === x.id).length})`),
        btn('text', t('delete'), (e) => { if (confirm(t('tentDeleteAsk', { name: x.name }))) act(e.target, () => ctx.store.deleteTent(x.id)); })))),
      h('form', { className: 'inline-form', onsubmit: (e) => { e.preventDefault(); if (name.value.trim()) act(e.submitter ?? name, () => ctx.store.addTent(name.value.trim())); } },
        name, h('button', { className: 'primary' }, t('add')))));
}

export async function planView(arg, live) {
  const month = monthArg(arg);
  const { days } = monthGrid(...month.split('-').map(Number));
  const count = await ctx.store.countReadings(days[0], days.at(-1));
  if (!live()) return;
  const area = h('textarea', { rows: 8, placeholder: t('planEx'), id: 'plan', oninput: check });
  const result = h('div', { className: 'plan-result' });
  const save = btn('primary', '', async () => {
    const { rows } = parsePlan(area.value);
    save.disabled = true;
    try { await ctx.store.saveReadings(rows); toast(t('savedOk')); render(); } catch (e) { save.disabled = false; fail(e); }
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
  shell('admin', subnav('plan'), monthBar(month, '#/plan'),
    h('section', {}, h('h2', {}, t('plan')), h('p', { className: 'hint' }, t('planCount', { n: count })),
      h('label', { htmlFor: 'plan', className: 'hint' }, t('planHint')), area, result, save));
}
