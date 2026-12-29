// db-smoke 전용. 가상 학생만 있는 메모리 PostgreSQL에서 실행한다.
import { requestBudget } from '../api/_requestBudget.js';

export async function checkMeter({db,ok,val,role,ids}){
  const [a,b,c]=ids;
  const day="(clock_timestamp() at time zone 'Asia/Seoul')::date";
  const reserve=(extra=false,offset=0)=>val('select public.md_ai_reserve('+day+'+$1::integer,$2::boolean)',[offset,extra]);
  const record=async sql=>{await role();return val('select '+sql+' from md_ai_meter.pool');};
  await role();
  ok('공통 한도 표에는 집계 행 하나만 생성',Number(await record('count(*)'))===1);
  ok('로그인 전에는 예약 권한 없음',!await val("select has_function_privilege('anon','public.md_ai_reserve(date,boolean)','execute')"));
  ok('집계는 앱 계정에 공개하지 않음',!await val("select has_table_privilege('authenticated','md_ai_meter.pool','select')"));
  ok('앱 계정으로 한도 변경 불가',!await val("select has_table_privilege('authenticated','md_ai_meter.pool','update')"));
  ok('공개 함수는 호출자 권한',await val("select not prosecdef from pg_proc where oid='public.md_ai_reserve(date,boolean)'::regprocedure"));
  ok('세션 없는 요청 제외',await reserve()==='invalid');
  await role(a);
  ok('KST 전날·다음 날 차단',await reserve(false,-1)==='date'&&await reserve(false,1)==='date');
  ok('첫 요청 전에 추가 호출 차단',await reserve(true)==='invalid');
  ok('미지정 호출 유형 차단',await reserve(null)==='invalid');
  ok('차단은 서비스 호출 수에 미반영',Number(await record('first_calls + extra_calls'))===0);
  await role(a);
  const many=async(extra,n)=>{
    const replies=await Promise.all(Array.from({length:n},()=>reserve(extra)));
    return replies.filter(x=>x==='ok').length;
  };
  ok('일반 계정 첫 시도는 실패 포함 30회까지',await many(false,31)===30&&await reserve()==='fail');
  ok('재검산은 별도 한도',await many(true,31)===30&&await reserve(true)==='fail');
  await role(b);
  ok('다른 사용자의 마지막 한 자리',await many(false,29)===29&&await many(false,2)===1);
  ok('재검산 전체 상한',await many(true,31)===30&&await reserve(true)==='all');
  await role(c);
  ok('추가 계정도 전체 상한 준수',await reserve()==='all');
  ok('전체 호출 60회와 검산 60회',await record('first_calls=60 and extra_calls=60'));
  const before=await record('nonce');
  const counts=await record('counts::text');
  ok('원본 ID 없는 집계',ids.every(id=>!counts.includes(id))&&Object.keys(JSON.parse(counts)).length===2);
  await db.exec("update md_ai_meter.pool set kst_day=kst_day-1");
  await role(a);
  ok('지난날 예약으로 새 검산 불가',await reserve(true)==='invalid');
  ok('다음 날 첫 요청 허용',await reserve()==='ok');
  ok('날짜 변경 시 전날 카운터·연결값 교체',await record('nonce')!==before && await record('first_calls=1 and extra_calls=0'));
  const updated=JSON.parse(await record('counts::text'));
  ok('날짜 사이 식별값 미재사용',Object.keys(updated).length===1&&Object.keys(updated).every(k=>!counts.includes(k)));
  await role();
  // 가짜 HTTP 경계에서 실제 서버 모듈의 요청 필드를 확인하고, 로컬 DB에 같은 이름으로 바인딩한다.
  const fetchOriginal=globalThis.fetch;
  await db.exec('begin');
  try {
    const currentDay=await val('select ('+day+')::text');
    const url='https://meter.invalid';
    const args={url,anon:'local',authorization:'Bearer synthetic',day:currentDay,timeout:1800};
    globalThis.fetch=async(endpoint,options)=>{
      if(endpoint!==url+'/rest/v1/rpc/md_ai_reserve'||options.method!=='POST')throw new Error('예약 경로 불일치');
      const body=JSON.parse(options.body);
      if(Object.keys(body).sort().join(',')!=='is_extra,request_day')throw new Error('예약 항목 불일치');
      return Response.json(await val(
        'select public.md_ai_reserve(request_day => $1::date, is_extra => $2::boolean)',
        [body.request_day,body.is_extra]));
    };
    await role(c);
    ok('서버와 DB 사이 최초 예약 일치',await requestBudget({...args,extra:false})==='');
    ok('서버와 DB 사이 검산 예약 일치',await requestBudget({...args,extra:true})==='');
    ok('예약의 종류가 DB에 구분되어 기록',await record('first_calls=2 and extra_calls=1'));
    await db.exec('update md_ai_meter.pool set first_calls=59');
    await role(ids[3]);
    const outcomes=await Promise.all(Array.from({length:8},()=>requestBudget({...args,extra:false})));
    ok('한 자리 남은 집계에서 여덟 요청 중 하나만 승인',outcomes.filter(x=>x==='').length===1 && outcomes.filter(x=>x==='all').length===7);
  } finally {globalThis.fetch=fetchOriginal;await db.exec('rollback');await role();}
  ok('실패한 트랜잭션은 기존 집계를 보존',await record('first_calls=1 and extra_calls=0'));

  // 추가 점검의 요금제와 승인 횟수는 기존 검증에 영향을 주지 않게 되돌린다.
  await db.exec('begin');
  try{
    await db.query("update public.profiles set plan='pro' where id=$1",[b]);
    await role(b);
    ok('유료 자격 모의 시 일반 계정의 요청 한도와 구분',await many(false,31)===31);
  }finally{await db.exec('rollback');await role();}
}
