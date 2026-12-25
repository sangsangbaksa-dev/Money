// OMR 없이 종이에 푸는 학생은 점수 없이 끝내거나 입력을 보존하고 나중에 채점할 수 있습니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const setup=async scope=>{await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.equal(await p.inputValue('[name=omr]'),'paper');await p.selectOption('[name=scope]',scope);if(scope==='one')await p.selectOption('[name=subject]','kor');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');};
 const finish=async()=>{await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();};
 const count=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length);
 await setup('one');await finish();await p.waitForSelector('#paste');assert.ok(await p.locator('#grade-later').isVisible(),'나중에 채점하는 명시적 선택이 없음');
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const issues=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>v.id);});assert.deepEqual(issues,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 if(process.env.DEFER_SHOTS)await p.screenshot({path:'/tmp/waldo-paper-defer.png'});
 await p.fill('#paste','1'.repeat(45));await p.fill('#mine','1-1'+'1'.repeat(42));await p.locator('#grade-later').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');assert.equal(await count(),0);
 await p.reload();await p.waitForFunction(()=>document.body.dataset.view==='home');await p.goto('http://localhost/#setup');await p.locator('#resume').tap();await p.waitForSelector('#paste');assert.equal(await p.inputValue('#paste'),'1'.repeat(45));assert.equal(await p.inputValue('#mine'),'1-1'+'1'.repeat(42));
 await p.locator('#grade-skip').tap();await p.waitForSelector('.dlg');await p.locator('.dlg [data-a="0"]').tap();assert.equal(await p.inputValue('#mine'),'1-1'+'1'.repeat(42));assert.equal(await count(),0);
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');assert.equal(await count(),0);await p.reload();await p.goto('http://localhost/#setup');assert.equal(await p.locator('#resume').count(),0);
 // 하루 시험에서 한 과목만 채점하지 않고 다음 과목의 답과 기록은 보존합니다.
 await setup('fourth');await finish();await p.waitForSelector('.breakv');await p.locator('#skip').tap();await p.waitForSelector('#submit');if(await p.locator('#nowstart').isVisible())await p.locator('#nowstart').tap();await finish();await p.waitForSelector('.breakv');await p.locator('#stop').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#paste');assert.match(await p.locator('#ttl').inputValue(),/한국사/);
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.querySelector('#ttl')?.value.includes('통합사회'));await p.reload();await p.waitForFunction(()=>document.querySelector('#ttl')?.value.includes('통합사회'));
 await p.fill('#paste','1'.repeat(25));await p.fill('#mine','1'.repeat(25));await p.locator('#grade-btn').tap();await p.waitForSelector('.scorebig');assert.equal(await count(),1);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).map(r=>[r.subject,r.right])),[['통합사회',25]]);
 assert.deepEqual(errors,[]);console.log('PAPER DEFER OK: deferred draft recovery, cancel skip, no fake score, next subject kept');
}finally{await browser.close();}
