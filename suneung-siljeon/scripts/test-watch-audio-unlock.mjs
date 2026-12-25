// 화면을 다시 켰을 때 브라우저가 소리를 막으면 종이 시험에서 필요한 조치를 보여 줍니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{const Native=window.AudioContext;window.testSoundState='suspended';window.testAllowSound=false;window.AudioContext=class extends Native{get state(){return window.testSoundState;}resume(){if(window.testAllowSound){window.testSoundState='running';return super.resume();}return Promise.resolve();}};});
 const start=async(subject='kor',voice='bell')=>{await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',subject);await p.selectOption('[name=voice]',voice);await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('.watch-only');};
 await start();const warning=p.locator('#audio-warning');assert.ok(await warning.count(),'소리 차단 상태 안내가 없음');await warning.waitFor({state:'visible'});assert.match(await warning.innerText(),/소리.*다시/);
 const stamp=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0);
 await p.evaluate(()=>{window.testAllowSound=true;});await p.locator('#audio-resume').tap();await warning.waitFor({state:'hidden'});
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0),stamp);
 await p.evaluate(()=>{window.testSoundState='closed';window.testAllowSound=false;});await warning.waitFor({state:'visible'});assert.equal(await p.locator('#audio-resume').isVisible(),false);
 await p.evaluate(()=>{window.testSoundState='interrupted';});await p.locator('#audio-resume').waitFor({state:'visible'});
 await p.locator('#mute').tap();await warning.waitFor({state:'hidden'});await p.locator('#mute').tap();await warning.waitFor({state:'visible'});
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});assert.deepEqual(violations,[]);}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.locator('#stop').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');
 await start('eng');await p.waitForFunction(()=>!document.getElementById('lchip').hidden);assert.equal(await warning.isVisible(),false,'영어 듣기 중에는 소리를 켜라고 방해하지 않음');
 await p.locator('#stop').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');await start('kor','off');assert.equal(await warning.isVisible(),false,'화면 안내만 선택한 경우 소리를 켜라고 하지 않음');
 await p.locator('#stop').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');await start('kor','original');await p.waitForTimeout(1000);assert.equal(await warning.isVisible(),false,'원본이 없는 실제 녹음 전용 모드에서는 잘못된 소리 안내를 띄우지 않음');
 assert.deepEqual(errors,[]);console.log('WATCH AUDIO UNLOCK OK · simulated suspended/interrupted, gesture, mute, English listening and unchanged timer');
}finally{await browser.close();}
