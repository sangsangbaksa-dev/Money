// 시험 시작 전에 선택한 교시의 실제 원본 파일 현황을 표시합니다. 가상 파일만 사용합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:320,height:568},screen:{width:320,height:568},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');
 const status=p.locator('#exam-audio-readiness');assert.ok(await status.count(),'시험 시작 버튼에 방송 파일 확인 상태 없음');
 await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('0/2'));assert.equal(await status.innerText(),'연습용 방송으로 진행합니다');
 await p.selectOption('[name=voice]','original');assert.match(await status.innerText(),/원본 파일 없음.*화면 안내/);assert.match(await p.locator('#original-count').innerText(),/0\/2/);
 if(process.env.PREFLIGHT_SHOTS)await p.screenshot({path:'/tmp/waldo-audio-preflight.png'});
 await p.selectOption('[name=voice]','off');assert.equal(await status.isVisible(),false);
 await p.selectOption('[name=voice]','original');await p.evaluate(async()=>{const {deviceDatabase}=await import('/js/lib/device-db.js');const name=await deviceDatabase('-exam-audio');await new Promise((resolve,reject)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(new Uint8Array([1,2,3]).buffer,5);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error)};req.onerror=()=>reject(req.error)});});
 await p.reload();await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','original');await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('1/2'));assert.match(await status.innerText(),/화면 안내/);
 await p.selectOption('[name=subject]','eng');await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('0/1'));
 await p.selectOption('[name=scope]','day');await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('1/11'));
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.selectOriginals(false);});await p.waitForFunction(()=>document.querySelector('#exam-audio-readiness').textContent.includes('꺼짐'));assert.match(await p.locator('#original-count').innerText(),/1\/2/,'원본 사용을 꺼도 보관 파일 수는 유지');
 await p.locator('.bc-level-btn').tap();await p.locator('.bc-level input[type=range]').fill('0');await p.waitForFunction(()=>document.querySelector('#exam-audio-readiness').textContent.includes('0%'));
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const r=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});assert.deepEqual(r,[]);}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);console.log('AUDIO PREFLIGHT OK · selected range, original-only, partial, English start excluded, disabled, volume zero');
}finally{await browser.close();}
