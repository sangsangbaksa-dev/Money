-- 학원용 보안 보강(2026-12-16): 004_academy.sql 검토 결과. 여러 번 돌려도 안전하게(idempotent) 썼어요.
-- 1) 행의 org_id는 바꿀 수 없게(학원 사이로 행을 옮기는 것 차단)
-- 2) 초대 코드: 만료일·사용 여부를 클라이언트가 못 바꾸게, 학원당 살아 있는 코드 수 제한
-- 3) 원장이 plan/created_by를, 강사가 자기 role/org_id를 못 바꾸게 열 단위 권한
-- 4) 반 담당 강사는 그 학원 소속만, graded_by/created_by는 서버가 채움
-- 5) security definer 함수 search_path를 빈 값으로, anon 권한 회수

-- ===== 1. org_id 불변 =====
create or replace function public.ac_keep_org() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.org_id is distinct from old.org_id then
    raise exception 'org_id cannot change';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['ac_members','ac_invites','ac_classes','ac_roster','ac_exams','ac_results'] loop
    execute format('drop trigger if exists ac_keep_org on public.%I', t);
    execute format('create trigger ac_keep_org before update on public.%I for each row execute function public.ac_keep_org()', t);
  end loop;
end $$;

-- 시험의 반, 결과의 시험·학생도 고정 (옮기면 결과와 명단이 다른 반을 가리키게 됨)
create or replace function public.ac_keep_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'ac_exams' and new.class_id is distinct from old.class_id then
    raise exception 'class_id cannot change';
  end if;
  if tg_table_name = 'ac_results' and (new.exam_id is distinct from old.exam_id or new.roster_id is distinct from old.roster_id) then
    raise exception 'exam_id/roster_id cannot change';
  end if;
  return new;
end $$;
drop trigger if exists ac_keep_links on public.ac_exams;
create trigger ac_keep_links before update on public.ac_exams for each row execute function public.ac_keep_links();
drop trigger if exists ac_keep_links on public.ac_results;
create trigger ac_keep_links before update on public.ac_results for each row execute function public.ac_keep_links();

-- ===== 2. 초대 코드 =====
-- 만든 사람·만료일·사용 여부는 서버가 정함. 학원당 쓰지 않은 유효 코드 20개까지(무차별 대입 표적 수 제한).
create or replace function public.ac_invite_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.expires_at := now() + interval '7 days';
    new.used_by := null;
    new.created_at := now();
  end if;
  if (select count(*) from public.ac_invites i
      where i.org_id = new.org_id and i.used_by is null and i.expires_at > now()) >= 20 then
    raise exception 'too many active invites';
  end if;
  return new;
end $$;
revoke all on function public.ac_invite_defaults() from public, anon, authenticated;
drop trigger if exists ac_invite_defaults on public.ac_invites;
create trigger ac_invite_defaults before insert on public.ac_invites for each row execute function public.ac_invite_defaults();

-- 원장도 코드를 고칠 수 없음(used_by를 비워 재사용, 만료일 연장 차단). 읽기·만들기·지우기만.
drop policy if exists "ac invites owner" on public.ac_invites;
drop policy if exists "ac invites owner read" on public.ac_invites;
drop policy if exists "ac invites owner add" on public.ac_invites;
drop policy if exists "ac invites owner delete" on public.ac_invites;
create policy "ac invites owner read" on public.ac_invites for select to authenticated
  using (public.ac_role(org_id) = 'owner');
create policy "ac invites owner add" on public.ac_invites for insert to authenticated
  with check (public.ac_role(org_id) = 'owner' and created_by = (select auth.uid()) and role = 'teacher');
create policy "ac invites owner delete" on public.ac_invites for delete to authenticated
  using (public.ac_role(org_id) = 'owner');
revoke update on public.ac_invites from authenticated;

-- ===== 3. 열 단위 권한 =====
-- 구성원은 자기 이름만 고침(role·org_id·user_id는 RPC로만). 구성원 추가도 RPC로만.
revoke insert, update on public.ac_members from authenticated;
grant update (name) on public.ac_members to authenticated;
drop policy if exists "ac members self name" on public.ac_members;
create policy "ac members self name" on public.ac_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and role = public.ac_role(org_id));

-- 원장은 학원 이름만 고침(plan·created_by는 결제/서버 쪽에서만)
revoke insert, update on public.ac_orgs from authenticated;
grant update (name) on public.ac_orgs to authenticated;

-- ===== 4. 담당 강사·작성자 =====
create or replace function public.ac_class_teacher_ok() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.teacher_id is not null and not exists (
    select 1 from public.ac_members m where m.org_id = new.org_id and m.user_id = new.teacher_id
  ) then
    raise exception 'teacher is not a member of this academy';
  end if;
  return new;
end $$;
revoke all on function public.ac_class_teacher_ok() from public, anon, authenticated;
drop trigger if exists ac_class_teacher_ok on public.ac_classes;
create trigger ac_class_teacher_ok before insert or update of teacher_id, org_id on public.ac_classes
  for each row execute function public.ac_class_teacher_ok();

create or replace function public.ac_stamp_actor() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'ac_results' then
    new.graded_by := auth.uid();
    new.updated_at := now();
  elsif tg_table_name = 'ac_exams' then
    if tg_op = 'INSERT' then new.created_by := auth.uid(); else new.created_by := old.created_by; end if;
  end if;
  return new;
end $$;
drop trigger if exists ac_stamp_actor on public.ac_results;
create trigger ac_stamp_actor before insert or update on public.ac_results for each row execute function public.ac_stamp_actor();
drop trigger if exists ac_stamp_actor on public.ac_exams;
create trigger ac_stamp_actor before insert or update on public.ac_exams for each row execute function public.ac_stamp_actor();

-- 시험 jsonb 크기 제한(저장소 남용 방지). 기존 행은 검사하지 않음(not valid).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ac_exams_json_size') then
    alter table public.ac_exams add constraint ac_exams_json_size
      check (pg_column_size(answers) < 4000 and pg_column_size(points) < 4000 and pg_column_size(tags) < 8000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ac_results_wrong_size') then
    alter table public.ac_results add constraint ac_results_wrong_size
      check (pg_column_size(wrong) < 4000) not valid;
  end if;
end $$;

-- ===== 5. 함수 search_path·권한 =====
alter function public.ac_role(uuid) set search_path = '';
alter function public.ac_class_ok(uuid, uuid) set search_path = '';
alter function public.ac_create_org(text, text) set search_path = '';
alter function public.ac_join(text, text) set search_path = '';
revoke all on function public.ac_role(uuid), public.ac_class_ok(uuid, uuid),
  public.ac_create_org(text, text), public.ac_join(text, text) from public, anon;
grant execute on function public.ac_role(uuid), public.ac_class_ok(uuid, uuid),
  public.ac_create_org(text, text), public.ac_join(text, text) to authenticated;
revoke all on function public.ac_keep_org(), public.ac_keep_links(), public.ac_stamp_actor() from public, anon, authenticated;

-- 로그인 안 한 요청은 학원 테이블에 아예 손대지 못하게(RLS와 별개로 이중 차단)
revoke all on public.ac_orgs, public.ac_members, public.ac_invites, public.ac_classes,
  public.ac_roster, public.ac_exams, public.ac_results from anon;
