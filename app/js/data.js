import { CONFIG, CONFIGURED, DEMO } from './config.js';

// 배포 PROD에 키가 없으면 null: 앱은 "준비 중" 화면을 보여줌
export async function createStore() {
  if (CONFIGURED) return supabaseStore();
  if (DEMO) return (await import('./demo.js')).demoStore();
  return null;
}

async function supabaseStore() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm');
  const sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, { auth: { flowType: 'pkce' } });
  let uid = null;
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const mine = (day) => sb.from('entries').select('*').eq('user_id', uid).eq('day', day).maybeSingle().then(ok);

  return {
    async session() {
      const { data } = await sb.auth.getSession();
      uid = data.session?.user.id ?? null;
      return uid;
    },
    onSignedOut(fn) { sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') fn(); }); },
    async signIn(provider) {
      ok(await sb.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } }));
    },
    async signOut() { ok(await sb.auth.signOut({ scope: 'local' })); },
    me: () => sb.from('profiles').select('*').eq('id', uid).single().then(ok),
    saveName: (display_name) => sb.from('profiles').update({ display_name }).eq('id', uid).then(ok),
    avatarUrl: (path) => path && sb.storage.from('avatars').getPublicUrl(path).data.publicUrl,
    async saveAvatar(blob, oldPath) {
      const path = `${uid}/${crypto.randomUUID()}.jpg`;
      ok(await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' }));
      ok(await sb.from('profiles').update({ avatar_path: path }).eq('id', uid));
      if (oldPath) await sb.storage.from('avatars').remove([oldPath]);
      return path;
    },
    reading: (day) => sb.from('readings').select('*').eq('day', day).maybeSingle().then(ok),
    countReadings: async (from, to) => {
      const { count, error } = await sb.from('readings').select('day', { count: 'exact', head: true }).gte('day', from).lte('day', to);
      if (error) throw error;
      return count;
    },
    saveReadings: (rows) => sb.from('readings').upsert(rows).then(ok),
    entry: mine,
    saveEntry: (day, patch) => sb.from('entries').upsert({ user_id: uid, day, ...patch }, { onConflict: 'user_id,day' }).then(ok),
    async entries({ notes = false } = {}) {
      const all = [];
      for (;;) { // 서버가 한 번에 최대 1000줄을 주므로 나눠서 받음
        const page = ok(await sb.from('entries').select(notes ? 'day,note,completed_at' : 'day,completed_at')
          .eq('user_id', uid).order('day').range(all.length, all.length + 999));
        all.push(...page);
        if (page.length < 1000) return all;
      }
    },
    async openShare(day) {
      const entry = await mine(day);
      const found = ok(await sb.from('shares').select('token,include_note').eq('entry_id', entry.id).maybeSingle());
      return found ?? ok(await sb.from('shares').insert({ entry_id: entry.id }).select('token,include_note').single());
    },
    updateShare: (token, include_note) => sb.from('shares').update({ include_note }).eq('token', token).then(ok),
    deleteShare: (token) => sb.from('shares').delete().eq('token', token).then(ok),
    shared: async (token) => ok(await sb.rpc('get_share', { p_token: token }))[0] ?? null,
    overview: (from, to) => sb.rpc('admin_overview', { p_from: from, p_to: to }).then(ok),
    notes: (from, to) => sb.rpc('admin_notes', { p_from: from, p_to: to }).then(ok),
    async esv(r) {
      const { book, start_chapter, start_verse, end_chapter, end_verse } = r;
      const data = ok(await sb.functions.invoke('esv', { body: { book, start_chapter, start_verse, end_chapter, end_verse } }));
      if (!data.verses?.length) throw new Error('empty passage');
      return data.verses;
    },
  };
}
