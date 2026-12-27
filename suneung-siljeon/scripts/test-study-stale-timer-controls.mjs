import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 // The ten-minute fixture must not depend on the CI runner's wall-clock
 // or timezone. Verify both the ordinary one-day and midnight two-day case.
 for(const [name,at,expected] of [
  ['same day','2026-12-27T12:00:00Z',[['2026-12-27',600]]],
  ['midnight','2026-12-27T00:05:00Z',[['2026-12-26',300],['2026-12-27',300]]]
 ]){
 const ctx=await browser.newContext({serviceWorkers:'block',timezoneId:'UTC',viewport:{width:390,height:844}}),errors=[];
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const A=await ctx.newPage(),B=await ctx.newPage();for(const p of [A,B]){p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date(at));}
 const nav=async(p,view)=>{await p.goto('http://localhost/#'+view);await p.waitForSelector('body[data-view="'+view+'"] #app>*');};
 const get=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)||'null'),k);
 const set=(p,k,v)=>p.evaluate(async({k,v})=>(await import('/js/core/store.js')).store.set(k,v),{k,v});
 await nav(A,'study');await nav(B,'study');await A.waitForSelector('#go');await B.locator('[data-sub="국어"]').click();await B.click('#go');
 let old=await get(B,'studyRun');assert.ok(old.sid);
 old={...old,start:old.start-600000,t0:old.t0-600000};await set(B,'studyRun',old);
 await A.click('#go');await A.waitForSelector('#save');assert.deepEqual(await get(A,'studyRun'),old);assert.equal((await get(A,'study')||[]).length,0);
 // A now has controls for the old run. Another tab restores/saves it and
 // starts a different run. A's old save button cannot finish the new timer.
 await B.reload();await B.waitForSelector('#save');await B.click('#save');await B.waitForSelector('#go');
 const saved=await get(B,'study');assert.equal(saved.length,expected.length,name);assert.deepEqual(saved.map(r=>[r.date,r.sec]),expected,name);assert.equal(saved.reduce((n,r)=>n+r.sec,0),600);
 await B.locator('[data-sub="영어"]').click();await B.click('#go');const newest=await get(B,'studyRun');
 await A.click('#save');assert.deepEqual(await get(A,'studyRun'),newest);assert.deepEqual(await get(A,'study'),saved,'stale save must preserve the exact saved fragments');
 // A's now-current pause button can work normally; an old 25-minute start
 // cannot overwrite a paused or pending-save run.
 await A.click('#pause');const paused=await get(A,'studyRun');assert.equal(paused.paused,true);
 await set(B,'studyRun',null);await B.reload();await B.waitForSelector('#focus');await set(A,'studyRun',{...paused,pendingSave:true});
 await B.click('#focus');assert.deepEqual(await get(B,'studyRun'),{...paused,pendingSave:true});
 await set(A,'studyRun',null);
 await nav(A,'st-pomo');await nav(B,'st-pomo');await B.click('#st-pgo');const pomo=await get(B,'st.pomoRun');await A.click('#st-pgo');assert.deepEqual(await get(A,'st.pomoRun'),pomo);
 // A's captured stop button must not end a different phase/new cycle.
 const next={...pomo,sid:'new-synthetic-id',start:pomo.start+10,cycle:2};await set(B,'st.pomoRun',next);
 await A.click('#st-pstop');assert.deepEqual(await get(A,'st.pomoRun'),next);assert.equal(await A.locator('.dlg').count(),0);
 await set(A,'st.pomoRun',null);await set(A,'st.pomoNext',null);
 await nav(A,'noise');await nav(B,'noise');await B.click('#ftog');const focus=await get(B,'focus');await A.click('#ftog');assert.deepEqual(await get(A,'focus'),focus);
 assert.deepEqual(errors,[],name);await ctx.close();
 }
 console.log('STALE TIMER CONTROLS OK · real tabs study start/save/pause, pomo start/stop, focus start');
}finally{await browser.close();}
