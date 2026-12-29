import { message } from './response-fixture.mjs';
process.env.AI_ALLOW_GUEST = '1';
// Normal synthetic network representations and KST midnight accounting.
// All provider responses are in-process fixtures, no real requests.
import assert from 'node:assert/strict';
const env={OPENAI_API_KEY:'fixture',SUPABASE_URL:'',SUPABASE_ANON_KEY:'',AI_PER_USER:'1',AI_PER_IP:'2',AI_DAILY_CAP:'100',AI_MORE_CAP:'10',AI_STUDENT_OFF:'0'};
let h,version=0,calls=0,queue=[];
const ok=(text='synthetic answer')=>Response.json(message(text));
const error=()=>new Response('{}',{status:503});
globalThis.fetch=async(url,o)=>{assert.equal(new URL(String(url)).hostname,'api.openai.com');calls++;const next=queue.shift();return next?await next():ok('synthetic answer '+calls);};
const fresh=async()=>{Object.assign(process.env,env);h=(await import('../api/ai.js?guest-day='+ ++version)).default;calls=0;queue=[];};
const post=async(question,{uid='fixture',ip='203.0.113.10',kind='ask',payload=null}={})=>{
 const out={headers:{}},res={setHeader(k,v){out.headers[k]=v;},status(c){out.status=c;return res;},json(body){out.body=body;return res;}};
 await h({method:'POST',headers:{ 'x-md-ai':'openai-v1','x-forwarded-for':ip},body:{kind,payload:payload??{question},uid}},res);return out;
};
let pass=0,fail=0;const test=async(name,fn)=>{await fresh();try{await fn();pass++;console.log('ok '+name);}catch(e){fail++;console.log('FAIL '+name+': '+e.message);}};
await test('same guest and same IPv6 address retain one daily user count across display formats',async()=>{
 const first=await post('first normal question',{ip:'2001:db8::1'}),next=await post('second normal question',{ip:'2001:0DB8:0000:0000:0000:0000:0000:0001'});
 assert.equal(first.status,200);assert.equal(next.status,429);assert.equal(next.body.reason,'user');assert.equal(calls,1);
});
await test('shared IPv4 and its mapped IPv6 display share the same network quota',async()=>{
 assert.equal((await post('normal A',{uid:'a',ip:'203.0.113.1'})).status,200);
 assert.equal((await post('normal B',{uid:'b',ip:'::ffff:203.0.113.1'})).status,200);
 const c=await post('normal C',{uid:'c',ip:'0:0:0:0:0:ffff:cb00:7101'});assert.equal(c.status,429);assert.equal(c.body.reason,'ip');assert.equal(calls,2);
 const other=await post('other network',{uid:'d',ip:'203.0.113.2'});assert.equal(other.status,200);assert.equal(calls,3);
});
await test('midnight old reservation cannot start a new provider fallback or refund today',async()=>{
 const original=Date.now;let clock=Date.parse('2026-12-26T14:59:59.900Z'),release;
 Date.now=()=>clock;
 try{
  queue=[()=>new Promise(r=>{release=r;})];
  const old=post('yesterday normal question');while(!release)await new Promise(r=>setTimeout(r,0));
  clock+=200;const today=await post('today normal question');assert.equal(today.status,200);assert.equal(calls,2);
  release(error());const expired=await old;assert.equal(expired.status,502);assert.equal(calls,2);
  const blocked=await post('today second normal question');assert.equal(blocked.status,429);assert.equal(blocked.body.reason,'user');assert.equal(calls,2);
 }finally{Date.now=original;}
});
await test('same-day failure does not automatically resubmit the student input',async()=>{
 queue=[error,()=>ok('manual retry')];const r=await post('same day question');assert.equal(r.status,502);assert.equal(calls,1);
 const retry=await post('same day question');assert.equal(retry.body.text,'manual retry');assert.equal(calls,2);
});
await test('private guest memo follows the same valid canonical address across display formats',async()=>{
 const payload={subject:'국어',score:80,max:100,right:20,total:25};
 const first=await post('',{kind:'review',payload,ip:'2001:db8::5'});
 const again=await post('',{kind:'review',payload,ip:'2001:0db8:0:0:0:0:0:0005'});
 assert.equal(first.status,200);assert.equal(again.status,200);assert.equal(again.body.cached,true);assert.equal(calls,1);
});
await test('midnight incomplete first response does not consume new-day retry allowance',async()=>{
 const original=Date.now;let clock=Date.parse('2026-12-26T14:59:59.900Z'),release;Date.now=()=>clock;
 try{
  queue=[()=>new Promise(r=>{release=r;})];const old=post('old incomplete answer');while(!release)await new Promise(r=>setTimeout(r,0));
  clock+=200;release(Response.json(message('', 'max_output_tokens')));
  assert.equal((await old).status,502);assert.equal(calls,1);
  const next=await post('new day fresh answer');assert.equal(next.status,200);assert.equal(calls,2);
 }finally{Date.now=original;}
});
await test('a completed previous-day response remains useful while today starts a separate count',async()=>{
 const original=Date.now;let clock=Date.parse('2026-12-26T14:59:59.900Z'),release;Date.now=()=>clock;
 try{
  queue=[()=>new Promise(r=>{release=r;})];const old=post('old complete answer');while(!release)await new Promise(r=>setTimeout(r,0));
  clock+=200;const next=await post('today complete answer');assert.equal(next.status,200);
  release(ok('old completed response'));const result=await old;assert.equal(result.status,200);assert.equal(result.body.text,'old completed response');assert.equal(calls,2);
  const blocked=await post('today another question');assert.equal(blocked.status,429);assert.equal(blocked.body.reason,'user');
 }finally{Date.now=original;}
});
console.log('GUEST DAY '+pass+' pass / '+fail+' fail');if(fail)process.exitCode=1;
