-- 무료 시범 운영의 서버 공통 호출 한도. 네트워크 요청에 앞서 한 건씩 예약한다.
-- 사용자 이용 횟수와 별개다. 응답이 끊겨도 제공자가 이미 처리했을 수 있어 예약은 환급하지 않는다.
create schema md_ai_meter;
revoke all on schema md_ai_meter from public, anon, authenticated;
grant usage on schema md_ai_meter to authenticated;

-- 하루 한 행만 쓴다. 날짜가 바뀐 뒤 첫 예약 때 식별용 난수와 집계를 함께 교체한다.
create table md_ai_meter.pool (
  singleton boolean primary key default true check (singleton),
  kst_day date not null,
  nonce uuid not null default pg_catalog.gen_random_uuid(),
  first_calls smallint not null default 0 check (first_calls between 0 and 60),
  extra_calls smallint not null default 0 check (extra_calls between 0 and 60),
  counts jsonb not null default '{}'::jsonb check (pg_catalog.jsonb_typeof(counts) = 'object')
);
alter table md_ai_meter.pool enable row level security;
revoke all on table md_ai_meter.pool from public, anon, authenticated;
insert into md_ai_meter.pool (kst_day) values ((pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date);

create function md_ai_meter.take_slot(request_day date, is_extra boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  snapshot md_ai_meter.pool%rowtype;
  today_kst date;
  tag text;
  first_tries integer;
  extra_tries integer;
  per_person integer;
begin
  if actor is null or request_day is null or is_extra is null then return 'invalid'; end if;

  -- 같은 행을 먼저 잠가서 여러 서버가 마지막 자리를 동시에 쓰지 못하게 한다.
  select p.* into strict snapshot from md_ai_meter.pool p where p.singleton for update;
  today_kst := (pg_catalog.clock_timestamp() at time zone 'Asia/Seoul')::date;
  if request_day <> today_kst or snapshot.kst_day > today_kst then return 'date'; end if;
  if snapshot.kst_day < today_kst then
    snapshot.kst_day := today_kst;
    snapshot.nonce := pg_catalog.gen_random_uuid();
    snapshot.first_calls := 0;
    snapshot.extra_calls := 0;
    snapshot.counts := '{}'::jsonb;
  end if;
  if (is_extra and snapshot.extra_calls >= 60) or
     (not is_extra and snapshot.first_calls >= 60) then return 'all'; end if;

  -- 원본 계정 ID, 질문, 파일, 응답, IP는 저장하지 않는다.
  tag := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
      snapshot.nonce::text || ':' || actor::text, 'UTF8')), 'hex');
  first_tries := coalesce((snapshot.counts -> tag ->> 0)::integer,0);
  extra_tries := coalesce((snapshot.counts -> tag ->> 1)::integer,0);
  -- 개인별 성공 한도 대신 서버의 실패 포함 시도 상한(일반 10회 × 3)을 사용한다.
  per_person := case when public.is_pro() then 120 else 30 end;
  if is_extra then
    if first_tries = 0 then return 'invalid'; end if;
    if extra_tries >= per_person then return 'fail'; end if;
    extra_tries := extra_tries + 1;
    snapshot.extra_calls := snapshot.extra_calls + 1;
  else
    if first_tries >= per_person then return 'fail'; end if;
    first_tries := first_tries + 1;
    snapshot.first_calls := snapshot.first_calls + 1;
  end if;
  update md_ai_meter.pool set
    kst_day = snapshot.kst_day, nonce = snapshot.nonce,
    first_calls = snapshot.first_calls, extra_calls = snapshot.extra_calls,
    counts = pg_catalog.jsonb_set(snapshot.counts, array[tag], pg_catalog.jsonb_build_array(first_tries,extra_tries),true)
    where singleton;
  return 'ok';
end;
$$;
revoke all on function md_ai_meter.take_slot(date,boolean) from public, anon, authenticated;
grant execute on function md_ai_meter.take_slot(date,boolean) to authenticated;

-- PostgREST에는 허용 여부만 반환하는 호출자 권한 함수 한 개만 둔다.
create function public.md_ai_reserve(request_day date, is_extra boolean) returns text
language sql volatile security invoker set search_path = ''
as $$
  select md_ai_meter.take_slot(request_day, is_extra);
$$;
revoke all on function public.md_ai_reserve(date,boolean) from public, anon, authenticated;
grant execute on function public.md_ai_reserve(date,boolean) to authenticated;
