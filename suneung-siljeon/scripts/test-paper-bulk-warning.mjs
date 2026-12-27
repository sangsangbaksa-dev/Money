// 종이 답안지에서 복사한 두 입력의 경고가 섞이지 않고, 새로고침 뒤에도 확인할 수 있어야 합니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').click();await p.waitForSelector('.watch-only');
 await p.keyboard.press('?');assert.equal(await p.locator('.keysheet').count(),0,'OMR 없는 화면에서 OMR 단축키가 열림');
 await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#grade-btn');
 await p.fill('#paste','1'.repeat(45));await p.fill('#paste','홀수형 '+ '1'.repeat(45)+'\n짝수형 '+ '2'.repeat(45));
 const warning=await p.locator('#keymsg').innerText();assert.match(warning,/채우지 않았습니다/);assert.ok(await p.locator('#keymsg.bulk-warning').count());
 await p.fill('#mine','1-1'+'1'.repeat(42));assert.equal(await p.locator('#keymsg').innerText(),warning,'내 답 입력으로 정답 경고가 사라짐');
 assert.match(await p.locator('#minemsg').innerText(),/내 답 44문항.*미응답 1/);
 await p.reload();await p.waitForSelector('#grade-btn');assert.equal(await p.locator('#keymsg').innerText(),warning,'새로고침 뒤 경고 사라짐');
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const issues=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});assert.deepEqual(issues,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 await p.click('#grade-btn');await p.waitForSelector('.dlg');assert.match(await p.locator('.dlg').innerText(),/붙여넣기.*정답.*확인/);await p.click('.dlg [data-a="0"]');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);assert.equal(await p.evaluate(()=>document.activeElement.id),'paste');
 await p.fill('#mine','잘못 복사한 글');assert.match(await p.locator('#minemsg').innerText(),/내 답을 읽을 수 없습니다/);
 await p.fill('#mine','1'.repeat(46));const mineWarn=await p.locator('#minemsg').innerText();assert.match(mineWarn,/1개 더 입력/);
 await p.fill('#paste','1'.repeat(45));assert.equal(await p.locator('#minemsg').innerText(),mineWarn);
 await p.reload();await p.waitForSelector('#grade-btn');assert.equal(await p.locator('#minemsg').innerText(),mineWarn);assert.ok(await p.locator('#minemsg.bulk-warning').count());
 await p.click('#grade-btn');await p.waitForSelector('.dlg');assert.match(await p.locator('.dlg').innerText(),/붙여넣기.*내 답.*확인/);await p.click('.dlg [data-a="0"]');assert.equal(await p.evaluate(()=>document.activeElement.id),'mine');
 await p.fill('#mine','1-1'+'1'.repeat(42));
 await p.fill('#paste','1'.repeat(44));assert.match(await p.locator('#keymsg').innerText(),/기존 입력은 유지/);
 await p.click('#grade-btn');await p.waitForSelector('.dlg');assert.match(await p.locator('.dlg').innerText(),/붙여넣기.*정답.*확인/);await p.click('.dlg [data-a="0"]');
 await p.fill('#paste','1'.repeat(45));await p.click('#grade-btn');await p.waitForSelector('.scorebig');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0].right),44);assert.deepEqual(errors,[]);console.log('PAPER BULK WARNING OK: separate, durable warning, explicit confirmation, no shifted answers, no OMR shortcuts');
}finally{await browser.close();}
