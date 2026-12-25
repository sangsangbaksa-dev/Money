// Explicitly abandoned exams must not reappear if the clear/save fails.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const setup=async scope=>{await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]',scope);await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');};
 const stop=async()=>{await p.locator('#stop').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>!document.querySelector('.dlg'));};
 const finish=async()=>{if(await p.locator('#nowstart').isVisible())await p.locator('#nowstart').tap();await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();};
 const draft=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))?.run);
 const failWrites=()=>p.evaluate(()=>{window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')throw Error('fixture blocked');return window.oldSet.call(this,k,v);};});
 const restoreWrites=()=>p.evaluate(()=>{Storage.prototype.setItem=window.oldSet;});
 const verifyStopFailure=async selector=>{
  const before=await draft();await failWrites();await stop();
  assert.equal(await p.getAttribute('body','data-view'),'exam','storage failure abandoned the in-memory exam');
  assert.ok(await p.locator(selector).isVisible());assert.match(await p.locator('.toast,#exam-notice').last().textContent(),/저장|종료/);
  const current=await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run;});
  assert.equal(current.i,before.i);assert.deepEqual(JSON.parse(JSON.stringify(current.done)),before.done);assert.equal(current.queue[before.i].t0,before.queue[before.i].t0);
  assert.deepEqual(await draft(),before);
  await restoreWrites();await stop();
 };
 await setup('one');await verifyStopFailure('#submit');await p.waitForFunction(()=>document.body.dataset.view==='home');assert.equal(await draft(),undefined);
 await p.reload();await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),0);
 await setup('fourth');await finish();await p.waitForSelector('.breakv');await verifyStopFailure('.breakv');await p.waitForSelector('#paste');assert.match(await p.inputValue('#ttl'),/한국사/);
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');
 await setup('fourth');await finish();await p.waitForSelector('.breakv');await p.locator('#skip').tap();await p.waitForSelector('#submit');
 await verifyStopFailure('#submit');await p.waitForSelector('#paste');assert.match(await p.inputValue('#ttl'),/한국사/);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 assert.deepEqual(errors,[]);console.log('EXAM STOP ROLLBACK OK');
}finally{await browser.close();}
