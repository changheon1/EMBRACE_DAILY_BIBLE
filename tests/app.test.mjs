import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReference, parsePlan, formatReference, selectVerses, BOOKS } from '../app/js/bible.js';
import { currentStreak, longestStreak, monthGrid, isDay, addDays } from '../app/js/dates.js';
import { rankStars, toCsv } from '../app/js/stats.js';
import { createKeys, vapidHeader } from '../supabase/functions/remind/vapid.js';
import { pickEnv } from '../app/js/config.js';

const ref = (s) => { const r = parseReference(s); return r && [r.book, r.start_chapter, r.start_verse, r.end_chapter, r.end_verse]; };

test('책 66권', () => { assert.equal(BOOKS.length, 66); assert.equal(BOOKS.reduce((n, b) => n + b.chapters, 0), 1189); });
test('본문 범위 읽기', () => {
  for (const [input, want] of [
    ['마태복음 1:1-17', [40, 1, 1, 1, 17]], ['마태복음(Matthew)1:1 - 1:17', [40, 1, 1, 1, 17]],
    ['마 1:18-2:12', [40, 1, 18, 2, 12]], ['시편 23편', [19, 23, 1, 23, null]], ['시 120-122', [19, 120, 1, 122, null]],
    ['요한복음 3장 16절', [43, 3, 16, 3, 16]], ['창세기 1장 1절 ~ 2장 3절', [1, 1, 1, 2, 3]], ['창세기 1장 1-5절', [1, 1, 1, 1, 5]],
    ['1 Samuel 3:1-10', [9, 3, 1, 3, 10]], ['요한1서 1:1-4', [62, 1, 1, 1, 4]], ['Song of Songs 2', [22, 2, 1, 2, null]],
  ]) assert.deepEqual(ref(input), want, input);
  for (const bad of ['없는책 1:1', '마태복음', '마태복음 29:1', '마태복음 2:1-1:5', '마태복음 1:9-3', '']) assert.equal(ref(bad), null, bad);
});
test('한 달 계획 붙여넣기', () => {
  const { rows, errors } = parsePlan('2027-01-01 마태복음 1:1-17 | 계보\n\n2027.1.2(토)\t마 1:18-25\t탄생\n2027-02-30 마 1:1\n2027-01-01 마 2:1');
  assert.deepEqual(rows.map((r) => [r.day, r.end_verse, r.title]), [['2027-01-01', 17, '계보'], ['2027-01-02', 25, '탄생']]);
  assert.deepEqual(errors.map((e) => [e.line, e.duplicate]), [[4, false], [5, true]]);
});
test('표기', () => {
  assert.equal(formatReference(parseReference('마 1:1-17'), 'ko'), '마태복음 1:1-17');
  assert.equal(formatReference(parseReference('시 23'), 'ko'), '시편 23편');
  assert.equal(formatReference(parseReference('마 1:18-2:12'), 'en'), 'Matthew 1:18-2:12');
});
test('절 고르기', () => {
  const ch = (chapter, n) => ({ chapter, verses: Array.from({ length: n }, (_, i) => ({ verse: i + 1, text: `<i>v</i>${i + 1}` })) });
  const got = selectVerses([ch(1, 5), ch(2, 5)], parseReference('마 1:4-2:2'));
  assert.deepEqual(got.map((v) => `${v.chapter}:${v.verse}`), ['1:4', '1:5', '2:1', '2:2']);
  assert.equal(got[0].text, 'v4');
});
test('연속 기록', () => {
  const s = new Set(['2026-12-30', '2026-12-31', '2027-01-01', '2026-12-01']);
  assert.equal(currentStreak(s, '2027-01-01'), 3);
  assert.equal(currentStreak(s, '2027-01-02'), 3);
  assert.equal(currentStreak(s, '2027-01-03'), 0);
  assert.equal(longestStreak(s), 3);
});
test('날짜', () => {
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(isDay('2027-02-30'), false);
  assert.deepEqual([monthGrid(2027, 1).lead, monthGrid(2027, 2).days.length], [5, 28]);
});
test('환경 구분', () => {
  assert.equal(pickEnv({ hostname: 'x.github.io', pathname: '/EMBRACE_DAILY_BIBLE/' }), 'prod');
  assert.equal(pickEnv({ hostname: 'x.github.io', pathname: '/EMBRACE_DAILY_BIBLE_dev/' }), 'dev');
});
test('화면 문구가 빠짐없이 있음', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (f) => readFile(new URL(`../app/js/${f}`, import.meta.url), 'utf8');
  const [app, words] = [await read('app.js') + await read('admin.js'), await read('i18n.js')];
  const used = [...app.matchAll(/\bt\('(\w+)'/g), ...app.matchAll(/stat\('(\w+)'/g), ...app.matchAll(/'((?:tab|role|remind)[A-Z]\w+)'/g)].map((m) => m[1]);
  assert.ok(used.length > 80);
  for (const key of new Set(used)) assert.match(words, new RegExp(`\\b${key}: \\[`), key);
});
test('연말 순위와 CSV', () => {
  const p = (display_name, days) => ({ display_name, days });
  const r = rankStars([p('나', ['2027-01-01']), p('가', ['2027-01-02']), p('다', ['2027-01-01', '2027-01-02'])], '2027', '2027-01-04');
  assert.deepEqual(r.map((x) => [x.rank, x.display_name, x.rate, x.streak]), [[1, '다', 50, 2], [2, '가', 25, 1], [2, '나', 25, 1]]);
  assert.equal(toCsv([['=1+1', 'a,"b"', 3]]), '\'=1+1,"a,""b""",3');
});
test('알림 서명이 공개키로 검증됨', async () => {
  const { publicKey, privateJwk } = await createKeys();
  const header = await vapidHeader('https://web.push.apple.com/abc', privateJwk, 'https://example.org');
  const [, h, c, sig, k] = header.match(/^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/);
  assert.equal(k, publicKey);
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(sig, 'base64url'), Buffer.from(`${h}.${c}`)));
  assert.equal(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://web.push.apple.com');
});
