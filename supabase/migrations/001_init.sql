-- EMBRACE DAILY BIBLE: DB 구조와 보안 규칙
-- DEV, PROD 프로젝트 각각의 SQL Editor에서 한 번씩 실행하세요.

-- 1. 테이블 ---------------------------------------------------------------
-- TENT = 소그룹
create table public.tents (
  id   uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 40)
);

-- role: member = 성도, keeper = TENT KEEPER, admin = 관리자
-- approved: 관리자가 승인해야 앱을 쓸 수 있음 (피드에 성도들의 글과 사진이 있기 때문)
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  avatar_path  text check (avatar_path is null or avatar_path like id::text || '/%'),
  role         text not null default 'member' check (role in ('member', 'keeper', 'admin')),
  approved     boolean not null default false,
  tent_id      uuid references public.tents(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- 날짜별 본문 범위 (관리자가 입력). end_verse가 null이면 그 장 끝까지.
create table public.readings (
  day           date primary key,
  book          smallint not null check (book between 1 and 66),
  start_chapter smallint not null check (start_chapter >= 1),
  start_verse   smallint not null default 1 check (start_verse >= 1),
  end_chapter   smallint not null,
  end_verse     smallint check (end_verse >= 1),
  title         text check (char_length(title) <= 100),
  check (end_chapter >= start_chapter),
  check (end_chapter > start_chapter or end_verse is null or end_verse >= start_verse)
);

-- 하루 묵상. completed_at이 있으면 그날 별 하나.
create table public.entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  day              date not null check (day >= date '2020-01-01'),
  note             text not null default '' check (char_length(note) <= 10000),
  completed_at     timestamptz,
  updated_at       timestamptz not null default now(),
  unique (user_id, day)
);
create index entries_day_idx on public.entries (day);

-- 공유 링크. 지우면 링크가 바로 무효가 됩니다.
create table public.shares (
  token        text primary key default replace(gen_random_uuid()::text, '-', ''),
  entry_id     uuid not null unique references public.entries(id) on delete cascade,
  include_note boolean not null default false,
  created_at   timestamptz not null default now()
);

-- 피드 글. entry_id가 있으면 그날의 묵상을 올린 것이고, 글은 묵상에서 그대로 가져옴
create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  entry_id   uuid unique references public.entries(id) on delete cascade,
  body       text not null default '' check (char_length(body) <= 2000),
  photo_path text check (photo_path is null or photo_path like user_id::text || '/%'),
  created_at timestamptz not null default now(),
  check (entry_id is not null or body <> '' or photo_path is not null)
);
create index posts_new_idx on public.posts (created_at desc, id desc);

create table public.reactions (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind    text not null check (kind in ('amen', 'heart', 'cheer')),
  primary key (post_id, user_id, kind)
);

-- 매일 알림: 본인이 정한 시간(at)과 시간대(tz)
create table public.reminders (
  user_id   uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  enabled   boolean not null default true,
  at        time not null default '07:00',
  tz        text not null,
  last_sent date
);
-- 알림을 받을 기기. 알려진 브라우저 알림 서버 주소만 허용
create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) < 1000 and
    endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|mozilla\.com|windows\.com)/'),
  user_id  uuid not null references public.profiles(id) on delete cascade
);

-- 2. 함수 -----------------------------------------------------------------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and approved and role = 'admin');
$$;
create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and approved);
$$;

-- 처음 로그인하면 프로필 자동 생성
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(
    new.raw_user_meta_data ->> 'name',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'user_name', ''), 40));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.touch_entry() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  -- 시차를 고려해 하루까지만 여유를 두고, 미래 날짜는 완료할 수 없음
  if new.completed_at is not null and new.day > (now() at time zone 'utc')::date + 1 then
    raise exception 'cannot complete a future day';
  end if;
  return new;
end $$;
create trigger entries_touch before insert or update on public.entries
  for each row execute function public.touch_entry();

