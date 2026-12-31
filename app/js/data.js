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
  const mine = async (day) => {
    const row = ok(await sb.from('entries').select('*, posts(id, photo_path)').eq('user_id', uid).eq('day', day).maybeSingle());
    if (!row) return null;
    const { posts, ...entry } = row;
    return { ...entry, post: (Array.isArray(posts) ? posts[0] : posts) ?? null };
  };
  const addPhoto = async (blob) => {
    const path = `${uid}/${crypto.randomUUID()}.jpg`;
    ok(await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }));
    return path;
  };
  const dropPhoto = (path) => path && sb.storage.from('photos').remove([path]);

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
    me: () => sb.from('profiles').select('*, tents(name)').eq('id', uid).single().then(ok),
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
    // photo: undefined = 그대로, null = 사진 빼기, Blob = 새 사진
    async saveEntry(day, { note, completed_at, feed, photo }, old) {
      const { id } = ok(await sb.from('entries').upsert({ user_id: uid, day, note, completed_at }, { onConflict: 'user_id,day' }).select('id').single());
      if (!feed) {
        if (old) { ok(await sb.from('posts').delete().eq('entry_id', id)); await dropPhoto(old.photo_path); }
        return null;
      }
      const photo_path = photo ? await addPhoto(photo) : photo === null ? null : old?.photo_path ?? null;
      const post = ok(await sb.from('posts').upsert({ entry_id: id, photo_path }, { onConflict: 'entry_id' }).select('id, photo_path').single());
      if (old?.photo_path && old.photo_path !== photo_path) await dropPhoto(old.photo_path);
      return post;
    },
    async addPost(body, photo) {
      ok(await sb.from('posts').insert({ body, photo_path: photo ? await addPhoto(photo) : null }));
    },
    async deletePost(post) { ok(await sb.from('posts').delete().eq('id', post.id)); await dropPhoto(post.photo_path); },
    feed: (last) => sb.rpc('feed', last ? { p_before: last.created_at, p_before_id: last.id } : {}).then(ok),
    async photoUrls(paths) {
      if (!paths.length) return new Map();
      const rows = ok(await sb.storage.from('photos').createSignedUrls(paths, 3600));
      return new Map(rows.map((r) => [r.path, r.signedUrl]));
    },
    async react(post_id, kind, on) {
      if (on) ok(await sb.from('reactions').upsert({ post_id, user_id: uid, kind }, { ignoreDuplicates: true }));
      else ok(await sb.from('reactions').delete().match({ post_id, user_id: uid, kind }));
    },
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
    stars: (from, to) => sb.rpc('star_overview', { p_from: from, p_to: to }).then(ok),
    tents: () => sb.from('tents').select('*').order('name').then(ok),
    addTent: (name) => sb.from('tents').insert({ name }).then(ok),
    deleteTent: (id) => sb.from('tents').delete().eq('id', id).then(ok),
    members: () => sb.rpc('admin_members').then(ok),
    setMember: (m) => sb.rpc('admin_set_member', { p_id: m.id, p_approved: m.approved, p_role: m.role, p_tent: m.tent_id }).then(ok),
    reminder: () => sb.from('reminders').select('enabled, at, tz').eq('user_id', uid).maybeSingle().then(ok),
    saveReminder: (r) => sb.from('reminders').upsert({ user_id: uid, ...r }).then(ok),
    saveDevice: (endpoint) => sb.rpc('save_push', { p_endpoint: endpoint }).then(ok),
    dropDevice: (endpoint) => sb.from('push_subscriptions').delete().eq('endpoint', endpoint).then(ok),
    async esv(r) {
      const { book, start_chapter, start_verse, end_chapter, end_verse } = r;
      const data = ok(await sb.functions.invoke('esv', { body: { book, start_chapter, start_verse, end_chapter, end_verse } }));
      if (!data.verses?.length) throw new Error('empty passage');
      return data.verses;
    },
  };
}
