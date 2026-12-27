// 종일 종이 시험 뒤 남은 과목을 한 번에 종료할 수 있고 이미 저장한 점수는 유지합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]','fourth');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();
 for(let i=0;i<3;i++){await p.waitForSelector('#submit');if(await p.locator('#nowstart').isVisible())await p.locator('#nowstart').tap();await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();if(i<2){await p.waitForSelector('.breakv');await p.locator('#skip').tap();}}
 await p.waitForSelector('#paste');assert.match(await p.locator('#grade-skip-all').innerText(),/3.*과목/);
 await p.fill('#paste','1'.repeat(20));await p.fill('#mine','1'.repeat(20));await p.locator('#grade-btn').tap();await p.waitForSelector('.scorebig');await p.locator('#next').tap();await p.waitForSelector('#paste');
 const records=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));assert.equal(records.length,1);assert.equal(records[0].subject,'한국사');
 await p.fill('#paste','1'.repeat(25));await p.fill('#mine','1'.repeat(25));
 const all=p.locator('#grade-skip-all');assert.match(await all.innerText(),/2.*과목/);
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(x=>x.id);});assert.deepEqual(violations,[]);}
 await all.tap();await p.locator('.dlg [data-a="0"]').tap();assert.equal(await p.inputValue('#mine'),'1'.repeat(25));
 // 저장 공간 장애로 종료 상태를 쓰지 못해도 입력을 지우지 않습니다.
 await p.evaluate(()=>{window.oldSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')throw Error('fixture quota');return window.oldSetItem.call(this,k,v);};});
 await all.tap();await p.locator('.dlg [data-a="1"]').tap();assert.ok(await all.isVisible());assert.equal(await p.inputValue('#mine'),'1'.repeat(25));
 await p.evaluate(()=>{Storage.prototype.setItem=window.oldSetItem;});
 await all.tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))),records);
 await p.reload();await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),0);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))),null);
 assert.deepEqual(errors,[]);console.log('PAPER FINISH OK · 3 completed subjects, prior result retained, cancel and quota rollback, no phantom records');
}finally{await browser.close();}