-- 공유 링크를 연 사람에게 보여줄 최소 정보 (로그인 불필요)
create function public.get_share(p_token text)
returns table (display_name text, avatar_path text, day date, note text,
               book smallint, start_chapter smallint, start_verse smallint,
               end_chapter smallint, end_verse smallint, title text)
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.avatar_path, e.day,
         case when s.include_note then e.note end,
         r.book, r.start_chapter, r.start_verse, r.end_chapter, r.end_verse, r.title
  from public.shares s
  join public.entries e on e.id = s.entry_id
  join public.profiles p on p.id = e.user_id
  left join public.readings r on r.day = e.day
  where s.token = p_token and e.completed_at is not null;
$$;

-- 별 현황: 관리자는 모든 성도, TENT KEEPER는 자기 TENT만. 묵상 글은 포함하지 않음
create function public.star_overview(p_from date, p_to date)
returns table (id uuid, display_name text, avatar_path text, tent text, days date[])
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles;
begin
  select * into v from public.profiles p where p.id = auth.uid();
  if v.id is null or not v.approved or v.role not in ('keeper', 'admin') then raise exception 'not allowed'; end if;
  return query
    select p.id, p.display_name, p.avatar_path, t.name,
           coalesce(array_agg(e.day order by e.day) filter (where e.day is not null), '{}')
    from public.profiles p
    left join public.tents t on t.id = p.tent_id
    left join public.entries e
      on e.user_id = p.id and e.completed_at is not null and e.day between p_from and p_to
    where p.approved and (v.role = 'admin' or p.tent_id = v.tent_id)
    group by p.id, t.name order by p.display_name;
end $$;

