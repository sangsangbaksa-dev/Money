import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',now=Date.parse(date+'T12:00:00+09:00');
 await p.clock.setFixedTime(new Date(now));await p.addInitScript(()=>{if(!localStorage.getItem('md.mig')){localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.study','null');}});
 await p.goto('http://localhost/#study');await p.waitForSelector('#add');
 const disk=k=>p.evaluate(k=>localStorage.getItem('md.'+k),k),set=(k,raw)=>p.evaluate(({k,raw})=>raw===null?localStorage.removeItem('md.'+k):localStorage.setItem('md.'+k,raw),{k,raw});
 const render=async(view,sel)=>{await p.goto('http://localhost/#'+view);await p.reload();await p.waitForSelector(sel);};
 const add=async()=>{await p.click('#add');await p.fill('.dlg [name=m]','5');await p.locator('.dlg form .btn.pri').click();};
 const unknown=()=>p.evaluate(async()=>{const m=await import('/js/domain/model.js');return m.studyCoverage('2026-12-26').incomplete;});
 assert.equal(await unknown(),true);assert.match(await p.locator('#study-today-title').textContent(),/시간 미확인/);
 await add();assert.equal(await disk('study'),'null');assert.equal(await p.locator('.dlg [name=m]').inputValue(),'5');await p.click('.dlg [data-x]');
 // A legitimate removal of the key and explicit [] both mean known empty.
 for(const raw of [null,'[]']){await set('study',raw);await render('study','#add');assert.equal(await unknown(),false);await add();assert.equal(JSON.parse(await disk('study')).length,1);}
 await set('study','{}');await render('study','#add');assert.equal(await unknown(),true);await add();assert.equal(await disk('study'),'{}');await p.click('.dlg [data-x]');
 await set('study','[]');
 // Even a failed legacy write leaving null only in the effective in-memory
 // snapshot is not proof of an empty ledger.
 await p.evaluate(async()=>{const {store}=await import('/js/core/store.js'),put=Storage.prototype.setItem;window.unblock=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.study')throw new DOMException('fixture full','QuotaExceededError');return put.call(this,k,v);};store.set('study',null);});
 assert.equal(await disk('study'),'[]');assert.equal(await unknown(),true);
 await p.evaluate(async()=>{window.unblock();(await import('/js/core/store.js')).store.set('study',[]);});assert.equal(await unknown(),false);
 const pomo={sid:'p1',phase:'focus',subject:'수학',start:now-120000,dur:1500,left:1380,days:{[date]:120},paused:true,pausedAt:now,cycle:1,pendingSave:{at:now,full:false,stop:true}};
 for(const raw of ['null','{}']){
   await set('st.pomo',raw);await set('st.pomoRun',JSON.stringify(pomo));await render('st-pomo','#st-pstop');
   assert.match(await p.locator('#app').textContent(),/집중 기록.*미확인/);assert.doesNotMatch(await p.locator('#app').textContent(),/오늘 기록이 아직 없습니다/);
   await p.click('#st-pstop');assert.equal(await disk('st.pomo'),raw);assert.ok(JSON.parse(await disk('st.pomoRun')).pendingSave);
 }
 for(const raw of [null,'[]']){
   await set('st.pomo',raw);await set('st.pomoRun',JSON.stringify(pomo));await render('st-pomo','#st-pstop');assert.equal(await unknown(),false);
   await p.click('#st-pstop');assert.equal(await disk('st.pomoRun'),'null');assert.equal(JSON.parse(await disk('st.pomo'))[0].sec,120);
 }
 assert.deepEqual(errors,[]);console.log('STUDY NULL LEDGER OK');
}finally{await b.close();}
