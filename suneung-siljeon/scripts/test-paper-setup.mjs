// 종이 시험에서는 온라인 OMR에만 의미가 있는 설정이 보이지 않습니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>localStorage.setItem('md.naesinPreview','true'));await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.locator('.stage-aid summary').tap();
 assert.equal(await p.inputValue('[name=omr]'),'paper');
 for(const n of ['coach','fix','skipHint'])assert.equal(await p.locator('[name='+n+']').isVisible(),false,'종이 시험에 불필요한 OMR 설정 '+n);
 assert.ok(await p.locator('[name=events]').isVisible());assert.ok(await p.locator('[name=cpt]').isVisible());
 assert.match(await p.locator('.cpbox .muted').innerText(),/목표 문항 번호/);
 await p.selectOption('[name=omr]','digital');for(const n of ['coach','fix','skipHint'])assert.ok(await p.locator('[name='+n+']').isVisible(),n);
 await p.selectOption('[name=coach]','10');await p.selectOption('[name=fix]','tape');await p.selectOption('[name=skipHint]','on');await p.selectOption('[name=omr]','paper');
 await p.selectOption('[name=omr]','digital');assert.equal(await p.inputValue('[name=coach]'),'10');assert.equal(await p.inputValue('[name=fix]'),'tape');assert.equal(await p.inputValue('[name=skipHint]'),'on');
 await p.selectOption('[name=omr]','paper');await p.locator('[data-m=naesin]').tap();await p.waitForSelector('[name=nsub]');assert.equal(await p.inputValue('[name=omr]'),'paper');assert.match(await p.locator('#exam-summary').innerText(),/OMR 없음/);
 await p.locator('.stage-aid summary').tap();assert.equal(await p.locator('[name=coach]').isVisible(),false);
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});assert.deepEqual(violations,[]);}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 console.log('PAPER SETUP OK · actual phone, digital preferences retained, useful paper-only controls, naesin summary');
}finally{await browser.close();}
