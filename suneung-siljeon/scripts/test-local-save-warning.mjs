// Device-only unsaved study edits must remain visible across view changes.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 for(const [w,h,theme] of [[320,568,'dark'],[390,844,'light'],[1280,800,'dark']]){
  const p=await browser.newPage({viewport:{width:w,height:h},colorScheme:theme,serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.goto('http://localhost/#home');await p.waitForSelector('#app > *');
  const warning=p.locator('#local-save-warning');assert.equal(await warning.isVisible(),false);
  await p.evaluate(async()=>{const {store}=await import('/js/core/store.js');window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.cards')throw Error('fixture quota');return window.oldSet.call(this,k,v);};store.set('cards',[{id:'card',front:'가상 입력',back:'답'}]);});
  await warning.waitFor({state:'visible',timeout:2000});
  await p.evaluate(()=>document.querySelectorAll('.toast').forEach(x=>x.remove()));assert.ok(await warning.isVisible());
  await p.evaluate(()=>location.hash='study');await p.waitForFunction(()=>document.body.dataset.view==='study');assert.ok(await warning.isVisible());
  await p.locator('#local-save-retry').click();assert.ok(await warning.isVisible());assert.equal(await p.evaluate(()=>localStorage.getItem('md.cards')),null);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.getElementById('local-save-retry').getBoundingClientRect().height>=44));
  if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const issues=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>v.id);});assert.deepEqual(issues,[]);}
  await p.evaluate(()=>location.hash='setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#submit');assert.equal(await warning.isVisible(),false,'공부 저장 문제 안내가 진행 중인 시험을 방해함');
  await p.click('#stop');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>document.body.dataset.view==='home');assert.ok(await warning.isVisible());
  await p.evaluate(()=>{Storage.prototype.setItem=window.oldSet;});await p.locator('#local-save-retry').click();assert.equal(await warning.isVisible(),false);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.cards'))[0].front),'가상 입력');
  assert.deepEqual(errors,[]);console.log('PASS LOCAL SAVE WARNING',w,h,theme);await p.close();
 }
}finally{await browser.close();}
