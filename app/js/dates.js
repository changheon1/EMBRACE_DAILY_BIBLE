// 날짜는 모두 'YYYY-MM-DD' 문자열, 사용자의 현지 시간 기준
const pad = (n) => String(n).padStart(2, '0');
export const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && toDay(parse(s)) === s;
export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
}
export function monthGrid(year, month) {
  const count = new Date(year, month, 0).getDate();
  return {
    lead: new Date(year, month - 1, 1).getDay(),
    days: Array.from({ length: count }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`),
  };
}
// 오늘을 아직 안 했어도 어제까지 이어졌다면 연속 기록은 살아 있음
export function currentStreak(doneSet, now = today()) {
  let day = doneSet.has(now) ? now : addDays(now, -1);
  let n = 0;
  while (doneSet.has(day)) { n++; day = addDays(day, -1); }
  return n;
}
export function longestStreak(doneSet) {
  let best = 0;
  for (const day of doneSet) {
    if (doneSet.has(addDays(day, -1))) continue;
    let n = 1, d = day;
    while (doneSet.has(d = addDays(d, 1))) n++;
    best = Math.max(best, n);
  }
  return best;
}
export const formatDay = (s, lang, opts = { month: 'long', day: 'numeric', weekday: 'long' }) =>
  parse(s).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-AU', opts);
