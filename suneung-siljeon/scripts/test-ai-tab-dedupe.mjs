// Real same-origin Chromium tabs; API responses intercepted locally only.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const b=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
 const c=await b.newContext({serviceWorkers:'block',timezoneId:'Asia/Seoul'}),requests=[],errors=[];
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/fixture')return r.fulfill({contentType:'text/html',body:'<main id="app"></main><nav id="tabs"></nav>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});if(u.pathname==='/api/ai'){requests.push({route:r,body:r.request().postDataJSON()});return;}const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();});
 await c.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
 const tab=async()=>{const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost/fixture');await p.evaluate(()=>window.MK_THINK_MS=0);return p;};
 const p=await tab(),q=await tab();
 const start=(p,question)=>p.evaluate(async question=>{const A=await import('/js/services/ai.js');window.job=A.askAI('ask',{question});},question);
 const done=p=>p.evaluate(async()=>{const j=await window.job;return j?.text??null;});
 const wait=async n=>{for(let i=0;i<500&&requests.length<n;i++)await new Promise(r=>setTimeout(r,10));assert.ok(requests.length>=n,'request missing '+n);};
 const send=(i,text,status=200)=>requests[i].route.fulfill({status,json:status===200?{text}:{error:text}}).catch(()=>{});
 const pause=()=>new Promise(r=>setTimeout(r,110));
 await start(p,'same legitimate question');await wait(1);await start(q,'same legitimate question');await pause();const n=requests.length;
 if(n>1)await send(1,'second duplicate answer');await send(0,'one shared answer');
 const result=await Promise.all([done(p),done(q)]),used=await p.evaluate(async()=>(await import('/js/services/ai.js')).aiUsed());
 assert.deepEqual({n,result,used},{n:1,result:['one shared answer','one shared answer'],used:1});
 // Unrelated digests do not wait for each other.
 await start(p,'parallel-A');await start(q,'parallel-B');await wait(3);await send(1,requests[1].body.payload.question);await send(2,requests[2].body.payload.question);assert.deepEqual(await Promise.all([done(p),done(q)]),['parallel-A','parallel-B']);
 // Failed holder releases, leaving the authorized waiter free to retry.
 await start(p,'failed-holder');await wait(4);await start(q,'failed-holder');await pause();assert.equal(requests.length,4);
 await send(3,'temporary failure',503);assert.equal(await done(p),null);await wait(5);await send(4,'waiter retry');assert.equal(await done(q),'waiter retry');
 // Both old-owner tasks must stop; no old response is reused by new owner.
 await p.evaluate(()=>localStorage.setItem('md.owner','"fixture-A"'));await pause();
 await start(p,'owner-switch');await wait(6);await start(q,'owner-switch');await pause();assert.equal(requests.length,6);
 await p.evaluate(()=>{localStorage.setItem('md.owner','"fixture-B"');dispatchEvent(new Event('md-user'));});await pause();await send(5,'old owner answer');
 assert.deepEqual(await Promise.all([done(p),done(q)]),[null,null]);assert.equal(requests.length,6);
 await start(q,'owner-switch');await wait(7);await send(6,'new owner answer');assert.equal(await done(q),'new owner answer');
 // The exact proof is mandatory; old unproven local entries are not hits.
 await p.evaluate(async()=>{const A=await import('/js/services/ai.js'),k=A.aiKey('ask',{question:'legacy answer'});localStorage.setItem('md.aiCache',JSON.stringify({[k]:{at:Date.now(),j:{text:'unproven answer'}}}));});
 await start(p,'legacy answer');await wait(8);await send(7,'fresh answer');assert.equal(await done(p),'fresh answer');
 // A waiter may reuse the first answer even when that last request
 // exhausted the local quota while the waiter was queued.
 await p.evaluate(async()=>{const {today}=await import('/js/core/util.js');localStorage.setItem('md.aiUse',JSON.stringify({d:today(),n:9}));});
 await start(p,'last use');await wait(9);await start(q,'last use');await pause();assert.equal(requests.length,9);await send(8,'last answer');assert.deepEqual(await Promise.all([done(p),done(q)]),['last answer','last answer']);
 assert.equal(await q.evaluate(async()=>(await import('/js/services/ai.js')).aiUsed()),10);await p.evaluate(()=>localStorage.removeItem('md.aiUse'));
 // A held exact lock times out without starting a second backend call.
 await p.evaluate(async()=>{const serialized=JSON.stringify({question:'held lock'}),scope=JSON.stringify([1,'ask',localStorage.getItem('md.owner'),null,serialized]);const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope));const proof=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');window.hold=navigator.locks.request('suneung-ai-request-v1:'+proof,()=>new Promise(r=>{window.releaseLock=r;}));});await p.waitForFunction(()=>!!window.releaseLock);
 await q.evaluate(()=>{const native=window.setTimeout;window.restoreTimer=()=>window.setTimeout=native;window.setTimeout=(fn,ms,...args)=>native(fn,ms===30000?70:ms,...args);});
 await start(q,'held lock');assert.equal(await done(q),null);assert.equal(requests.length,9);await p.evaluate(()=>window.releaseLock());await q.evaluate(()=>window.restoreTimer());
 // A timed-out holder releases the exact lock; its late old response
 // cannot replace the waiting tab's completed response.
 await p.evaluate(()=>{const native=window.setTimeout;window.restoreTimer=()=>window.setTimeout=native;window.setTimeout=(fn,ms,...args)=>native(fn,ms===30000?120:ms,...args);});
 await start(p,'holder timeout');await wait(10);await start(q,'holder timeout');assert.equal(await done(p),null);await wait(11);await send(10,'new holder answer');assert.equal(await done(q),'new holder answer');await send(9,'expired old answer');
 await p.evaluate(()=>window.restoreTimer());await start(q,'holder timeout');assert.equal(await done(q),'new holder answer');assert.equal(requests.length,11);
 // Unsupported Web Locks still permit the requested ordinary operation;
 // unavailable digest must not trust an unproven cached answer.
 await q.evaluate(()=>Object.defineProperty(navigator,'locks',{configurable:true,value:undefined}));await start(q,'fallback');await wait(12);await send(11,'fallback answer');assert.equal(await done(q),'fallback answer');
 await q.evaluate(()=>{crypto.subtle.digest=async()=>{throw Error('fixture no digest');};});
 await start(q,'fallback');await wait(13);await send(12,'no proof answer');assert.equal(await done(q),'no proof answer');
 const raw=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.aiCache')||'{}'));
 assert.ok(Object.values(raw).every(x=>/^[a-f0-9]{64}$/.test(x.proof)));
 assert.ok(!JSON.stringify(raw).includes('same legitimate question'));
 assert.deepEqual(errors,[]);
 console.log('AI TAB DEDUPE OK · same request reuse, unrelated parallel calls, failed holder, owner change, quota, timeout and unsupported fallback');
}finally{await b.close();}
