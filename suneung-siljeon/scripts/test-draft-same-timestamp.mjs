// 같은 밀리초의 탭 인계라도 기존 탭이 동시에 시험을 계속하지 않아야 합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const c=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const a=await c.newPage(),b=await c.newPage(),errors=[];for(const p of [a,b])p.on('pageerror',e=>errors.push(e.message));
 await a.goto('http://localhost/#setup');await a.waitForSelector('#f');await a.selectOption('[name=omr]','paper');await a.selectOption('[name=scope]','one');await a.selectOption('[name=voice]','off');await a.selectOption('[name=noise]','off');await a.click('#f [type=submit]');await a.waitForSelector('.watch-only');
 const before=await a.evaluate(async()=>{const {saveRun}=await import('/js/exam/draft.js');const {S}=await import('/js/core/state.js');const time=Date.now();Date.now=()=>time;S.run.queue[0].awayAt=null;saveRun(true);return {time,raw:localStorage.getItem('md.examRun')};});
 await b.addInitScript(time=>{Date.now=()=>time;},before.time);
 await b.goto('http://localhost/#exam');await b.waitForSelector('.watch-only');
 const after=await b.evaluate(()=>localStorage.getItem('md.examRun'));
 assert.notEqual(after,before.raw,'동일 밀리초에 같은 시험을 복원할 때 인계 기록이 바뀌지 않음');
 await a.waitForFunction(()=>document.body.dataset.view==='home',{},{timeout:5000});
 assert.equal(await b.locator('.watch-only').isVisible(),true);assert.deepEqual(errors,[]);console.log('DRAFT SAME TIMESTAMP OK · previous tab relinquishes exam');
}finally{await browser.close();}
