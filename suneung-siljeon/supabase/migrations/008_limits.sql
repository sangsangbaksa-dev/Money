-- 저장량 한도와 초대 코드 규칙(2026-12-23). 여러 번 돌려도 안전하게(idempotent) 썼어요. 001~007을 먼저 실행한 DB에 써요.
-- 1) 계정마다 저장할 수 있는 줄 수와 크기
-- 2) 스터디방 닉네임은 공백까지 더해 12자
-- 3) 학원 초대 코드는 쓴 때(used_at)를 적어 한 번만
-- 4) 스터디방에서 내보내면 초대 코드도 새로 바뀜

-- ===== 1. 계정마다 저장 한도 =====
-- 정상 사용의 가장 큰 값보다 넉넉해요. 앱은 모든 데이터를 브라우저 저장 공간(약 500만 자)에 함께 두니 한 사람 데이터는 그 안이에요.
--  * records: 한 줄이 시험 1회(1~2KB). 하루 5회씩 3년이면 약 5,500줄 → 20,000줄, 20MB까지
--  * user_data: 한 줄이 저장 키 하나(약 100개에 시험별 정답 키) → 1,000줄, 20MB까지
-- 한 번에 여러 줄을 올려도 문장마다 한 번만 세요. 이미 한도를 넘은 계정도 읽기·지우기·줄이기는 할 수 있어요.
create or replace function public.md_storage_over(t text, u uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n bigint; b bigint; max_n bigint; max_b bigint := 20000000;
begin
  -- 같은 계정이 동시에 올려도 차례로 세요
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('md_storage:' || u::text, 0));
  if t = 'records' then
    max_n := 20000;
    select count(*), coalesce(sum(pg_catalog.pg_column_size(r.data)), 0) into n, b from public.records r where r.user_id = u;
  else
    max_n := 1000;
    select count(*), coalesce(sum(pg_catalog.pg_column_size(d.value)), 0) into n, b from public.user_data d where d.user_id = u;
  end if;
  return n > max_n or b > max_b;
end $$;

create or replace function public.md_storage_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  for u in select distinct x.user_id from new_rows x loop
    if public.md_storage_over(tg_table_name::text, u) then raise exception 'storage limit'; end if;
  end loop;
  return null;
end $$;

-- 고칠 때는 한도를 넘은 계정이 더 크게 바꾸는 것만 막아요(원문 길이로 견줘요)
create or replace function public.md_storage_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u uuid; a bigint; b bigint;
begin
  for u in select distinct x.user_id from new_rows x loop
    if public.md_storage_over(tg_table_name::text, u) then
      if tg_table_name = 'records' then
        select coalesce(sum(octet_length(x.data::text)), 0) into a from old_rows x where x.user_id = u;
        select coalesce(sum(octet_length(x.data::text)), 0) into b from new_rows x where x.user_id = u;
      else
        select coalesce(sum(octet_length(x.value::text)), 0) into a from old_rows x where x.user_id = u;
        select coalesce(sum(octet_length(x.value::text)), 0) into b from new_rows x where x.user_id = u;
      end if;
      if b > a then raise exception 'storage limit'; end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.md_storage_over(text, uuid), public.md_storage_insert(), public.md_storage_update() from public, anon, authenticated;

drop trigger if exists md_storage_insert on public.records;
create trigger md_storage_insert after insert on public.records
  referencing new table as new_rows for each statement execute function public.md_storage_insert();
drop trigger if exists md_storage_update on public.records;
create trigger md_storage_update after update on public.records
  referencing old table as old_rows new table as new_rows for each statement execute function public.md_storage_update();
drop trigger if exists md_storage_insert on public.user_data;
create trigger md_storage_insert after insert on public.user_data
  referencing new table as new_rows for each statement execute function public.md_storage_insert();
drop trigger if exists md_storage_update on public.user_data;
create trigger md_storage_update after update on public.user_data
  referencing old table as old_rows new table as new_rows for each statement execute function public.md_storage_update();

-- ===== 2. 스터디방 닉네임 길이 =====
-- 006은 앞뒤 공백을 뺀 길이만 봤어요. 이미 있는 닉네임은 공백만 정리하고, 이제 전체 길이가 12자까지예요.
update public.sr_members set nick = btrim(nick) where char_length(nick) > 12;
alter table public.sr_members drop constraint if exists sr_members_nick_len;
alter table public.sr_members add constraint sr_members_nick_len check (char_length(nick) <= 12);

-- ===== 3. 학원 초대 코드는 한 번만 =====
-- 쓴 사람(used_by)은 계정이 없어지면 비워지니, 썼는지는 used_at으로 봐요.
alter table public.ac_invites add column if not exists used_at timestamptz;
update public.ac_invites set used_at = created_at where used_by is not null and used_at is null;

create or replace function public.ac_invite_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.expires_at := now() + interval '7 days';
    new.used_by := null;
    new.used_at := null;
    new.created_at := now();
  end if;
  if (select count(*) from public.ac_invites i
      where i.org_id = new.org_id and i.used_at is null and i.used_by is null and i.expires_at > now()) >= 20 then
    raise exception 'too many active invites';
  end if;
  return new;
end $$;
revoke all on function public.ac_invite_defaults() from public, anon, authenticated;

-- 007과 같고, 쓴 때를 적는 것만 더했어요. 쓴 코드는 기한도 끝난 것으로 적어서 화면의 "쓸 수 있는 코드" 목록에서 빠져요.
create or replace function public.ac_join(p_code text, p_my_name text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.ac_invites; me uuid := auth.uid();
begin
  if me is null then raise exception 'login required'; end if;
  if (select count(*) from public.ac_join_tries where user_id = me and at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many tries';
  end if;
  select * into inv from public.ac_invites where code = upper(trim(p_code)) for update;
  if inv.code is null or inv.used_at is not null or inv.used_by is not null or inv.expires_at < now() then
    delete from public.ac_join_tries where user_id = me and at < now() - interval '1 day';
    insert into public.ac_join_tries(user_id) values (me);
    return null;
  end if;
  insert into public.ac_members(org_id, user_id, role, name) values (inv.org_id, me, inv.role, left(coalesce(p_my_name, ''), 40))
    on conflict (org_id, user_id) do nothing;
  update public.ac_invites set used_by = me, used_at = now(), expires_at = least(expires_at, now()) where code = inv.code;
  return inv.org_id;
end $$;
revoke all on function public.ac_join(text, text) from public, anon;
grant execute on function public.ac_join(text, text) to authenticated;

-- ===== 4. 내보내면 방 코드도 바뀜 =====
create or replace function public.sr_kick(p_room uuid, p_mid text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sr_owner(p_room) then raise exception 'owner only'; end if;
  delete from public.sr_members
  where room_id = p_room and user_id <> (select auth.uid()) and md5(room_id::text || ':' || user_id::text) = p_mid;
  if found then perform public.sr_new_code(p_room); end if;
end $$;
revoke all on function public.sr_kick(uuid, text) from public, anon;
grant execute on function public.sr_kick(uuid, text) to authenticated;
