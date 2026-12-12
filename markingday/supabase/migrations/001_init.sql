-- 마킹데이: 계정, 구독 상태, 기록 동기화

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  pro_until timestamptz,
  stripe_customer text unique,
  stripe_subscription text,
  created_at timestamptz not null default now()
);

create table public.records (
  id text not null,
  user_id uuid not null references auth.users on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.user_data (
  user_id uuid not null references auth.users on delete cascade,
  key text not null check (key in ('notes', 'goals', 'dday', 'noiseLv')),
  value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- 가입하면 profiles 행 자동 생성
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_pro() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.plan = 'pro' and (p.pro_until is null or p.pro_until > now()));
$$;

alter table public.profiles enable row level security;
alter table public.records enable row level security;
alter table public.user_data enable row level security;

-- 구독 상태는 본인이 읽기만. 쓰기는 결제 웹훅(service role)만.
create policy "own profile read" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

-- 클라우드 동기화는 Pro 전용
create policy "pro records" on public.records for all to authenticated
  using ((select auth.uid()) = user_id and public.is_pro())
  with check ((select auth.uid()) = user_id and public.is_pro());
create policy "pro user_data" on public.user_data for all to authenticated
  using ((select auth.uid()) = user_id and public.is_pro())
  with check ((select auth.uid()) = user_id and public.is_pro());
