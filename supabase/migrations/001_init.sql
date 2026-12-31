-- EMBRACE DAILY BIBLE: DB 구조와 보안 규칙
-- DEV, PROD 프로젝트 각각의 SQL Editor에서 한 번씩 실행하세요.

-- 1. 테이블 ---------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  avatar_path  text check (avatar_path is null or avatar_path like id::text || '/%'),
  role         text not null default 'member' check (role in ('member', 'admin')),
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
  visible_to_admin boolean not null default false,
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

-- 2. 함수 -----------------------------------------------------------------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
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

-- 관리자: 회원별 완료 날짜 (묵상 글은 포함하지 않음)
create function public.admin_overview(p_from date, p_to date)
returns table (id uuid, display_name text, avatar_path text, role text,
               joined timestamptz, days date[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select p.id, p.display_name, p.avatar_path, p.role, p.created_at,
           coalesce(array_agg(e.day order by e.day) filter (where e.day is not null), '{}')
    from public.profiles p
    left join public.entries e
      on e.user_id = p.id and e.completed_at is not null and e.day between p_from and p_to
    group by p.id order by p.display_name;
end $$;

-- 관리자: 본인이 공개한 묵상 글만
create function public.admin_notes(p_from date, p_to date)
returns table (day date, display_name text, avatar_path text, note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
    select e.day, p.display_name, p.avatar_path, e.note
    from public.entries e join public.profiles p on p.id = e.user_id
    where e.visible_to_admin and e.note <> '' and e.day between p_from and p_to
    order by e.day desc, p.display_name limit 500;
end $$;

-- 3. 권한 -----------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.readings enable row level security;
alter table public.entries  enable row level security;
alter table public.shares   enable row level security;

revoke all on public.profiles, public.readings, public.entries, public.shares from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path) on public.profiles to authenticated; -- role은 앱에서 바꿀 수 없음
grant select, insert, update, delete on public.readings to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, insert, update, delete on public.shares to authenticated;

create policy "own profile read" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members read plan" on public.readings for select to authenticated using (true);
create policy "admin add plan" on public.readings for insert to authenticated
  with check ((select public.is_admin()));
create policy "admin edit plan" on public.readings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin delete plan" on public.readings for delete to authenticated
  using ((select public.is_admin()));

create policy "own entries" on public.entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own shares" on public.shares for all to authenticated
  using (exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid())))
  with check (exists (select 1 from public.entries e where e.id = entry_id and e.user_id = (select auth.uid())));

revoke execute on function public.is_admin(), public.get_share(text), public.admin_overview(date, date),
  public.admin_notes(date, date), public.handle_new_user(), public.touch_entry() from public, anon, authenticated;
grant execute on function public.is_admin(), public.admin_overview(date, date), public.admin_notes(date, date) to authenticated;
grant execute on function public.get_share(text) to anon, authenticated;

-- 4. 프로필 사진 저장소 -----------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg']);

create policy "own avatar read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
