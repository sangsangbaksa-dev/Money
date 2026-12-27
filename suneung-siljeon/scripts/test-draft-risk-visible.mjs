// An unresolved save failure stays visible after the transient toast disappears and through scoring.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');
 const warning=p.locator('#draft-warning');assert.equal(await warning.isVisible(),false);
 await p.evaluate(async()=>{window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')throw Error('fixture blocked');return window.oldSet.call(this,k,v);};(await import('/js/exam/draft.js')).saveRun(true);});
 await warning.waitFor({state:'visible',timeout:2000});assert.match(await warning.textContent(),/저장/);
 await p.evaluate(()=>{document.getElementById('exam-notice').hidden=true;});assert.ok(await warning.isVisible());
 await p.locator('#draft-retry').tap();assert.ok(await warning.isVisible());
 const geometry=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,height:document.getElementById('draft-retry').getBoundingClientRect().height,warning:document.getElementById('draft-warning').getBoundingClientRect().toJSON()}));assert.ok(geometry.scroll<=geometry.width+1&&geometry.height>=44,JSON.stringify(geometry));
 // A normal touch still opens exactly one confirmation, and cancelling
 // does not change the exam record. Then reproduce a real compatibility click
 // retargeted by an urgent notice arriving just after the accepted touchend.
 await p.locator('#submit').tap();await p.locator('.dlg [data-a="0"]').tap();
 assert.equal(await p.evaluate(()=>document.body.dataset.view),'exam');assert.equal(await p.locator('.dlg').count(),0);
 // A moved/cancelled touch cannot be recovered as a submission.
 const cdp=await p.context().newCDPSession(p);
 await p.locator('#submit').scrollIntoViewIfNeeded();
 const center=async()=>{const r=await p.locator('#submit').boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2};};
 let point=await center();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});assert.equal(await p.locator('.dlg').count(),0);
 point=await center();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x,y:point.y-50}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert.equal(await p.locator('.dlg').count(),0);
 // A click retargeted to a different interactive control is not redirected.
 await p.evaluate(async()=>{
   const {toast}=await import('/js/core/ui.js');window.altClicks=0;
   document.getElementById('exam-notice').hidden=true;
   document.addEventListener('touchend',e=>{
     if(!e.isTrusted||e.target.id!=='submit')return;
     const touch=e.changedTouches[0],alt=document.createElement('button');
     alt.id='fixture-other-control';alt.textContent='다른 제어';alt.style.cssText=`position:fixed;z-index:9999;left:${touch.clientX-25}px;top:${touch.clientY-25}px;width:50px;height:50px`;
     alt.onclick=()=>window.altClicks++;document.querySelector('#app').append(alt);
     toast('시험을 임시 저장할 수 없습니다. 저장 공간을 확인해 주세요.');
   },{capture:true,once:true});
 });
 await p.locator('#submit').tap();await p.waitForFunction(()=>window.altClicks===1);
 assert.equal(await p.locator('.dlg').count(),0);await p.evaluate(()=>document.getElementById('fixture-other-control').remove());
 // Native keyboard activation still opens the ordinary confirmation.
 await p.locator('#submit').press('Enter');await p.locator('.dlg [data-a="0"]').tap();
 assert.equal(await p.locator('.dlg').count(),0);
 await p.evaluate(async()=>{
   document.getElementById('exam-notice').hidden=true;
   const {toast}=await import('/js/core/ui.js');window.taps=[];
   const top=()=>document.getElementById('submit')?.getBoundingClientRect().top;
   for(const n of ['touchend','click'])document.addEventListener(n,e=>window.taps.push({type:n, target:e.target.id||e.target.tagName,trusted:e.isTrusted,top:top()}),true);
   document.addEventListener('touchend',e=>{
     if(!e.isTrusted||e.target.id!=='submit')return;
     const before=top();toast('시험을 임시 저장할 수 없습니다. 저장 공간을 확인하고 채점 전까지 탭을 열어 두세요. 답안 또는 일부 필기를 임시 저장하지 못했습니다. 저장 공간을 확보한 뒤 다시 저장을 눌러 주세요. 저장하지 않은 답안은 이 탭을 닫으면 복원하지 못할 수 있습니다. 시험 시간은 계속 흐릅니다.');
     window.submitShift={before,after:top()};
   },{capture:true,once:true});
 });
 await p.locator('#submit').tap();
 await p.waitForSelector('.dlg [data-a="1"]');
 const intent=await p.evaluate(()=>({shift:window.submitShift,taps:window.taps}));
 assert.ok(intent.shift.after>intent.shift.before+20,JSON.stringify(intent));
 assert.ok(intent.taps.some(e=>e.type==='touchend'&&e.target==='submit'&&e.trusted),JSON.stringify(intent));
 assert.ok(intent.taps.some(e=>e.type==='click'&&e.target!=='submit'&&e.trusted),JSON.stringify(intent));
 assert.equal(await p.locator('.dlg').count(),1);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 await p.locator('.dlg [data-a="1"]').tap();
 await p.waitForSelector('#paste');await warning.waitFor({state:'visible',timeout:2000});
 await p.fill('#paste','1'.repeat(45));await p.fill('#mine','2'.repeat(45));assert.ok(await warning.isVisible());
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const issues=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>v.id);});assert.deepEqual(issues,[]);}
 await p.evaluate(()=>{Storage.prototype.setItem=window.oldSet;});await p.locator('#draft-retry').tap();assert.equal(await warning.isVisible(),false);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0].gradeDraft.fields.mine),'2'.repeat(45));
 await p.reload();await p.waitForSelector('#paste');assert.equal(await p.inputValue('#mine'),'2'.repeat(45));assert.equal(await warning.isVisible(),false);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 await p.evaluate(()=>{window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')throw Error('fixture blocked');return window.oldSet.call(this,k,v);};});
 await p.fill('#mine','3'.repeat(45));assert.ok(await warning.isVisible());
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();
 assert.ok(await warning.isVisible(),'채점 건너뛰기 저장 실패 뒤 기존 입력의 저장 위험 표시가 사라짐');
 assert.equal(await p.inputValue('#mine'),'3'.repeat(45));
 await p.evaluate(()=>{Storage.prototype.setItem=window.oldSet;});await p.locator('#draft-retry').tap();assert.equal(await warning.isVisible(),false);
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','digital');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#omr');
 const focusResult=await p.evaluate(async()=>{
  const b=document.querySelector('#omr .b[data-q="25"][data-v="1"]'),h=document.querySelector('.examtop');
  b.focus({preventScroll:true});window.scrollBy(0,b.getBoundingClientRect().top-h.getBoundingClientRect().bottom-12);
  const read=()=>({top:b.getBoundingClientRect().top,header:h.getBoundingClientRect().bottom,focused:document.activeElement===b});
  const before=read();window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')throw Error('fixture blocked');return window.oldSet.call(this,k,v);};
  (await import('/js/exam/draft.js')).saveRun(true);await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
  const after=read();Storage.prototype.setItem=window.oldSet;return {before,after};
 });
 assert.ok(focusResult.before.focused&&focusResult.before.top>=focusResult.before.header&&focusResult.after.focused&&focusResult.after.top>=focusResult.after.header,JSON.stringify(focusResult));
 await p.locator('#draft-retry').tap();assert.equal(await warning.isVisible(),false);
 assert.deepEqual(errors,[]);console.log('DRAFT RISK VISIBLE OK');
}finally{await browser.close();}
