// 설정 화면을 바꾸거나 나갈 때 이전 레이아웃 감시가 계속 남지 않도록 확인합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),browser=await chromium.launch();
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{const Native=window.ResizeObserver;window.stageObservers=new Set();window.ResizeObserver=class extends Native{observe(el,...opts){if(el.classList.contains('stage-scroll'))stageObservers.add(this);return super.observe(el,...opts);}disconnect(){stageObservers.delete(this);return super.disconnect();}};});
 await p.addInitScript(()=>localStorage.setItem('md.naesinPreview','true'));await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 const count=()=>p.evaluate(()=>stageObservers.size);assert.equal(await count(),1);
 for(let i=0;i<4;i++){await p.selectOption('[name=sys]','y27');await p.selectOption('[name=sys]','y28');await p.click('[data-m=naesin]');await p.click('[data-m=suneung]');}
 assert.equal(await count(),1,'이전 설정 레이아웃 감시가 계속 남음');
 await p.evaluate(()=>location.hash='home');await p.waitForFunction(()=>document.body.dataset.view==='home');assert.equal(await count(),0);
 await p.evaluate(()=>location.hash='setup');await p.waitForSelector('#f');assert.equal(await count(),1);
 assert.deepEqual(errors,[]);console.log('SETUP OBSERVER OK · 16 rebuilds keep only the active observer; navigation releases');
}finally{await browser.close();}
