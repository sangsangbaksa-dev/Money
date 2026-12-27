// Local Chromium pointer events: an unrelated touch must not add points or end an accepted stroke.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:768,height:1024},hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'kor',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});});
 await p.click('[data-jump=id]');await p.click('#omr-pen');await p.locator('#exam-notice').waitFor({state:'hidden'});
 const cell=p.locator('[data-ink=nm] .ink-layer');
 const r=await cell.boundingBox();
 const event=(type,id,x,y,primary=id===1)=>cell.dispatchEvent(type,{pointerId:id,isPrimary:primary,pointerType:'touch',clientX:r.x+r.width*x,clientY:r.y+r.height*y,button:0,buttons:type==='pointerup'?0:1,bubbles:true,cancelable:true});
 const recorded=()=>p.evaluate(async()=>(await import('/js/core/state.js')).S.curSess.idInk?.nm||[]);
 // The second contact is not the owner, even if it starts in the same field.
 await event('pointerdown',1,.2,.5);await event('pointermove',1,.3,.55);
 await event('pointerdown',2,.9,.9);await event('pointermove',2,.95,.95);await event('pointerup',2,.95,.95);
 assert.equal(await cell.getAttribute('data-ink-active'),'','unrelated pointer prematurely ended the active stroke');
 assert.deepEqual(await recorded(),[],'unrelated pointer committed the stroke');
 await event('pointermove',1,.4,.45);await event('pointerup',1,.4,.45);
 assert.equal(await cell.getAttribute('data-ink-active'),null);
 const line=(await recorded())[0];assert.equal((await recorded()).length,1);assert.ok(line.length>=6);
 // Only the first contact's x/y ranges may remain; unrelated palm points would be close to the outer edge.
 const xs=line.filter((_,i)=>i%2===0),ys=line.filter((_,i)=>i%2===1);
 assert.ok(xs.every(x=>x>=32.8&&x<=66.2)&&ys.every(y=>y>=18.7&&y<=23.3),JSON.stringify(line));
 assert.deepEqual(await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun'));return d.run.queue[d.run.i].idInk.nm[0];}),line);
 // A new contact can now draw, and unrelated capture loss must not terminate it.
 await event('pointerdown',2,.25,.5,false);await event('lostpointercapture',1,.25,.5,true);
 assert.equal(await cell.getAttribute('data-ink-active'),'');await event('pointermove',2,.35,.5,false);await event('pointercancel',2,.35,.5,false);
 assert.equal((await recorded()).length,2);assert.equal(await cell.getAttribute('data-ink-active'),null);
 // Clear using another control while an accepted contact is still down.
 await event('pointerdown',4,.25,.5);await event('pointermove',4,.35,.55);await p.click('#omr-wipe');
 assert.equal(await cell.getAttribute('data-ink-active'),null,'erase must cancel an in-progress stroke');
 await event('pointerup',4,.35,.55);assert.deepEqual(await recorded(),[],'releasing an erased stroke must not recreate it');
 assert.equal(await cell.locator('path').count(),0);
 assert.deepEqual(errors,[]);console.log('INK POINTER OWNER OK');
}finally{await browser.close();}
