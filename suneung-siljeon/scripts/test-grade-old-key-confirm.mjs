import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 async function setup(){
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(()=>{if(localStorage.getItem('md.mig'))return;for(const [k,v] of Object.entries({mig:1,seenWelcome:true,'key.hist.':{key:Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,'5'])),pts:{1:2.5}}}))localStorage.setItem('md.'+k,JSON.stringify(v));});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','hist');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#submit');await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#oldkey');return {p,errors};
 }
 const get=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0].gradeDraft);
 const {p,errors}=await setup();
 await p.fill('#paste','1'.repeat(20));await p.fill('#kt [data-p="1"]','3');await p.fill('#mine','2'.repeat(20));
 const original=await get(p);await p.click('#oldkey');await p.waitForSelector('.dlg');await p.click('.dlg [data-a="0"]');
 assert.deepEqual(await get(p),original);assert.equal(await p.inputValue('#paste'),'1'.repeat(20));assert.equal(await p.inputValue('#mine'),'2'.repeat(20));
 // A later input event during the confirmation invalidates the earlier action.
 await p.click('#oldkey');await p.waitForSelector('.dlg');
 await p.evaluate(()=>{const input=document.querySelector('#paste');input.value='3'.repeat(20);input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));});
 const changed=await get(p);await p.click('.dlg [data-a="1"]');
 assert.deepEqual(await get(p),changed);assert.equal(changed.key[1],'3');assert.equal(await p.locator('#oldkey').count(),1);
 await p.click('#oldkey');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>!document.querySelector('#oldkey'));
 const loaded=await get(p);assert.equal(loaded.key[1],'5');assert.equal(+loaded.pts[1],2.5);assert.equal(loaded.mine[1],'2');assert.equal(loaded.fields.paste,'');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'paste');assert.deepEqual(errors,[]);
 // Nothing to overwrite: previous answers can still be loaded with one tap.
 const empty=await setup();await empty.p.click('#oldkey');await empty.p.waitForFunction(()=>!document.querySelector('#oldkey'));assert.equal(await empty.p.locator('.dlg').count(),0);assert.equal((await get(empty.p)).key[1],'5');assert.deepEqual(empty.errors,[]);
 console.log('GRADE OLD KEY CONFIRM OK · current answer/points preserved on cancellation and revision conflict, explicit restore, empty one tap');
}finally{await browser.close();}
