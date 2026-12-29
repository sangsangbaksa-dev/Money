import { message } from './response-fixture.mjs';
process.env.AI_ALLOW_GUEST = '1';
// Ordinary synthetic exam review and general-question requests. No external
// account, network, or provider access; all responses are in-process fixtures.
import assert from 'node:assert/strict';
Object.assign(process.env,{OPENAI_API_KEY:'fixture',SUPABASE_URL:'https://private.fixture.invalid',SUPABASE_ANON_KEY:'fixture',AI_PER_USER:'10',AI_DAILY_CAP:'100',AI_STUDENT_OFF:'0'});
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),token=n=>b64({alg:'ES256'})+'.'+b64({sub:id(n)})+'.fixture';
let h,version=0,provider=0,auth=0,mode='ok';
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
globalThis.fetch=async(url,o)=>{
 const u=new URL(String(url));
 if(u.hostname==='private.fixture.invalid'){
  auth++;assert.equal(u.pathname,'/rest/v1/rpc/is_pro');if(mode==='lost')throw Error('fixture service unavailable');if(mode==='invalid')return json({},401);return json(false);
 }
 assert.equal(u.hostname,'api.openai.com');provider++;
 return json(message('synthetic reply '+provider));
};
const fresh=async()=>{h=(await import('../api/ai.js?private-fixture='+ ++version)).default;provider=0;auth=0;mode='ok';};
const post=async(kind,payload,{actor=0,uid='fixture',ip='203.0.113.10'}={})=>{
 const out={headers:{}},res={setHeader(k,v){out.headers[k]=v;},status(c){out.status=c;return res;},json(body){out.body=body;return res;}};
 await h({method:'POST',headers:{ 'x-md-ai':'openai-v1','x-forwarded-for':ip,...(actor?{authorization:'Bearer '+token(actor)}:{})},body:{kind,payload,uid}},res);return out;
};
const review={subject:'국어',score:80,max:100,right:32,total:40,wrong:['1번'],used:60,limit:80};
let pass=0,fail=0;
const test=async(name,fn)=>{await fresh();try{await fn();pass++;console.log('ok '+name);}catch(e){fail++;console.log('FAIL '+name+': '+e.message);}};
await test('two student accounts with matching aggregates retain separate private review replies',async()=>{
 const a=await post('review',review,{actor:1}),b=await post('review',review,{actor:2});
 assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(b.body.cached,true);assert.notEqual(a.body.text,b.body.text);assert.equal(provider,2);
 const repeat=await post('review',review,{actor:1});assert.equal(repeat.body.cached,true);assert.equal(repeat.body.text,a.body.text);assert.equal(provider,2);
});
await test('private reply needs current account check, even if earlier answer is memoized',async()=>{
 const a=await post('review',review,{actor:1});assert.equal(a.status,200);mode='lost';
 const b=await post('review',review,{actor:1});assert.equal(b.status,200);assert.notEqual(b.body.cached,true);assert.equal(provider,2);
 const c=await post('review',review,{actor:1});assert.equal(c.status,200);assert.notEqual(c.body.cached,true);assert.equal(provider,3);
 mode='ok';const d=await post('review',review,{actor:1});assert.equal(d.body.cached,true);assert.equal(d.body.text,a.body.text);assert.equal(auth,4);
});
await test('normal guest sessions have separate private memo scopes and cannot reuse authenticated reply',async()=>{
 const a=await post('review',review,{actor:1,uid:'same-device'}),b=await post('review',review,{uid:'same-device'}),c=await post('review',review,{uid:'different-device'});
 assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(c.status,200);assert.notEqual(b.body.cached,true);assert.notEqual(c.body.cached,true);assert.equal(provider,3);
 const repeat=await post('review',review,{uid:'same-device'});assert.equal(repeat.body.cached,true);assert.equal(repeat.body.text,b.body.text);assert.equal(provider,3);
});
await test('ordinary identical generic question remains reusable across accounts',async()=>{
 const payload={subject:'국어',question:'가상의 개념 질문'};
 const a=await post('ask',payload,{actor:1}),b=await post('ask',payload,{actor:2});assert.equal(a.status,200);assert.equal(b.body.cached,true);assert.equal(provider,1);
});
await test('uploaded question image uses private scope even on generic ask route',async()=>{
 const payload={subject:'수학',image:'/9j/aaaa',mime:'image/jpeg'};
 const a=await post('ask',payload,{actor:1}),b=await post('ask',payload,{actor:2});assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(b.body.cached,true);assert.equal(provider,2);
 const c=await post('ask',payload,{actor:1});assert.equal(c.body.cached,true);assert.equal(c.body.text,a.body.text);assert.equal(provider,2);
});
await test('legacy guest without a stable device identity receives answers without shared private memo',async()=>{
 const a=await post('review',review,{uid:''}),b=await post('review',review,{uid:''});assert.equal(a.status,200);assert.equal(b.status,200);assert.notEqual(b.body.cached,true);assert.equal(provider,2);
});
console.log('PRIVATE CACHE '+pass+' pass / '+fail+' fail');if(fail)process.exitCode=1;
