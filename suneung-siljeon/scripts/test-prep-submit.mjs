// 본령 전 준비와 실제 응시를 구분하는 휴대폰/디지털 답안 회귀.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 for(const [mode,prep,manual] of [['paper','60',false],['digital','60',true],['paper','0',false]]){
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
  await p.clock.install({time:new Date('2026-12-26T12:00:00+09:00')});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]',mode);await p.selectOption('[name=prep]',prep);await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');
  await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run);
  const initial=await state(),id=initial.queue[0].recordId;
  if(prep!=='0'){
    assert.equal(await p.locator('#phase').textContent(),'본령까지');
    assert.equal(await p.locator('#remain').getAttribute('aria-label'),'본령까지 남은 시간');
    assert.equal(await p.locator('#submit').isDisabled(),true);
    // DOM event injection and direct finish helper must still refuse pre-start completion.
    await p.evaluate(async()=>{const b=document.querySelector('#submit');b.dispatchEvent(new MouseEvent('click',{bubbles:true}));(await import('/js/exam/guard.js')).finishSession();});
    assert.equal(await p.locator('.dlg').count(),0);assert.equal((await state()).i,0);assert.equal((await state()).done.length,0);
    if(mode==='digital'){await fillCandidate(p);assert.equal(await p.locator('#phase').textContent(),'본령까지');}
    if(manual)await p.click('#nowstart');else await p.clock.fastForward(61_000);
    await p.waitForFunction(()=>document.getElementById('phase').textContent==='남은 시간'&&!document.getElementById('submit').disabled);
  }else assert.equal(await p.locator('#submit').isEnabled(),true);
  assert.equal(await p.locator('#remain').getAttribute('aria-label'),'남은 시험 시간');
  await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#paste');
  const finished=await state();assert.equal(finished.done[0].recordId,id);assert.ok(finished.done[0].endedAt>=finished.done[0].t0);assert.ok(finished.done[0].used>=0);assert.deepEqual(errors,[]);
  console.log('  ok',mode,prep,manual?'지금 시작':'시간 경과');
  await p.close();
 }
}finally{await browser.close();}
console.log('PREP SUBMIT OK');
