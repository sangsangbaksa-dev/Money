// 선택 검사: 실제 Supabase 프로젝트에는 연결하지 않습니다. 메모리 PostgreSQL에 가상 계정을 만들어 로컬 마이그레이션을 순서대로 실행합니다.
// PGLITE_DIR에 별도 설치 폴더를 지정하거나 @electric-sql/pglite@0.6.4를 개발 환경에 설치합니다.
import assert from 'node:assert/strict';
import { checkMeter } from './db-usage.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(process.env.PGLITE_DIR ? path.join(path.resolve(process.env.PGLITE_DIR), 'package.json') : import.meta.url);
const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href);
const { pgcrypto } = await import(pathToFileURL(require.resolve('@electric-sql/pglite/contrib/pgcrypto')).href);
const db = new PGlite({ extensions: { pgcrypto } });
const root = fileURLToPath(new URL('../supabase/migrations/', import.meta.url));
const ids = Array.from({ length: 4 }, (_, i) => `10000000-0000-0000-0000-00000000000${i+1}`);
const [a,b,c,d] = ids;
const val = async (sql, params=[]) => Object.values((await db.query(sql, params)).rows[0])[0];
const role = async id => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']); if(id)await db.exec('set role authenticated'); };
let checks=0;
const ok = (name, condition) => { assert.ok(condition,name); checks++; console.log('  ok',name); };
const fails = async (name, sql, params, pattern) => { await assert.rejects(db.query(sql,params),pattern); checks++; console.log('  ok',name); };
try {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema extensions;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
    alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;`);
  for(const name of (await readdir(root)).sort().filter(f=>f.endsWith('.sql'))){ await db.exec(await readFile(path.join(root,name),'utf8')); console.log('  migration',name); }
  for(const id of ids)await db.query('insert into auth.users(id) values($1)',[id]);
  ok('가상 사용자 네 명의 프로필 생성',Number(await val('select count(*) from public.profiles'))===4);
  await checkMeter({db,ok,val,role,ids});
  await role(a);
  await db.query("insert into public.user_data(user_id,key,value) select $1,'k'||n, to_jsonb('a'::text) from generate_series(1,1000) n",[a]);
  ok('본인 키 1000개 저장',Number(await val('select count(*) from public.user_data'))===1000);
  await fails('1001번째 키를 거절',"insert into public.user_data values($1,'extra','1'::jsonb,now())",[a],/storage limit/);
  await fails('묶음 upsert의 일부 초과도 함께 취소',"insert into public.user_data(user_id,key,value) values($1,'k1','2'),($1,'extra','1') on conflict(user_id,key) do update set value=excluded.value",[a],/storage limit/);
  ok('실패한 묶음 이전 값 유지',await val("select value from public.user_data where key='k1'")==='a');
  await role(null); await db.exec('alter table public.user_data disable trigger md_storage_insert');
  await db.query("insert into public.user_data(user_id,key,value) values($1,'old','\"long existing\"')",[a]);
  await db.exec('alter table public.user_data enable trigger md_storage_insert'); await role(a);
  await db.query("update public.user_data set value='\"x\"' where key='old'");
  ok('이미 한도를 넘었어도 줄이기 가능',await val("select value from public.user_data where key='old'")==='x');
  await fails('한도를 넘은 계정의 증가를 막음',"update public.user_data set value='\"longer\"' where key='old'",[],/storage limit/);
  await db.query("delete from public.user_data where key='old'");
  await db.query("insert into public.records(user_id,id,data) select $1,'r'||n,'{}'::jsonb from generate_series(1,20000) n",[a]);
  await fails('20001번째 시험 기록을 거절',"insert into public.records(user_id,id,data) values($1,'extra','{}')",[a],/storage limit/);
  ok('기존 20000개 시험 기록 유지',Number(await val('select count(*) from public.records'))===20000);
  const recordStamp=await val("select updated_at::text from public.records where id='r1'");
  const recWin=await db.query("update public.records set data=$3::jsonb,updated_at=updated_at+interval '1 millisecond' where user_id=$1 and id='r1' and updated_at=$2::timestamptz returning id",[a,recordStamp,JSON.stringify({grade:2})]);
  const recLose=await db.query("update public.records set data=$3::jsonb where user_id=$1 and id='r1' and updated_at=$2::timestamptz returning id",[a,recordStamp,JSON.stringify({memo:'stale'})]);
  ok('시험 기록도 같은 시각 조건에 맞는 수정만 반영',recWin.rows.length===1&&recLose.rows.length===0&&(await val("select data from public.records where id='r1'")).grade===2);
  await role(b);
  ok('다른 계정의 기록과 키를 볼 수 없음',Number(await val('select count(*) from public.records'))===0&&Number(await val('select count(*) from public.user_data'))===0);
  await fails('다른 계정 행 쓰기 거절',"insert into public.user_data(user_id,key,value) values($1,'private','1')",[a],/row-level security/);
  // 신규 키의 동시 INSERT와 기존 키의 조건부 UPDATE에서 다른 기기의 편집을 덮지 않는 SQL 동작.
  const first = await db.query("insert into public.user_data(user_id,key,value,updated_at) values($1,'cas','1','2026-12-23T00:00:00Z') on conflict(user_id,key) do nothing returning key",[b]);
  const second = await db.query("insert into public.user_data(user_id,key,value,updated_at) values($1,'cas','2','2026-12-23T00:00:00Z') on conflict(user_id,key) do nothing returning key",[b]);
  ok('같은 신규 키를 동시에 만든 뒤 이전 값을 덮지 않음',first.rows.length===1&&second.rows.length===0);
  const win = await db.query("update public.user_data set value='3',updated_at='2026-12-23T00:00:01Z' where user_id=$1 and key='cas' and updated_at='2026-12-23T00:00:00Z' returning key",[b]);
  const lose = await db.query("update public.user_data set value='4',updated_at='2026-12-23T00:00:02Z' where user_id=$1 and key='cas' and updated_at='2026-12-23T00:00:00Z' returning key",[b]);
  ok('조건부 쓰기는 더 늦게 동기화한 기기의 덮어쓰기를 거절',win.rows.length===1&&lose.rows.length===0&&await val("select value from public.user_data where key='cas'")===3);
  await db.query("delete from public.user_data where key='cas'");
  await fails('내부 용량 검사 함수를 직접 호출할 수 없음',"select public.md_storage_over('records',$1)",[a],/permission denied/);
  // 행 수와는 별개로 실제 저장 크기 한도도 동작해야 합니다. 반복 문자가 아닌 합성 해시를 사용합니다.
  await role(d);
  await db.query("insert into public.user_data(user_id,key,value) select $1,'blob'||i,to_jsonb((select string_agg(md5((i*100000+j)::text),'') from generate_series(1,28125) j)) from generate_series(1,22) i",[d]);
  const used = Number(await val('select sum(pg_column_size(value)) from public.user_data'));
  ok('키 개수보다 먼저 저장 크기 한도에 접근',used>19000000&&used<20000000);
  await fails('용량 20MB 초과를 거절',"insert into public.user_data(user_id,key,value) select $1,'extra-blob'||n,(select value from public.user_data where user_id=$1 and key='blob1') from generate_series(1,2) n",[d],/storage limit/);
  ok('용량 초과 묶음이 하나도 남지 않음',Number(await val('select count(*) from public.user_data'))===22);
  await role(a);const org=await val("select public.ac_create_org('가상 학원','원장')");
  await db.query("insert into public.ac_invites(code,org_id,created_by) values('WALDOTST',$1,$2)",[org,a]);
  await role(b);ok('한 번만 쓰는 학원 코드로 가입',await val("select public.ac_join('WALDOTST','강사')")===org);
  await role(null);await db.query('delete from auth.users where id=$1',[b]);
  ok('계정을 삭제해도 초대 코드의 사용 시각이 남음',await val("select used_by is null and used_at is not null from public.ac_invites where code='WALDOTST'"));
  await role(c);ok('삭제된 계정이 쓴 학원 초대 코드 재사용 거절',await val("select public.ac_join('WALDOTST','다른 강사')")===null);
  await role(a);await db.query("insert into public.ac_invites(code,org_id,created_by) select lpad(n::text,7,'0')||'X',$1,$2 from generate_series(1,20) n",[org,a]);
  await fails('활성 학원 초대 코드 21번째 거절',"insert into public.ac_invites(code,org_id,created_by) values('EXTRA001',$1,$2)",[org,a],/too many active invites/);

  await role(a);const room=await val("select public.sr_create('가상 공부방','방장')");
  const code=await val('select code from public.sr_rooms where id=$1',[room]);
  await role(c);ok('스터디방 가입',await val('select public.sr_join($1,\'학생\')',[code])===room);
  await fails('앞뒤 공백 포함 닉네임 12자 제한',"update public.sr_members set nick='  123456789012  ' where room_id=$1",[room],/check constraint/);
  await role(d);await fails('방장이 아니면 다른 사람을 내보낼 수 없음',"select public.sr_kick($1,'not-member')",[room],/owner only/);
  await role(a);const mid=await val("select md5($1::text||':'||$2::text)",[room,c]);
  await db.query('select public.sr_kick($1,$2)',[room,mid]);const renewed=await val('select code from public.sr_rooms where id=$1',[room]);
  ok('내보내면 방 코드가 갱신',renewed!==code);
  await role(c);ok('옛 코드로 다시 들어오지 못함',await val('select public.sr_join($1,\'학생\')',[code])===null);
  console.log(`DB SMOKE OK (${checks}) · 로컬 메모리 DB, 실제 서비스 미접속`);
} finally {await db.close();}
