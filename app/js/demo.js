// 서버 연결 전에 화면을 눌러 볼 수 있는 체험용 저장소 (DEV 전용, 이 브라우저에만 저장)
import { addDays, today } from './dates.js';

const KEY = 'cdb.demo2';
const back = (...ns) => ns.map((n) => addDays(today(), -n));
function seed() {
  const post = (id, who, hours, body, extra = {}) => ({ id, user_id: who, body, photo_path: null, entry_day: null,
    created_at: new Date(Date.now() - hours * 3600e3).toISOString(), counts: {}, mine: [], ...extra });
  return {
    in: false,
    me: 'demo',
    tents: [{ id: 't1', name: '샘플 TENT 1' }, { id: 't2', name: '샘플 TENT 2' }],
    people: [
      { id: 'demo', display_name: '체험 회원', avatar_path: null, role: 'admin', approved: true, tent_id: 't1', created_at: '2026-12-01' },
      { id: 's1', display_name: '샘플 성도 1', avatar_path: null, role: 'keeper', approved: true, tent_id: 't1', created_at: '2026-12-01', days: back(0, 1, 2, 3, 4, 5, 6) },
      { id: 's2', display_name: '샘플 성도 2', avatar_path: null, role: 'member', approved: true, tent_id: 't2', created_at: '2026-12-02', days: back(0, 2, 5) },
      { id: 's3', display_name: '샘플 새가족', avatar_path: null, role: 'member', approved: false, tent_id: null, created_at: '2026-12-31', days: [] },
    ],
    readings: { '2027-01-01': { day: '2027-01-01', book: 40, start_chapter: 1, start_verse: 1, end_chapter: 1, end_verse: 17, title: null } },
    entries: Object.fromEntries(back(1, 2, 3, 5, 6, 8).map((day) => [day, { day, note: '', completed_at: `${day}T07:00:00Z` }])),
    posts: [post('p1', 's1', 2, '(샘플 글) 새해 첫 말씀을 함께 읽어서 감사해요.', { counts: { amen: 2, heart: 1 } }),
      post('p2', 's2', 26, '(샘플 글) 내일부터 다시 시작합니다. 응원해 주세요!', { counts: { cheer: 3 } })],
    shares: {},
    reminder: null,
  };
}

export function demoStore() {
  const db = JSON.parse(localStorage.getItem(KEY)) ?? seed();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const copy = (x) => (x ? structuredClone(x) : null);
  const within = (from, to) => (d) => d >= from && d <= to;
  const me = () => db.people.find((p) => p.id === db.me);
  const tentName = (id) => db.tents.find((x) => x.id === id)?.name ?? null;
  const toUrl = (blob) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob);
  });
  const daysOf = (p) => (p.id === db.me ? Object.values(db.entries).filter((e) => e.completed_at).map((e) => e.day) : p.days);

  return {
    session: async () => (db.in ? db.me : null),
    onSignedOut() {},
    async signIn() { db.in = true; save(); location.reload(); },
    async signOut() { db.in = false; save(); location.reload(); },
    me: async () => ({ ...copy(me()), tents: me().tent_id ? { name: tentName(me().tent_id) } : null }),
    async saveName(name) { me().display_name = name; save(); },
    avatarUrl: (path) => path,
    async saveAvatar(blob) { me().avatar_path = await toUrl(blob); save(); return me().avatar_path; },
    reading: async (day) => copy(db.readings[day]),
    countReadings: async (from, to) => Object.keys(db.readings).filter(within(from, to)).length,
    async saveReadings(rows) { rows.forEach((r) => { db.readings[r.day] = r; }); save(); },
    async entry(day) {
      const e = copy(db.entries[day]);
      return e && { ...e, post: copy(db.posts.find((p) => p.entry_day === day)) };
    },
    async saveEntry(day, { note, completed_at, feed, photo }) {
      db.entries[day] = { day, note, completed_at };
      let post = db.posts.find((p) => p.entry_day === day);
      if (!feed) { db.posts = db.posts.filter((p) => p !== post); save(); return null; }
      if (!post) {
        post = { id: crypto.randomUUID(), user_id: db.me, body: '', photo_path: null, entry_day: day, created_at: new Date().toISOString(), counts: {}, mine: [] };
        db.posts.unshift(post);
      }
      if (photo !== undefined) post.photo_path = photo && await toUrl(photo);
      save();
      return copy(post);
    },
    async addPost(body, photo) {
      db.posts.unshift({ id: crypto.randomUUID(), user_id: db.me, body, photo_path: photo ? await toUrl(photo) : null, entry_day: null,
        created_at: new Date().toISOString(), counts: {}, mine: [] });
      save();
    },
    async deletePost(post) { db.posts = db.posts.filter((p) => p.id !== post.id); save(); },
    async feed(last) {
      const list = db.posts.filter((p) => db.people.find((x) => x.id === p.user_id).approved);
      const start = last ? list.findIndex((p) => p.id === last.id) + 1 : 0;
      return copy(list.slice(start, start + 20)).map((p) => {
        const who = db.people.find((x) => x.id === p.user_id);
        const { title: _, ...reading } = db.readings[p.entry_day] ?? {};
        return { ...reading, ...p, day: p.entry_day, body: p.entry_day ? db.entries[p.entry_day].note : p.body,
          display_name: who.display_name, avatar_path: who.avatar_path, tent: tentName(who.tent_id) };
      });
    },
    photoUrls: async (paths) => new Map(paths.map((p) => [p, p])),
    async react(id, kind, on) {
      const p = db.posts.find((x) => x.id === id);
      p.mine = p.mine.filter((k) => k !== kind).concat(on ? kind : []);
      p.counts[kind] = Math.max(0, (p.counts[kind] ?? 0) + (on ? 1 : -1));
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
      return { ...me(), day: s.day, note: s.include_note ? db.entries[s.day].note : null, ...reading };
    },
    async stars(from, to) {
      const mine = me();
      return db.people.filter((p) => p.approved && (mine.role === 'admin' || p.tent_id === mine.tent_id))
        .map((p) => ({ id: p.id, display_name: p.display_name, avatar_path: p.avatar_path, tent: tentName(p.tent_id), days: daysOf(p).filter(within(from, to)).sort() }));
    },
    tents: async () => copy(db.tents),
    async addTent(name) { db.tents.push({ id: crypto.randomUUID(), name }); save(); },
    async deleteTent(id) {
      db.tents = db.tents.filter((x) => x.id !== id);
      db.people.forEach((p) => { if (p.tent_id === id) p.tent_id = null; });
      save();
    },
    members: async () => copy(db.people),
    async setMember({ id, approved, role, tent_id }) { Object.assign(db.people.find((p) => p.id === id), { approved, role, tent_id }); save(); },
    reminder: async () => copy(db.reminder),
    async saveReminder(r) { db.reminder = r; save(); },
    async saveDevice() {},
    async dropDevice() {},
  };
}
