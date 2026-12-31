// 서버 연결 전에 화면을 눌러 볼 수 있는 체험용 저장소 (DEV 전용, 이 브라우저에만 저장)
import { addDays, today } from './dates.js';

const KEY = 'cdb.demo';
export function demoStore() {
  const seed = () => ({
    in: false,
    me: { id: 'demo', display_name: '체험 회원', avatar_path: null, role: 'admin' },
    readings: { '2027-01-01': { day: '2027-01-01', book: 40, start_chapter: 1, start_verse: 1, end_chapter: 1, end_verse: 17, title: null } },
    entries: Object.fromEntries([1, 2, 3, 5, 6, 8].map((n) => addDays(today(), -n))
      .map((day) => [day, { day, note: '', visible_to_admin: false, completed_at: `${day}T07:00:00Z` }])),
    shares: {},
  });
  const db = JSON.parse(localStorage.getItem(KEY)) ?? seed();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const copy = (x) => (x ? structuredClone(x) : null);
  const within = (from, to) => (d) => d >= from && d <= to;

  return {
    session: async () => (db.in ? 'demo' : null),
    onSignedOut() {},
    async signIn() { db.in = true; save(); location.reload(); },
    async signOut() { db.in = false; save(); location.reload(); },
    me: async () => copy(db.me),
    async saveName(name) { db.me.display_name = name; save(); },
    avatarUrl: (path) => path,
    async saveAvatar(blob) {
      db.me.avatar_path = await new Promise((res, rej) => {
        const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob);
      });
      save();
      return db.me.avatar_path;
    },
    reading: async (day) => copy(db.readings[day]),
    countReadings: async (from, to) => Object.keys(db.readings).filter(within(from, to)).length,
    async saveReadings(rows) { rows.forEach((r) => { db.readings[r.day] = r; }); save(); },
    entry: async (day) => copy(db.entries[day]),
    async saveEntry(day, patch) {
      db.entries[day] = { day, note: '', visible_to_admin: false, completed_at: null, ...db.entries[day], ...patch };
      save();
    },
    entries: async () => copy(Object.values(db.entries).sort((a, b) => a.day.localeCompare(b.day))),
    async openShare(day) {
      const found = Object.entries(db.shares).find(([, s]) => s.day === day);
      if (found) return { token: found[0], include_note: found[1].include_note };
      const token = crypto.randomUUID().replaceAll('-', '');
      db.shares[token] = { day, include_note: false };
      save();
      return { token, include_note: false };
    },
    async updateShare(token, include_note) { db.shares[token].include_note = include_note; save(); },
    async deleteShare(token) { delete db.shares[token]; save(); },
    async shared(token) {
      const s = db.shares[token];
      if (!s || !db.entries[s.day]?.completed_at) return null;
      const { day: _, ...reading } = db.readings[s.day] ?? { book: null };
      return { ...db.me, day: s.day, note: s.include_note ? db.entries[s.day].note : null, ...reading };
    },
    async overview(from, to) {
      const days = Object.values(db.entries).filter((e) => e.completed_at).map((e) => e.day).filter(within(from, to)).sort();
      return [{ ...db.me, days }];
    },
    async notes(from, to) {
      return Object.values(db.entries).filter((e) => e.visible_to_admin && e.note && within(from, to)(e.day))
        .sort((a, b) => b.day.localeCompare(a.day)).map((e) => ({ ...db.me, day: e.day, note: e.note }));
    },
  };
}
