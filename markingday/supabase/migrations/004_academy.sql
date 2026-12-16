-- 학원용 1단계(2026-12-16): 학원·강사·반·학생 명단·시험·결과.
-- 모든 행은 org_id를 갖고, 이 계정이 그 학원 소속인지 보는 함수로 막아요. 학원끼리 데이터가 섞이지 않아요.
-- 원장(owner)은 학원 전체, 강사(teacher)는 자기가 맡은 반만 봐요.
create table if not exists public.ac_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  plan text not null default 'free',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.ac_members (
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','teacher')),
  name text not null default '' check (char_length(name) <= 40),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists ac_members_user on public.ac_members(user_id);
create table if not exists public.ac_invites (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  role text not null default 'teacher' check (role = 'teacher'),
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.ac_classes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  grade text not null default '' check (char_length(grade) <= 20),
  teacher_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ac_classes_org on public.ac_classes(org_id);
create table if not exists public.ac_roster (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  class_id uuid not null references public.ac_classes(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  grade text not null default '' check (char_length(grade) <= 20),
  parent_contact text not null default '' check (char_length(parent_contact) <= 60),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ac_roster_class on public.ac_roster(class_id);
create table if not exists public.ac_exams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  class_id uuid not null references public.ac_classes(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  subject text not null default '' check (char_length(subject) <= 20),
  n int not null check (n between 1 and 100),
  choices int not null default 5 check (choices between 2 and 5),
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  points jsonb not null default '[]'::jsonb check (jsonb_typeof(points) = 'array'),
  tags jsonb not null default '[]'::jsonb check (jsonb_typeof(tags) = 'array'),
  exam_date date not null default current_date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ac_exams_class on public.ac_exams(class_id);
create table if not exists public.ac_results (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.ac_orgs(id) on delete cascade,
  exam_id uuid not null references public.ac_exams(id) on delete cascade,
  roster_id uuid not null references public.ac_roster(id) on delete cascade,
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array' and pg_column_size(answers) < 4000),
  score numeric not null default 0,
  max numeric not null default 0,
  wrong jsonb not null default '[]'::jsonb check (jsonb_typeof(wrong) = 'array'),
  graded_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (exam_id, roster_id)
);
create index if not exists ac_results_exam on public.ac_results(exam_id);

-- 권한 확인 함수 (RLS 안에서 다시 RLS를 타지 않게 security definer)
create or replace function public.ac_role(o uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.ac_members where org_id = o and user_id = (select auth.uid())
$$;
create or replace function public.ac_class_ok(c uuid, o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ac_classes k join public.ac_members m on m.org_id = k.org_id and m.user_id = (select auth.uid())
    where k.id = c and k.org_id = o and (m.role = 'owner' or k.teacher_id = (select auth.uid()))
  )
$$;
revoke all on function public.ac_role(uuid), public.ac_class_ok(uuid, uuid) from public, anon;
grant execute on function public.ac_role(uuid), public.ac_class_ok(uuid, uuid) to authenticated;

-- 학원 만들기: 학원과 원장 자리를 한 번에
create or replace function public.ac_create_org(p_name text, p_my_name text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare oid uuid; me uuid := auth.uid();
begin
  if me is null then raise exception 'login required'; end if;
  if (select count(*) from public.ac_members where user_id = me and role = 'owner') >= 3 then raise exception 'too many academies'; end if;
  insert into public.ac_orgs(name, created_by) values (trim(p_name), me) returning id into oid;
  insert into public.ac_members(org_id, user_id, role, name) values (oid, me, 'owner', left(coalesce(p_my_name, ''), 40));
  return oid;
end $$;
-- 강사 초대 코드로 들어가기
create or replace function public.ac_join(p_code text, p_my_name text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare inv public.ac_invites; me uuid := auth.uid();
begin
  if me is null then raise exception 'login required'; end if;
  select * into inv from public.ac_invites where code = upper(trim(p_code)) for update;
  if inv.code is null or inv.used_by is not null or inv.expires_at < now() then raise exception 'invalid code'; end if;
  insert into public.ac_members(org_id, user_id, role, name) values (inv.org_id, me, inv.role, left(coalesce(p_my_name, ''), 40))
    on conflict (org_id, user_id) do nothing;
  update public.ac_invites set used_by = me where code = inv.code;
  return inv.org_id;
end $$;
revoke all on function public.ac_create_org(text, text), public.ac_join(text, text) from public, anon;
grant execute on function public.ac_create_org(text, text), public.ac_join(text, text) to authenticated;

alter table public.ac_orgs enable row level security;
alter table public.ac_members enable row level security;
alter table public.ac_invites enable row level security;
alter table public.ac_classes enable row level security;
alter table public.ac_roster enable row level security;
alter table public.ac_exams enable row level security;
alter table public.ac_results enable row level security;

create policy "ac orgs read" on public.ac_orgs for select to authenticated using (public.ac_role(id) is not null);
create policy "ac orgs owner edit" on public.ac_orgs for update to authenticated using (public.ac_role(id) = 'owner') with check (public.ac_role(id) = 'owner');
create policy "ac orgs owner delete" on public.ac_orgs for delete to authenticated using (public.ac_role(id) = 'owner');

create policy "ac members read" on public.ac_members for select to authenticated using (public.ac_role(org_id) is not null);
create policy "ac members owner remove" on public.ac_members for delete to authenticated
  using (public.ac_role(org_id) = 'owner' and user_id <> (select auth.uid()));
create policy "ac members self name" on public.ac_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and role = public.ac_role(org_id));

create policy "ac invites owner" on public.ac_invites for all to authenticated
  using (public.ac_role(org_id) = 'owner') with check (public.ac_role(org_id) = 'owner' and created_by = (select auth.uid()));

create policy "ac classes read" on public.ac_classes for select to authenticated
  using (public.ac_role(org_id) = 'owner' or (public.ac_role(org_id) = 'teacher' and teacher_id = (select auth.uid())));
create policy "ac classes add" on public.ac_classes for insert to authenticated
  with check (public.ac_role(org_id) = 'owner' or (public.ac_role(org_id) = 'teacher' and teacher_id = (select auth.uid())));
create policy "ac classes edit" on public.ac_classes for update to authenticated
  using (public.ac_class_ok(id, org_id))
  with check (public.ac_role(org_id) = 'owner' or (public.ac_role(org_id) = 'teacher' and teacher_id = (select auth.uid())));
create policy "ac classes delete" on public.ac_classes for delete to authenticated using (public.ac_class_ok(id, org_id));

create policy "ac roster" on public.ac_roster for all to authenticated
  using (public.ac_class_ok(class_id, org_id)) with check (public.ac_class_ok(class_id, org_id));
create policy "ac exams" on public.ac_exams for all to authenticated
  using (public.ac_class_ok(class_id, org_id)) with check (public.ac_class_ok(class_id, org_id));
create policy "ac results" on public.ac_results for all to authenticated
  using (exists (select 1 from public.ac_exams e where e.id = exam_id and e.org_id = ac_results.org_id and public.ac_class_ok(e.class_id, e.org_id)))
  with check (
    exists (select 1 from public.ac_exams e where e.id = exam_id and e.org_id = ac_results.org_id and public.ac_class_ok(e.class_id, e.org_id))
    and exists (select 1 from public.ac_roster r join public.ac_exams e on e.id = exam_id where r.id = roster_id and r.class_id = e.class_id)
  );
