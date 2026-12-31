import { longestStreak, parse } from './dates.js';

// 별이 같으면 같은 순위. 달성률은 올해면 오늘까지, 지난 해면 1년 전체 기준
export function rankStars(people, year, now) {
  const end = now.slice(0, 4) === String(year) ? now : `${year}-12-31`;
  const total = Math.round((parse(end) - parse(`${year}-01-01`)) / 86400000) + 1;
  const list = people.map((p) => ({ ...p, stars: p.days.length, streak: longestStreak(new Set(p.days)), rate: Math.min(100, Math.floor((p.days.length / total) * 100)) }))
    .sort((a, b) => b.stars - a.stars || (a.display_name ?? '').localeCompare(b.display_name ?? '', 'ko'));
  list.forEach((p, i) => { p.rank = i && list[i - 1].stars === p.stars ? list[i - 1].rank : i + 1; });
  return list;
}
// 이름이 = + - @ 로 시작하면 엑셀이 수식으로 실행하지 않도록 막음
export const toCsv = (rows) => rows.map((row) => row.map((v) => {
  const s = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}).join(',')).join('\r\n');
