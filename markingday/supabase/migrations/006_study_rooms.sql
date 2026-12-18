-- 스터디방(2026-12-18, 이슈 #29): 초대 코드로 최대 20명, 오늘·이번 주 공부 시간 순위.
-- 여러 번 돌려도 안전하게(idempotent) 썼어요.
-- 보호 규칙
--  * 방은 그 방 사람만 읽어요(sr_in). 다른 방은 이름·코드조차 안 보여요.
--  * 방 사람 목록(sr_members)·하루 공부 시간(sr_daily) 표는 본인 줄만 읽어요.
--    순위표는 sr_board 함수로만 받아요. user_id 대신 방마다 다른 표시(mid)만 돌려줘요.
--    내보내기도 그 표시로 sr_kick 함수가 해요(방장만).
--  * 초대 코드는 무작위 8바이트(40비트), 틀린 코드는 사람마다 10분에 10번까지만 받아요.
--  * 방 만들기·들어가기·코드 바꾸기는 함수로만 해요. 표에 직접 넣거나 다른 방으로 옮길 수 없어요.
--  * 순위에 보이는 이름은 방마다 정하는 닉네임(1~12자)뿐이에요. 실명·학교 칸은 없어요.
--  * 참가비·환급·결제 칸은 없어요(Waldo 승인 전 금지). 붙인다면 별도 표로 따로 만들어요.

create table if not exists public.sr_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 30),
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  owner uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.sr_members (
  room_id uuid not null references public.sr_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nick text not null check (char_length(btrim(nick)) between 1 and 12),
  badges int not null default 0 check (badges between 0 and 999),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists sr_members_user on public.sr_members(user_id);
-- 틀린 초대 코드 시도 기록(사람마다 10분 10번 한도). 함수만 써요.
create table if not exists public.sr_join_tries (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists sr_join_tries_user on public.sr_join_tries(user_id, at);
alter table public.sr_join_tries enable row level security;
revoke all on public.sr_join_tries from anon, authenticated;
-- 하루 공부 시간(초). 날짜는 사용자 기기 날짜(한국 시간) 기준이에요.
create table if not exists public.sr_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  sec int not null default 0 check (sec between 0 and 86400),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- ===== 확인 함수 (RLS 안에서 다시 RLS를 타지 않게 security definer) =====
create or replace function public.sr_in(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sr_members m where m.room_id = r and m.user_id = (select auth.uid()))
$$;
create or replace function public.sr_mate(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sr_members a join public.sr_members b on a.room_id = b.room_id
    where a.user_id = (select auth.uid()) and b.user_id = u
  )
$$;
create or replace function public.sr_owner(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sr_rooms k where k.id = r and k.owner = (select auth.uid()))
$$;
revoke all on function public.sr_in(uuid), public.sr_mate(uuid), public.sr_owner(uuid) from public, anon;
grant execute on function public.sr_in(uuid), public.sr_mate(uuid), public.sr_owner(uuid) to authenticated;

-- 헷갈리는 글자(0,O,1,I) 없는 32글자로 8자 코드. 무작위 8바이트를 한 글자씩 써요(256은 32로 나눠떨어져 고르게 나와요).
create extension if not exists pgcrypto with schema extensions;
create or replace function public.sr_code() returns text
language plpgsql volatile set search_path = '' as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(8); c text := ''; i int;
begin
  for i in 0..7 loop c := c || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
  return c;
end $$;
revoke all on function public.sr_code() from public, anon, authenticated;

-- ===== 방 만들기 · 들어가기 · 코드 바꾸기 =====
-- 한 사람은 방 5개까지, 한 방은 20명까지.
create or replace function public.sr_create(p_name text, p_nick text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); rid uuid; k text; n int := 0;
begin
  if me is null then raise exception 'login required'; end if;
  if (select count(*) from public.sr_members where user_id = me) >= 5 then raise exception 'too many rooms'; end if;
  if char_length(btrim(coalesce(p_nick, ''))) not between 1 and 12 then raise exception 'bad nick'; end if;
  loop
    k := public.sr_code(); n := n + 1;
    exit when not exists (select 1 from public.sr_rooms where code = k);
    if n > 5 then raise exception 'code retry'; end if;
  end loop;
  insert into public.sr_rooms(name, code, owner) values (left(btrim(coalesce(p_name, '')), 30), k, me) returning id into rid;
  insert into public.sr_members(room_id, user_id, nick) values (rid, me, btrim(p_nick));
  return rid;
end $$;

-- 틀린 코드면 null을 돌려줘요(예외를 내면 시도 기록까지 되돌려져서). 앱이 null을 "코드가 맞지 않아요"로 보여 줘요.
create or replace function public.sr_join(p_code text, p_nick text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); rm public.sr_rooms;
begin
  if me is null then raise exception 'login required'; end if;
  if char_length(btrim(coalesce(p_nick, ''))) not between 1 and 12 then raise exception 'bad nick'; end if;
  if (select count(*) from public.sr_join_tries where user_id = me and at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many tries';
  end if;
  select * into rm from public.sr_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if rm.id is null then
    delete from public.sr_join_tries where user_id = me and at < now() - interval '1 day';
    insert into public.sr_join_tries(user_id) values (me);
    return null;
  end if;
  if exists (select 1 from public.sr_members where room_id = rm.id and user_id = me) then return rm.id; end if;
  if (select count(*) from public.sr_members where user_id = me) >= 5 then raise exception 'too many rooms'; end if;
  if (select count(*) from public.sr_members where room_id = rm.id) >= 20 then raise exception 'room full'; end if;
  insert into public.sr_members(room_id, user_id, nick) values (rm.id, me, btrim(p_nick));
  return rm.id;
end $$;

-- 방장이 코드를 새로 바꾸면 예전 코드로는 더 못 들어와요(코드가 퍼졌을 때).
create or replace function public.sr_new_code(p_room uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare k text; n int := 0;
begin
  if not public.sr_owner(p_room) then raise exception 'owner only'; end if;
  loop
    k := public.sr_code(); n := n + 1;
    exit when not exists (select 1 from public.sr_rooms where code = k);
    if n > 5 then raise exception 'code retry'; end if;
  end loop;
  update public.sr_rooms set code = k where id = p_room;
  return k;
end $$;
revoke all on function public.sr_create(text, text), public.sr_join(text, text), public.sr_new_code(uuid) from public, anon;
grant execute on function public.sr_create(text, text), public.sr_join(text, text), public.sr_new_code(uuid) to authenticated;

-- 마지막 사람이 나가면 방을 지우고, 방장이 나가면 가장 먼저 들어온 사람이 방장이 돼요.
create or replace function public.sr_after_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare nxt uuid;
begin
  select user_id into nxt from public.sr_members where room_id = old.room_id order by joined_at limit 1;
  if nxt is null then
    delete from public.sr_rooms where id = old.room_id;
  else
    update public.sr_rooms set owner = nxt where id = old.room_id and (owner is null or owner = old.user_id);
  end if;
  return null;
end $$;
drop trigger if exists sr_after_leave on public.sr_members;
create trigger sr_after_leave after delete on public.sr_members for each row execute function public.sr_after_leave();

-- ===== RLS =====
alter table public.sr_rooms enable row level security;
alter table public.sr_members enable row level security;
alter table public.sr_daily enable row level security;

drop policy if exists "sr rooms read" on public.sr_rooms;
create policy "sr rooms read" on public.sr_rooms for select to authenticated using (public.sr_in(id));
drop policy if exists "sr rooms owner rename" on public.sr_rooms;
create policy "sr rooms owner rename" on public.sr_rooms for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- 표로는 본인 줄만 읽어요. 같은 방 사람은 sr_board로만 봐요(user_id·joined_at 안 보이게).
drop policy if exists "sr members read" on public.sr_members;
create policy "sr members read" on public.sr_members for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "sr members self edit" on public.sr_members;
create policy "sr members self edit" on public.sr_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- 나가기는 본인. 내보내기는 sr_kick 함수로(방장만).
drop policy if exists "sr members leave" on public.sr_members;
create policy "sr members leave" on public.sr_members for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "sr daily read" on public.sr_daily;
create policy "sr daily read" on public.sr_daily for select to authenticated
  using (user_id = (select auth.uid()));
-- 본인 것만, 최근 9일~내일 사이 날짜만 쓸 수 있어요(오래된 날을 고쳐 순위를 바꾸지 못하게).
drop policy if exists "sr daily write" on public.sr_daily;
create policy "sr daily write" on public.sr_daily for insert to authenticated
  with check (user_id = (select auth.uid()) and day between current_date - 9 and current_date + 1);
drop policy if exists "sr daily update" on public.sr_daily;
create policy "sr daily update" on public.sr_daily for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and day between current_date - 9 and current_date + 1);
drop policy if exists "sr daily delete" on public.sr_daily;
create policy "sr daily delete" on public.sr_daily for delete to authenticated using (user_id = (select auth.uid()));

-- ===== 열 단위 권한 =====
-- 방·사람 행은 함수로만 만들어요. 고칠 수 있는 칸은 방 이름(방장), 내 닉네임·배지 수뿐이에요.
-- (room_id·user_id·owner·code를 못 바꾸게 해서 다른 방으로 옮기거나 20명 제한을 넘지 못해요)
revoke all on public.sr_rooms, public.sr_members, public.sr_daily from anon;
revoke insert, update, delete on public.sr_rooms from authenticated;
grant select on public.sr_rooms to authenticated;
grant update (name) on public.sr_rooms to authenticated;
revoke insert, update on public.sr_members from authenticated;
grant select, delete on public.sr_members to authenticated;
grant update (nick, badges) on public.sr_members to authenticated;
-- sr_daily는 upsert(같은 날이면 덮어쓰기)를 써서 모든 칸 update 권한이 필요해요. 남의 user_id로 바꾸는 건 정책의 with check가 막아요.
grant select, insert, update, delete on public.sr_daily to authenticated;

-- ===== 순위표 · 내보내기 =====
-- 방 사람마다 mid(방 id와 user_id로 만든 표시, 방마다 달라요)만 돌려줘요. user_id·joined_at은 안 보여요.
-- 기간은 최근 14일 안에서만, 같은 방 사람 것만 더해요.
create or replace function public.sr_board(p_room uuid, p_from date, p_day date)
returns table (mid text, nick text, badges int, today int, week int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select md5(m.room_id::text || ':' || m.user_id::text), m.nick, m.badges,
    coalesce(sum(d.sec) filter (where d.day = p_day), 0)::int,
    coalesce(sum(d.sec), 0)::int,
    m.user_id = (select auth.uid())
  from public.sr_members m
  left join public.sr_daily d on d.user_id = m.user_id
    and d.day between greatest(p_from, current_date - 14) and p_day
  where m.room_id = p_room and public.sr_in(p_room)
  group by m.room_id, m.user_id, m.nick, m.badges, m.joined_at
  order by m.joined_at
$$;
create or replace function public.sr_kick(p_room uuid, p_mid text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sr_owner(p_room) then raise exception 'owner only'; end if;
  delete from public.sr_members
  where room_id = p_room and user_id <> (select auth.uid()) and md5(room_id::text || ':' || user_id::text) = p_mid;
end $$;
revoke all on function public.sr_board(uuid, date, date), public.sr_kick(uuid, text) from public, anon;
grant execute on function public.sr_board(uuid, date, date), public.sr_kick(uuid, text) to authenticated;
