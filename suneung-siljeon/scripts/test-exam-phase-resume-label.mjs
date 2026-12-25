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
 // A tablet's paper/OMR presentation switch does not change the timer meaning.
 const tablet=await ctx(),p=await start(tablet,'one','digital','60');
 assert.equal(await p.locator('#remain').getAttribute('aria-label'),'본령까지 남은 시간');
 await p.click('#omr-display');await p.reload();await p.waitForSelector('.watch-only');
 assert.equal(await p.locator('#remain').getAttribute('aria-label'),'본령까지 남은 시간');
 await p.clock.fastForward(61000);await p.waitForFunction(()=>document.querySelector('#phase').textContent==='남은 시간');
 assert.equal(await p.locator('#remain').getAttribute('aria-label'),'남은 시험 시간');
 await p.click('#omr-display');assert.equal(await p.locator('#remain').getAttribute('aria-label'),'남은 시험 시간');await tablet.close();
 for(const scope of ['day','one']){
  const c=await ctx(),original=await start(c,scope,'paper');const t0=await original.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0);
  await original.close();
  const restored=await c.newPage();await restored.clock.install({time:new Date(t0+85*60000)});await restored.goto('http://localhost/#setup');await restored.waitForSelector('#resume');
  if(scope==='day'){
   assert.equal(await restored.locator('#resume').innerText(),'시험 계속하기');
   assert.match(await restored.locator('.resumerun').innerText(),/다음 교시/);
   await restored.click('#resume');await restored.waitForSelector('.breakv');
   assert.equal(await restored.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done.length),1);
  }else{
   assert.equal(await restored.locator('#resume').innerText(),'채점 이어가기');
   await restored.click('#resume');await restored.waitForSelector('#grade-btn');
  }
  await c.close();
 }
 console.log('EXAM PHASE/RESUME LABEL OK · actual tablet prepare vs exam timer, resumed day continues, single subject goes to grading');
}finally{await browser.close();}
