import { waitForResolved } from './wait-resolved.mjs';
// 다른 탭에서 보는 예전 체제의 시험을 다시 읽더라도 현재 설정의 2028 체제는 그대로 유지합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const old=await context.newPage(),current=await context.newPage(),errors=[];for(const p of [old,current])p.on('pageerror',e=>errors.push(e.message));
 await old.goto('http://localhost/#setup');await old.waitForSelector('#f');await old.selectOption('[name=sys]','y27');await old.waitForFunction(()=>document.querySelector('[name=sys]').value==='y27');
 await old.selectOption('[name=scope]','one');await old.selectOption('[name=subject]','kor');await old.selectOption('[name=noise]','off');await old.selectOption('[name=voice]','off');await old.selectOption('[name=omr]','paper');await old.click('#f [type=submit]');await old.waitForSelector('.watch-only');
 await current.goto('http://localhost/#setup');await current.waitForSelector('#f');assert.ok(await current.locator('#resume').isVisible());
 await current.selectOption('[name=sys]','y28');await current.waitForFunction(()=>document.querySelector('[name=sys]')?.value==='y28');assert.equal(await current.evaluate(async()=>(await import('/js/core/state.js')).S.SYSK),'y28');
 // 기존 교시 키는 그대로이고 다른 탭의 정상 저장만 일어납니다.
 await old.evaluate(async()=>{const {saveRun}=await import('/js/exam/draft.js');saveRun(true);});
 await waitForResolved(current, async()=>(await import('/js/core/state.js')).S.SYSK==='y27');
 assert.equal(await current.inputValue('[name=sys]'),'y28');
 await current.selectOption('[name=subject]','tam1');
 assert.match(await current.locator('#exam-summary').innerText(),/통합사회.*25문항.*40분/s);
 assert.match(await current.locator('#exam-schedule').innerText(),/15:35.*16:15/);
 await current.selectOption('[name=scope]','day5');
 assert.match(await current.locator('#exam-summary').innerText(),/1~5교시.*7과목/s);
 assert.match(await current.locator('#exam-schedule').innerText(),/17:45|18:00|18:05/);
 assert.deepEqual(errors,[]);
 console.log('SETUP CROSS TAB OK · 2028 preview isolated from 2027 restored run');
}finally{await browser.close();}
