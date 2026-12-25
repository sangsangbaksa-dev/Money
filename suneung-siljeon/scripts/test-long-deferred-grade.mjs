import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const base=Date.parse('2026-12-20T10:00:00+09:00'),day=86400000;
try{
 const errors=[];
 async function make(mode){
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date(base)});
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]',mode);await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');
  return p;
 }
 const confirm=async p=>{await p.locator('.dlg [data-a="1"]').tap();};
 const raw=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')));
 const leave=async p=>{await p.goto('http://localhost/#setup');await p.waitForSelector('#f');};
 const paper=await make('paper');await paper.locator('#submit').tap();await confirm(paper);await paper.waitForSelector('#paste');const key='1'.repeat(45),answers='1-1'+'1'.repeat(42);
 await paper.fill('#paste',key);await paper.fill('#mine',answers);await paper.locator('#grade-later').tap();await paper.waitForFunction(()=>document.body.dataset.view==='home');
 const original=await raw(paper),rid=original.run.done[0].recordId;
 // Verify on both sides of the old 14-day cutoff, without writing any
 // different draft. The student's wall clock moves; saved timestamps don't.
 for(const days of [13,14,15,31]){
  await paper.clock.setSystemTime(new Date(base+days*day));await paper.reload();await leave(paper);
  await paper.locator('#resume').waitFor();assert.equal((await raw(paper)).run.done[0].recordId,rid);
  await paper.locator('#f [type=submit]').tap();await paper.locator('.dlg [data-a="0"]').waitFor();await paper.locator('.dlg [data-a="0"]').tap();assert.equal((await raw(paper)).run.done[0].recordId,rid);
 }
 await paper.locator('#resume').tap();await paper.waitForSelector('#mine');assert.equal(await paper.inputValue('#paste'),key);assert.equal(await paper.inputValue('#mine'),answers);
 await paper.locator('#grade-btn').tap();await paper.waitForSelector('.scorebig');assert.equal(await paper.evaluate(id=>JSON.parse(localStorage.getItem('md.records')).filter(r=>r.id===id).length,rid),1);
 await paper.clock.setSystemTime(new Date(base+46*day));await paper.reload();await leave(paper);assert.equal(await paper.locator('#resume').count(),0,'already committed grade returned as pending');
 // A digital OMR with incomplete grading stays accessible as well.
 const digital=await make('digital');await digital.locator('#omr .b[data-q="1"][data-v="2"]').tap();await fillCandidate(digital);await digital.locator('#submit').tap();await confirm(digital);await digital.waitForSelector('#paste');await digital.fill('#paste','2'.repeat(45));await leave(digital);
 const id=(await raw(digital)).run.done[0].recordId;
 await digital.clock.setSystemTime(new Date(base+31*day));await digital.reload();await leave(digital);await digital.locator('#resume').tap();await digital.waitForSelector('#paste');assert.equal(await digital.inputValue('#paste'),'2'.repeat(45));assert.equal((await raw(digital)).run.done[0].recordId,id);assert.deepEqual((await raw(digital)).run.done[0].marks[1],[2]);
 // A previously started paper exam is ended, never given a new timer.
 const expired=await make('paper');const t0=(await raw(expired)).run.queue[0].t0;await leave(expired);await expired.clock.setSystemTime(new Date(base+31*day));await expired.reload();await leave(expired);await expired.locator('#resume').tap();await expired.waitForSelector('#paste');
 assert.equal((await raw(expired)).run.done[0].t0,t0);
 assert.deepEqual(errors,[]);console.log('LONG DEFERRED GRADE OK · 13/14/15/31 days, cancelled replacement, paper/digital and expired active exam');
}finally{await browser.close();}
