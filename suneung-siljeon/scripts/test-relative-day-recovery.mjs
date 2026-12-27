// Actual UI with virtual clock: direct-start full-day exam remains recoverable within its own saved schedule.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {relativeScheduleEnd} from '../public/js/exam/timing.js';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const b=await chromium.launch({args:['--mute-audio']}),base=Date.parse('2026-12-27T08:40:00+09:00'),minute=60000;
async function context(storageState){
 const c=await b.newContext({storageState,viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Seoul'});
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 return c;
}
async function begin(c,omr){
 const p=await c.newPage();await p.clock.install({time:new Date(base)});await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 for(const [n,v] of Object.entries({scope:'day',real:'0',omr,noise:'off',voice:'off',prep:'0'}))await p.selectOption('[name='+n+']',v);
 await p.click('#f [type=submit]');await p.waitForSelector('#remain');return p;
}
const read=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')));
const clone=v=>JSON.parse(JSON.stringify(v));
try{
 const c=await context(),p=await begin(c,'paper'),start=(await read(p)).run.queue[0].t0;
 await p.clock.fastForward(start+80*minute-await p.evaluate(()=>Date.now())+1000);await p.waitForSelector('.breakv');
 const draft=await read(p),state=await c.storageState(),first=draft.run.done[0];
 assert.equal(draft.run.i,1);assert.equal(draft.run.queue[1].end,start+110*minute);
 const deadline=start+510*minute;
 // No mutation of saved evidence or inferred new schedules. An older missing break-end stamp
 // can still use its recorded previous exam completion, but no unanchored draft gets a fresh day.
 assert.equal(relativeScheduleEnd(draft.run,draft.at),deadline);
 const noEnd=clone(draft.run);delete noEnd.queue[1].end;assert.equal(relativeScheduleEnd(noEnd,draft.at),deadline);
 assert.deepEqual(draft,await read(p));
 const unanchored=clone(noEnd);delete unanchored.queue[0].t0;assert.equal(relativeScheduleEnd(unanchored,draft.at),null);
 const invalid=clone(draft.run);invalid.queue[1].end=draft.at+301*minute;assert.equal(relativeScheduleEnd(invalid,draft.at),null);
 const invalidFuture=clone(draft.run);invalidFuture.queue.at(-1).spec.min=Infinity;assert.equal(relativeScheduleEnd(invalidFuture,draft.at),null);
 const prep=clone(draft.run);prep.cfg.prep='pre';prep.queue[1].end-=10*minute;assert.equal(relativeScheduleEnd(prep,draft.at),deadline,'saved preparation lead must not shorten later breaks');
 await c.close();
 for(const gap of [359,361,431]){
  const q=await context(state),p=await q.newPage();await p.clock.install({time:new Date(draft.at+gap*minute)});await p.goto('http://localhost/#setup');await p.waitForSelector('#resume');
  if(gap===431){
    assert.equal(await p.locator('#resume').innerText(),'이어서 채점','after last scheduled deadline only actual completed work');
    assert.deepEqual(await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run.done.map(x=>x.recordId);}),[first.recordId]);
    await p.click('#resume');await p.waitForSelector('#grade-btn');await q.close();continue;
  }
  assert.equal(await p.locator('#resume').innerText(),'시험으로 돌아가기');
  await p.click('#resume');await p.waitForSelector('#remain');
  const got=await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return {key:S.run.queue[S.run.i].key,t0:S.run.queue[S.run.i].t0,first:S.run.done[0].recordId,remaining:document.querySelector('#remain').textContent};});
  assert.equal(got.key,'tam1');assert.equal(got.t0,start+415*minute);assert.equal(got.first,first.recordId);
  console.log('actual recovery',gap,got.key,got.remaining);await q.close();
 }
 const active=await context(),during=await begin(active,'digital');
 await during.locator('#omr .b[data-q="1"][data-v="3"]').click();
 await during.clock.fastForward(60000);
 const held=await read(during),heldState=await active.storageState(),heldFirst=held.run.queue[0];await active.close();
 assert.equal(relativeScheduleEnd(held.run,held.at),heldFirst.t0+510*minute);
 const after=await context(heldState),restored=await after.newPage();await restored.clock.install({time:new Date(held.at+375*minute)});await restored.goto('http://localhost/#setup');await restored.waitForSelector('#resume');
 assert.equal(await restored.locator('#resume').innerText(),'시험 계속하기');await restored.click('#resume');await restored.waitForSelector('#remain');
 const current=await restored.evaluate(async()=>{const {S}=await import('/js/core/state.js');return {key:S.run.queue[S.run.i].key,t0:S.run.queue[S.run.i].t0,first:S.run.done[0]};});
 assert.equal(current.key,'hist');assert.equal(current.t0,heldFirst.t0+370*minute);assert.equal(current.first.recordId,heldFirst.recordId);assert.deepEqual(current.first.marks['1'],[3]);
 await after.close();console.log('RELATIVE DAY RECOVERY OK · same-day 359/361 minutes, after last deadline, active marks, exact anchors and prep, invalid/unanchored');
}finally{await b.close();}
