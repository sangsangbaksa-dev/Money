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
 // 2026-12-26에 한 번, 누른 뒤 확인 창이 안 떠 실패했습니다. 다시 나면 누름이 단추에 닿았는지(taps), 단추가 꺼져 있었는지, 답안이 이 탭의 것인지(current) 로그에 남깁니다. 검사 기준은 그대로입니다.
 await p.evaluate(()=>{window.taps=[];for(const n of ['touchend','click'])document.addEventListener(n,e=>window.taps.push([n,Math.round(performance.now()),e.target.id||e.target.className||e.target.tagName]),true);});
 await p.locator('#submit').tap();
 await p.locator('.dlg [data-a="1"]').tap().catch(async e=>{console.log('확인 창 없음',JSON.stringify(await p.evaluate(async()=>{const b=document.getElementById('submit'),r=b?.getBoundingClientRect();return {taps:window.taps,view:document.body.dataset.view,phase:document.getElementById('phase')?.textContent,disabled:b?.disabled,top:r&&Math.round(r.top),current:(await import('/js/exam/draft.js')).isCurrent()};})));throw e;});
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
