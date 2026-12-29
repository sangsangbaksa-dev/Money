// Real Chromium with same-origin tabs and intercepted local mock API only.
// A short synchronous storage barrier makes the lost-update race observable.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const b=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
try{
 const c=await b.newContext({serviceWorkers:'block',timezoneId:'Asia/Seoul'}),requests=[],errors=[],barriers=[];
 let releaseTimer;
 const release=()=>{clearTimeout(releaseTimer);for(const r of barriers.splice(0))r.fulfill({status:200,body:'go'}).catch(()=>{});};
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/fixture')return r.fulfill({contentType:'text/html',body:'<main id="app"></main><nav id="tabs"></nav>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});if(u.pathname==='/usage-barrier'){barriers.push(r);if(barriers.length===2)release();else releaseTimer=setTimeout(release,350);return;}if(u.pathname==='/api/ai'){requests.push({route:r,body:r.request().postDataJSON()});return;}const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();});
 await c.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
 const tab=async()=>{const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost/fixture');await p.evaluate(async()=>{window.MK_THINK_MS=0;const {store}=await import('/js/core/store.js');const native=store.set;window.restoreFixture=()=>store.set=native;store.set=function(k,v,o){if(k==='aiUse'){const xhr=new XMLHttpRequest();xhr.open('GET','/usage-barrier',false);try{xhr.send();}catch{}}return native.call(this,k,v,o);};});return p;};
 const p=await tab(),q=await tab();
 const start=(p,question)=>p.evaluate(async question=>{const A=await import('/js/services/ai.js');window.job=A.askAI('ask',{question});},question);
 const done=p=>p.evaluate(async()=>{const j=await window.job;return j?.text??null;});
 const wait=async n=>{for(let i=0;i<500&&requests.length<n;i++)await new Promise(r=>setTimeout(r,10));assert.ok(requests.length>=n,'request missing '+n);};
 const send=(i,body,status=200)=>requests[i].route.fulfill({status,json:body}).catch(()=>{});
 const usage=p=>p.evaluate(async()=>(await import('/js/services/ai.js')).aiUsed());
 await p.evaluate(()=>localStorage.setItem('md.uid','"fixture-shared"'));
 await start(p,'different-A');await start(q,'different-B');await wait(2);
 await Promise.all([send(0,{text:requests[0].body.payload.question}),send(1,{text:requests[1].body.payload.question})]);
 assert.deepEqual(await Promise.all([done(p),done(q)]),['different-A','different-B']);
 assert.equal(requests.length,2);assert.equal(await usage(p),2,'both completed distinct requests must be counted');
 await p.evaluate(()=>window.restoreFixture());await q.evaluate(()=>window.restoreFixture());
 await start(p,'different-A');assert.equal(await done(p),'different-A');await start(q,'different-B');assert.equal(await done(q),'different-B');assert.equal(requests.length,2);assert.equal(await usage(p),2);
 // Cached server response doesn't charge the device a second time.
 await start(p,'server-cached');await wait(3);await send(2,{text:'cached answer',cached:true});assert.equal(await done(p),'cached answer');assert.equal(await usage(p),2);
 // A reply started before midnight must not eat tomorrow's local quota.
 await p.clock.setFixedTime(new Date('2026-12-26T23:59:00+09:00'));await p.evaluate(()=>localStorage.removeItem('md.aiUse'));
 await start(p,'previous day');await wait(4);await p.clock.setFixedTime(new Date('2026-12-27T00:01:00+09:00'));await send(3,{text:'previous day answer'});assert.equal(await done(p),'previous day answer');assert.equal(await usage(p),0);
 await start(p,'today');await wait(5);await send(4,{text:'today answer'});assert.equal(await done(p),'today answer');assert.equal(await usage(p),1);
 // The commit lock waits briefly, not indefinitely. Successful answer
 // remains usable when local accounting cannot be durably recorded.
 await q.evaluate(()=>{window.hold=navigator.locks.request('suneung-ai-use-commit-v1',()=>new Promise(r=>{window.releaseUsage=r;}));});await q.waitForFunction(()=>!!window.releaseUsage);
 await start(p,'held lock');await wait(6);await send(5,{text:'answer despite lock'});assert.equal(await done(p),'answer despite lock');assert.equal(await usage(p),1);await q.evaluate(()=>window.releaseUsage());
 // A storage failure leaves the answer intact and does not invent usage.
 await p.evaluate(()=>{const native=Storage.prototype.setItem;window.restorePut=()=>Storage.prototype.setItem=native;Storage.prototype.setItem=function(k,v){if(k==='md.aiUse')throw new DOMException('fixture full','QuotaExceededError');return native.call(this,k,v);};});
 await start(p,'write failed');await wait(7);await send(6,{text:'answer despite write'});assert.equal(await done(p),'answer despite write');assert.equal(await usage(p),1);await p.evaluate(()=>window.restorePut());
 // A new owner while a prior reply is queued for commit invalidates the
 // pending old reply and neither cache nor local usage is overwritten.
 await p.evaluate(()=>localStorage.setItem('md.owner','"fixture-A"'));await new Promise(r=>setTimeout(r,50));
 await q.evaluate(()=>{window.hold=navigator.locks.request('suneung-ai-use-commit-v1',()=>new Promise(r=>{window.releaseOwner=r;}));});await q.waitForFunction(()=>!!window.releaseOwner);
 await start(p,'old owner');await wait(8);await send(7,{text:'old owner answer'});await new Promise(r=>setTimeout(r,80));
 await q.evaluate(()=>{localStorage.setItem('md.owner','"fixture-B"');localStorage.removeItem('md.aiUse');localStorage.removeItem('md.aiCache');window.releaseOwner();});
 assert.equal(await done(p),null);assert.equal(await usage(p),0);assert.equal(await p.evaluate(()=>localStorage.getItem('md.aiCache')),null);
 // Unsupported old browsers retain a best-effort ordinary request.
 await p.evaluate(()=>Object.defineProperty(navigator,'locks',{configurable:true,value:undefined}));await start(p,'fallback');await wait(9);await send(8,{text:'fallback answer'});assert.equal(await done(p),'fallback answer');assert.equal(await usage(p),1);
 assert.deepEqual(errors,[]);
 console.log('AI TAB USAGE OK · distinct concurrent replies, cache retention, day/owner guard, bounded lock, failed write, fallback');
}finally{await b.close();}
