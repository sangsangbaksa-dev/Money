-- 계정 방식(2026-12-16): 로그인한 사람의 데이터는 모두 계정에 저장해요.
-- 클라이언트(js/lib/account.js isSyncKey)가 기기 전용 키를 빼고 올리니, 서버는 키 이름 형식과 크기만 막아요.
-- RLS: 001의 Pro 전용 정책은 운영 DB에서 이미 "own records"/"own user_data"(본인 행만)로 바뀌어 있어요. 새로 만들 때는 아래를 써요.
alter table public.user_data drop constraint if exists user_data_key_check;
alter table public.user_data add constraint user_data_key_check check (key ~ '^[A-Za-z0-9_.-]{1,48}$');
alter table public.user_data drop constraint if exists user_data_value_size;
alter table public.user_data add constraint user_data_value_size check (pg_column_size(value) <= 1000000);
alter table public.records drop constraint if exists records_data_size;
alter table public.records add constraint records_data_size check (pg_column_size(data) <= 200000);
alter table public.records drop constraint if exists records_id_len;
alter table public.records add constraint records_id_len check (char_length(id) between 1 and 64);

drop policy if exists "pro records" on public.records;
drop policy if exists "pro user_data" on public.user_data;
drop policy if exists "own records" on public.records;
drop policy if exists "own user_data" on public.user_data;
create policy "own records" on public.records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own user_data" on public.user_data for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
