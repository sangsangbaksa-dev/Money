import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
import {relativeScheduleEnd} from '../public/js/exam/timing.js';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']}),base=Date.parse('2026-12-27T08:40:00+09:00'),minute=60000,errors=[];
async function context(storageState){const c=await b.newContext({storageState,viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Seoul'});await c.routeWebSocket('**/*',ws=>ws.close());await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});return c;}
try{
 const c=await context(),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date(base)});await p.goto('http://localhost/#setup');await p.waitForSelector('#f');for(const [n,v] of Object.entries({scope:'day',real:'0',omr:'paper',noise:'off',voice:'off',prep:'300'}))await p.selectOption('[name='+n+']',v);
 await p.click('#f [type=submit]');await p.waitForSelector('#remain');assert.equal(await p.locator('#phase').textContent(),'본령까지');const draft=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))),first=draft.run.queue[0],state=await c.storageState();
 assert.ok(first.t0>draft.at&&first.t0-draft.at<=5*minute);assert.equal(draft.run.done.length,0);assert.equal(relativeScheduleEnd(draft.run,draft.at),first.t0+510*minute);await c.close();
 const cases=[];for(const gap of [361,400,520]){
   const ctx=await context(state),q=await ctx.newPage();q.on('pageerror',e=>errors.push(e.message));await q.clock.install({time:new Date(draft.at+gap*minute)});await q.goto('http://localhost/#setup');await q.waitForSelector('#f');
   if(gap===520){assert.equal(await q.locator('#resume').count(),0);assert.equal(await q.evaluate(async()=>!!(await import('/js/core/state.js')).S.run),false);await ctx.close();continue;}
   await q.waitForSelector('#resume');assert.equal(await q.locator('#resume').innerText(),'시험 계속하기');
   if(gap===400){await q.click('#resume');await q.waitForFunction(async()=>{const {S}=await import('/js/core/state.js');return S.run?.queue[S.run.i]?.key==='hist'&&!!document.querySelector('#remain');});
     const got=await q.evaluate(async()=>{const {S}=await import('/js/core/state.js');return {key:S.run.queue[S.run.i].key,t0:S.run.queue[S.run.i].t0,first:S.run.done[0]};});assert.equal(got.key,'hist');assert.equal(got.t0,first.t0+370*minute);assert.equal(got.first.t0,first.t0);assert.equal(got.first.recordId,first.recordId);assert.deepEqual(got.first.marks,first.marks);cases.push({gap,key:got.key,t0:got.t0});}
   await ctx.close();
 }
 // Actual saved prep shape is authoritative; malformed future anchors or
 // absent anchors must not gain a fresh exam day on reopening.
 for(const mutate of [r=>delete r.queue[0].t0,r=>r.queue[0].t0=r.queue[0].t0+minute,r=>r.cfg.prep='0',r=>r.queue[0].marks={1:[3]}]){
   const bad=JSON.parse(JSON.stringify(state)),entry=bad.origins.flatMap(x=>x.localStorage).find(x=>x.name==='md.examRun'),d=JSON.parse(entry.value);mutate(d.run);entry.value=JSON.stringify(d);assert.equal(relativeScheduleEnd(d.run,d.at),null);
   const ctx=await context(bad),q=await ctx.newPage();q.on('pageerror',e=>errors.push(e.message));await q.clock.install({time:new Date(draft.at+361*minute)});await q.goto('http://localhost/#setup');await q.waitForSelector('#f');assert.equal(await q.locator('#resume').count(),0);await ctx.close();
 }
 // A digital candidate can fill the actual printed identity fields before
 // the bell without starting the exam. That saved prep anchor is also valid.
 const dc=await context(),digital=await dc.newPage();digital.on('pageerror',e=>errors.push(e.message));await digital.clock.install({time:new Date(base)});await digital.goto('http://localhost/#setup');await digital.waitForSelector('#f');
 for(const [n,v] of Object.entries({scope:'day',real:'0',omr:'digital',noise:'off',voice:'off',prep:'300'}))await digital.selectOption('[name='+n+']',v);
 await digital.click('#f [type=submit]');await digital.waitForSelector('#omr');await fillCandidate(digital);assert.equal(await digital.locator('#phase').textContent(),'본령까지');
 const dd=await digital.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))),df=dd.run.queue[0],ds=await dc.storageState();assert.ok(df.t0>dd.at&&df.t0-dd.at<=5*minute);assert.equal(df.edits,0);assert.deepEqual(df.marks,{id0:[1],id1:[2],id2:[3],id3:[4],id4:[5],id5:[6],id6:[1],id7:[8],form:[2]});assert.equal(df.name,'가상수험생');assert.equal(df.hw,'가상 필적확인 문구');assert.equal(df.idText.join(''),'12345618');assert.equal(relativeScheduleEnd(dd.run,dd.at),df.t0+510*minute);await dc.close();
 const restored=await context(ds),dp=await restored.newPage();dp.on('pageerror',e=>errors.push(e.message));await dp.clock.install({time:new Date(dd.at+400*minute)});await dp.goto('http://localhost/#setup');await dp.waitForSelector('#resume');assert.equal(await dp.locator('#resume').innerText(),'시험 계속하기');await dp.click('#resume');await dp.waitForFunction(async()=>{const {S}=await import('/js/core/state.js');return S.run?.queue[S.run.i]?.key==='hist'&&!!document.querySelector('#remain');});
 const dg=await dp.evaluate(async()=>{const {S}=await import('/js/core/state.js');return {current:S.run.queue[S.run.i],first:S.run.done[0]};});assert.equal(dg.current.t0,df.t0+370*minute);for(const key of ['recordId','t0','name','hw','idText','marks'])assert.deepEqual(dg.first[key],df[key]);await restored.close();
 assert.deepEqual(errors,[]);console.log('RELATIVE PREP RECOVERY OK · actual paper and digital candidate prep, 361/400min recovery on original bell timeline, expired/corrupt/absent held',JSON.stringify(cases));
}finally{await b.close();}
