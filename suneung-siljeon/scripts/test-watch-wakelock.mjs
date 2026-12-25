// 휴대폰 시험 시계가 잠금 요청 거절을 감추지 않고 복귀 후 다시 없어지는지 실제 Chromium으로 확인합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 for(const supported of [true,false]){
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(s=>{window.allowWake=false;Object.defineProperty(navigator,'wakeLock',{configurable:true,value:s?{request:async()=>{if(!window.allowWake)throw Error('denied');const l=new EventTarget();l.released=false;l.release=async()=>{l.released=true;l.dispatchEvent(new Event('release'));};return l;}}:undefined});},supported);
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.equal(await p.inputValue('[name=omr]'),'paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('.watch-only');
  const warning=p.locator('#wake-warning');await warning.waitFor();assert.match(await warning.innerText(),supported?/방지를 켜지 못했습니다/:/지원하지 않습니다/);
  const t0=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0);const remain=await p.locator('#remain').textContent();await p.waitForFunction(r=>document.querySelector('#remain').textContent!==r,remain,{timeout:5000});
  if(supported){await p.evaluate(()=>{window.allowWake=true;document.dispatchEvent(new Event('visibilitychange'));});await warning.waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0),t0);}
  if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const r=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return a.violations.map(v=>v.id);});assert.deepEqual(r,[]);}
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);await p.close();
 }
 console.log('WATCH WAKE LOCK OK: unsupported/denied notice, recovery, time continues');
}finally{await browser.close();}