create function public.admin_members()
returns table (id uuid, display_name text, avatar_path text, role text, approved boolean, tent_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query select p.id, p.display_name, p.avatar_path, p.role, p.approved, p.tent_id, p.created_at
    from public.profiles p order by p.approved, p.display_name;
end $$;

create function public.admin_set_member(p_id uuid, p_approved boolean, p_role text, p_tent uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  -- 실수로 관리자가 한 명도 없게 되는 일을 막음
  if p_id = auth.uid() and (p_role <> 'admin' or not p_approved) then raise exception 'cannot demote yourself'; end if;
  update public.profiles set approved = p_approved, role = p_role, tent_id = p_tent where id = p_id;
end $$;

-- 피드: 최신 글부터 20개씩
create function public.feed(p_before timestamptz default null, p_before_id uuid default null)
returns table (id uuid, user_id uuid, display_name text, avatar_path text, tent text, body text, photo_path text,
               created_at timestamptz, day date, book smallint, start_chapter smallint, start_verse smallint,
               end_chapter smallint, end_verse smallint, counts jsonb, mine text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'members only'; end if;
  return query
    select o.id, o.user_id, p.display_name, p.avatar_path, t.name, coalesce(e.note, o.body), o.photo_path,
           o.created_at, e.day, r.book, r.start_chapter, r.start_verse, r.end_chapter, r.end_verse,
           (select coalesce(jsonb_object_agg(c.kind, c.n), '{}') from
             (select x.kind, count(*) n from public.reactions x where x.post_id = o.id group by x.kind) c),
           array(select x.kind from public.reactions x where x.post_id = o.id and x.user_id = auth.uid())
    from public.posts o
    join public.profiles p on p.id = o.user_id and p.approved
    left join public.tents t on t.id = p.tent_id
    left join public.entries e on e.id = o.entry_id
    left join public.readings r on r.day = e.day
    where p_before is null or (o.created_at, o.id) < (p_before, p_before_id)
    order by o.created_at desc, o.id desc limit 20;
end $$;

-- 시간대가 올바른지 확인하고, 시간을 바꾸면 오늘도 새 시간에 보냄
create function public.check_reminder() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.tz;
  if tg_op = 'INSERT' or new.at <> old.at or new.tz <> old.tz then new.last_sent := null; end if;
  return new;
end $$;
create trigger reminders_check before insert or update on public.reminders
  for each row execute function public.check_reminder();

create function public.save_push(p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_member() then raise exception 'members only'; end if;
  insert into public.push_subscriptions (endpoint, user_id) values (p_endpoint, auth.uid())
  on conflict (endpoint) do update set user_id = auth.uid();
end $$;

-- 서버 전용: 지금 보낼 알림을 꺼내면서 오늘 보냄으로 표시. 이미 별을 받은 사람은 건너뜀
create function public.take_due_reminders() returns table (endpoint text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
    with due as (
      update public.reminders r set last_sent = (now() at time zone r.tz)::date
      where r.enabled
        and r.last_sent is distinct from (now() at time zone r.tz)::date
        and (now() at time zone r.tz) >= (now() at time zone r.tz)::date + r.at
        and (now() at time zone r.tz) < (now() at time zone r.tz)::date + r.at + interval '30 minutes'
      returning r.user_id, r.last_sent
    )
    select s.endpoint from due
    join public.profiles p on p.id = due.user_id and p.approved
    join public.push_subscriptions s on s.user_id = due.user_id
    where not exists (select 1 from public.entries e
      where e.user_id = due.user_id and e.day = due.last_sent and e.completed_at is not null);
end $$;

-- 3. 권한 -----------------------------------------------------------------
alter table public.tents     enable row level security;
alter table public.posts     enable row level security;
alter table public.reactions enable row level security;
alter table public.reminders enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.profiles enable row level security;
alter table public.readings enable row level security;
alter table public.entries  enable row level security;
alter table public.shares   enable row level security;

revoke all on public.profiles, public.readings, public.entries, public.shares, public.tents, public.posts,
  public.reactions, public.reminders, public.push_subscriptions from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path) on public.profiles to authenticated; -- role, approved, tent_id는 직접 바꿀 수 없음
grant select, insert, update, delete on public.readings to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, insert, update, delete on public.shares to authenticated;
grant select, insert, update, delete on public.tents to authenticated;
grant select, delete on public.posts to authenticated;
grant insert (entry_id, body, photo_path), update (entry_id, body, photo_path) on public.posts to authenticated;
grant select, insert, delete on public.reactions to authenticated;
grant select on public.reminders to authenticated;
grant insert (user_id, enabled, at, tz), update (user_id, enabled, at, tz) on public.reminders to authenticated;
grant select, delete on public.push_subscriptions to authenticated, service_role;

create policy "own profile read" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members read plan" on public.readings for select to authenticated using ((select public.is_member()));
create policy "admin add plan" on public.readings for insert to authenticated
  with check ((select public.is_admin()));
create policy "admin edit plan" on public.readings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin delete plan" on public.readings for delete to authenticated
  using ((select public.is_admin()));

create policy "own entries" on public.entries for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_member()))
  with check (user_id = (select auth.uid()) and (select public.is_member()));

create policy "members read tents" on public.tents for select to authenticated using ((select public.is_member()));
create policy "admin manage tents" on public.tents for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "own posts read" on public.posts for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "own posts add" on public.posts for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_member()) and (entry_id is null or
    exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))));
create policy "own posts edit" on public.posts for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_member()))
  with check (user_id = (select auth.uid()) and (entry_id is null or
    exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid()))));
create policy "own or admin posts delete" on public.posts for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "own reactions" on public.reactions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select public.is_member()));
create policy "own reminder" on public.reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select public.is_member()));
create policy "own devices" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()));

create policy "own shares" on public.shares for all to authenticated
  using (exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid())))
  with check (exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid())));

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.is_member(), public.star_overview(date, date), public.admin_members(),
  public.admin_set_member(uuid, boolean, text, uuid), public.feed(timestamptz, uuid), public.save_push(text) to authenticated;
grant execute on function public.get_share(text) to anon, authenticated;
grant execute on function public.take_due_reminders() to service_role;

-- 4. 사진 저장소 -----------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg']);

create policy "own avatar read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 피드 사진은 비공개: 승인된 성도만 임시 주소로 볼 수 있음
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg']);

create policy "members see photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.is_member()));
create policy "own photo add" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select public.is_member()) and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own or admin photo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
