// 가상의 만료된 시험을 원래 남은 답안만 채점할 수 있게 복구합니다.
// 단일 시험은 7시간 후, 하루 일정은 8시간 30분 종료 이후를 확인합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch({args:['--mute-audio']});
try{
 for(const mode of ['single','day','paper','future','missing']){
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  await p.addInitScript(()=>{if(!localStorage.getItem('md.mig')){localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');}});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
  await p.evaluate(async mode=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:mode==='day'?'day':'one',subject:'kor',prep:'0',omr:mode==='paper'?'paper':'digital',noise:'off',voice:'off'});},mode);
  if(!['paper','future'].includes(mode)){await p.click('#omr .b[data-q="1"][data-v="2"]');await p.click('#omr .b[data-q="2"][data-v="3"]');}
  const raw=await p.evaluate(mode=>{const d=JSON.parse(localStorage.getItem('md.examRun')),s=d.run.queue[0];d.at=Date.now()-(mode==='day'?9:7)*3600000;s.t0=mode==='future'?d.at+24*3600000:d.at-30*60000;if(mode==='missing')delete s.t0;const raw=JSON.stringify(d);localStorage.setItem('md.examRun',raw);return raw;},mode);
  await p.reload();await p.waitForSelector('#app > *',{state:'attached'});await p.evaluate(()=>location.hash='setup');await p.waitForSelector('#f');
  if(mode==='future'){assert.equal(await p.locator('#resume').count(),0);assert.equal(await p.locator('#draft-export').count(),0);}
  else if(mode==='missing'){assert.equal(await p.locator('#draft-export').count(),1);assert.equal(await p.evaluate(()=>localStorage.getItem('md.examRun')),raw);}
  else {
   await p.waitForSelector('#resume');assert.match(await p.textContent('.resumerun'),/채점|시험 시간이 끝났습니다/);await p.click('#resume');await p.waitForSelector('#grade-btn');
   const r=await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return {queue:S.run.queue.length,done:S.run.done.length,used:S.run.done[0].used,marks:S.run.done[0].marks};});
   assert.equal(r.queue,1);assert.equal(r.done,1);assert.equal(r.used,4800);if(mode!=='paper'){assert.deepEqual(r.marks[1],[2]);assert.deepEqual(r.marks[2],[3]);}
  }
  assert.deepEqual(errors,[]);await p.close();
 }
 console.log('EXPIRED DRAFT OK · 시작한 답안/종이 채점 보존, 미응시 교시와 손상 시각 보호');
}finally{await browser.close();}
