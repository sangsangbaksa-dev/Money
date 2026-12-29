import { message } from './response-fixture.mjs';
// All account, membership and provider responses below are in-process fixtures.
import assert from 'node:assert/strict';
Object.assign(process.env,{OPENAI_API_KEY:'fixture',SUPABASE_URL:'https://academy.fixture.invalid',SUPABASE_ANON_KEY:'fixture',AI_PER_USER:'10',AI_DAILY_CAP:'100',AI_STUDENT_OFF:'0'});
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),token=n=>b64({alg:'ES256'})+'.'+b64({sub:id(n)})+'.fixture';
let role='teacher',mode='ok',provider=0,membership=0;
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
globalThis.fetch=async(url,o)=>{
 const u=new URL(String(url));
 if(u.hostname==='academy.fixture.invalid'){
  if(mode==='unavailable')throw Error('fixture unavailable');
  if(u.pathname==='/rest/v1/rpc/is_pro')return json(mode==='malformed'?{}:false);
  assert.equal(u.pathname,'/rest/v1/ac_members');membership++;
  const who=JSON.parse(Buffer.from(o.headers.authorization.split('.')[1],'base64url')).sub;
  assert.equal(u.searchParams.get('user_id'),'eq.'+who);assert.equal(u.searchParams.get('role'),'in.(owner,teacher)');
  return json(role?[{user_id:who,role}]:[]);
 }
 assert.equal(u.hostname,'api.openai.com');provider++;
 return json(message('1|함수'));
};
let h=(await import('../api/ai.js?role-gate-normal')).default;
const post=async(kind,payload,n=0)=>{
 const out={headers:{}},res={setHeader(k,v){out.headers[k]=v;},status(c){out.status=c;return res;},json(body){out.body=body;return res;}};
 await h({method:'POST',headers:{ 'x-md-ai':'openai-v1','x-forwarded-for':'203.0.113.20',...(n?{authorization:'Bearer '+token(n)}:{})},body:{kind,payload,uid:'fixture'}},res);return out;
};
const qtag={subject:'수학',known:[],qs:[{n:1,t:'가상 문제'}]};
const disallowed={qtag,misread:{subject:'수학',q:'가상의 수학 시험 문항을 풀어보세요',right:1,pick:2,k:2,n:10},retest:{subject:'수학',types:['함수'],samples:[]},lesson:{subject:'수학',n:10,min:30,items:[{q:1,t:'가상의 수학 시험 문항을 풀어보세요',rate:40,type:'함수'}],home:[]}};
for(const [kind,payload] of Object.entries(disallowed)){role=null;const anon=await post(kind,payload);assert.equal(anon.status,401,kind);const student=await post(kind,payload,1);assert.equal(student.status,403,kind);}
assert.equal(provider,0);
role='teacher';assert.equal((await post('qtag',qtag,1)).status,200);assert.equal(provider,1);
assert.equal((await post('qtag',qtag,1)).body.cached,true);assert.equal(provider,1);
role=null;assert.equal((await post('qtag',qtag,1)).status,403);assert.equal(provider,1);
role='owner';const another=await post('qtag',qtag,2);assert.equal(another.status,200);assert.notEqual(another.body.cached,true);assert.equal(provider,2);
mode='unavailable';assert.equal((await post('qtag',qtag,2)).status,503);assert.equal(provider,2);
mode='malformed';assert.equal((await post('qtag',qtag,2)).status,503);assert.equal(provider,2);
mode='ok';const before=membership;assert.equal((await post('ask',{subject:'국어',question:'가상 질문'},3)).status,200);assert.equal(membership,before);
process.env.AI_STUDENT_OFF='1';h=(await import('../api/ai.js?role-gate-maintenance')).default;
assert.equal((await post('ask',{subject:'국어',question:'가상 질문'},3)).status,503);
role=null;assert.equal((await post('qtag',qtag,3)).status,503);role='teacher';assert.equal((await post('qtag',qtag,3)).status,200);
mode='unavailable';assert.equal((await post('qtag',qtag,3)).status,503);
console.log('ACADEMY API ROLE GATE OK · owner/teacher only, revoked membership and unavailable check withhold cache, student ask unaffected');
