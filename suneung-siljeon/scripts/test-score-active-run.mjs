import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const base=Date.parse('2026-12-26T08:40:00+09:00');
try {
 async function ctx(){
  const c=await browser.newContext({screen:{width:820,height:1180},viewport:{width:820,height:1180},timezoneId:'Asia/Seoul',hasTouch:true,isMobile:true,serviceWorkers:'block'});
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  return c;
 }
 async function start(c,scope,mode,prep='0'){
  const p=await c.newPage();await p.clock.install({time:new Date(base)});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]',scope);if(scope==='one')await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]',mode);await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.selectOption('[name=prep]',prep);await p.click('#f [type=submit]');await p.waitForSelector('#remain');return p;
 }
 const c=await ctx(),p=await start(c,'fourth','digital');
 const run=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run);
 const hist=await run();assert.equal(hist.queue[hist.i].key,'hist');
 await p.clock.fastForward(31*60000);await p.waitForSelector('.breakv');
 await p.click('#skip');
 await p.clock.fastForward(16*60000);await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[JSON.parse(localStorage.getItem('md.examRun')).run.i].key==='tam1');
 await p.waitForSelector('#omr .b[data-q="1"][data-v="4"]');
 await p.click('#omr .b[data-q="1"][data-v="4"]');await p.click('#omr .b[data-q="2"][data-v="3"]');
 const before=await run(),current=before.queue[before.i];
 assert.deepEqual(current.marks[1],[4]);assert.deepEqual(current.marks[2],[3]);assert.equal(before.done[0].key,'hist');
 await p.evaluate(()=>location.hash='score');await p.waitForFunction(()=>location.hash==='#exam'&&document.body.dataset.view==='exam');
 assert.equal(await p.locator('#grade-btn').count(),0);
 const after=await run();assert.equal(after.i,before.i);assert.equal(after.queue[after.i].t0,current.t0);
 assert.deepEqual(after.queue[after.i].marks,current.marks);
 // If in-memory state was accidentally dropped, the stored answer still triggers mandatory replacement confirmation.
 await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');S.run=null;location.hash='setup';});
 await p.waitForSelector('#f');await p.click('#f [type=submit]');await p.waitForSelector('.dlg');
 assert.match(await p.locator('.dlg').innerText(),/진행 중인 시험과 채점하지 않은 답안이 사라집니다/);
 await p.click('.dlg [data-a="0"]');
 const survived=await run();assert.equal(survived.queue[survived.i].t0,current.t0);assert.deepEqual(survived.queue[survived.i].marks,current.marks);
 await p.reload();await p.waitForSelector('#resume');await p.click('#resume');await p.waitForSelector('#omr .b[data-q="1"][data-v="4"]');
 const reopened=await run();assert.deepEqual(reopened.queue[reopened.i].marks,current.marks);
 await c.close();
 console.log('ACTIVE RUN SCORE ROUTE OK · current period protected from previous grade and replacement');
}finally{await browser.close();}
