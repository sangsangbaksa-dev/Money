-- 학원 초대 코드도 스터디방처럼 10분에 10번까지만 틀릴 수 있게 막아요. 코드를 무작정 대입하는 걸 막으려는 거예요.
-- 틀린 코드면 예외 대신 null을 돌려줘요. 예외를 내면 시도 기록까지 되돌려져서 제한이 안 먹어요.
-- 001의 is_pro, handle_new_user는 밖에서 마음대로 못 부르게 실행 권한을 걷어내요(is_pro는 로그인한 사람만 남겨요).

-- 틀린 학원 코드 시도 기록(사람마다 10분 10번 한도). 함수만 써요.
create table if not exists public.ac_join_tries (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists ac_join_tries_user on public.ac_join_tries(user_id, at);
alter table public.ac_join_tries enable row level security;
revoke all on public.ac_join_tries from anon, authenticated;

-- 강사 초대 코드로 들어가기. 코드가 틀리거나 이미 썼거나 기한이 지났으면 null을 돌려줘요.
create or replace function public.ac_join(p_code text, p_my_name text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.ac_invites; me uuid := auth.uid();
begin
  if me is null then raise exception 'login required'; end if;
  if (select count(*) from public.ac_join_tries where user_id = me and at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many tries';
  end if;
  select * into inv from public.ac_invites where code = upper(trim(p_code)) for update;
  if inv.code is null or inv.used_by is not null or inv.expires_at < now() then
    delete from public.ac_join_tries where user_id = me and at < now() - interval '1 day';
    insert into public.ac_join_tries(user_id) values (me);
    return null;
  end if;
  insert into public.ac_members(org_id, user_id, role, name) values (inv.org_id, me, inv.role, left(coalesce(p_my_name, ''), 40))
    on conflict (org_id, user_id) do nothing;
  update public.ac_invites set used_by = me where code = inv.code;
  return inv.org_id;
end $$;
revoke all on function public.ac_join(text, text) from public, anon;
grant execute on function public.ac_join(text, text) to authenticated;

-- is_pro는 RLS 정책과 api/ai.js(로그인 토큰)에서 쓰니 authenticated만 남겨요.
revoke execute on function public.is_pro() from public, anon;
grant execute on function public.is_pro() to authenticated;
-- handle_new_user는 가입 트리거로만 돌아서 아무도 직접 부를 필요가 없어요.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
