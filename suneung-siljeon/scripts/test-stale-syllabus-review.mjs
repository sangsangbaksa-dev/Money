import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const c=await browser.newContext({timezoneId:'Asia/Seoul',viewport:{width:390,height:844},serviceWorkers:'block'}),A=await c.newPage(),B=await c.newPage(),errors=[];
 for(const p of [A,B]){p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));}
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await A.addInitScript(()=>{if(localStorage.getItem('md.mig'))return;const books=[{id:'b',name:'합성 교재',subj:'수학',units:[{id:'u',t:'복습 단원',done:'2026-12-25',st:0,next:'2026-12-26',last:'2026-12-25'},{id:'n',t:'새 단원',done:null,st:0,next:null,last:null}]}];for(const [k,v] of Object.entries({mig:1,seenWelcome:true,syllabus:{books}}))localStorage.setItem('md.'+k,JSON.stringify(v));});
 const nav=async p=>{await p.goto('http://localhost/#syllabus');await p.waitForSelector('#ln-add');};await nav(A);await nav(B);
 const get=()=>A.evaluate(()=>JSON.parse(localStorage.getItem('md.syllabus')).books[0].units);
 await B.click('[data-rev="b|u"]');const reviewed=(await get())[0];assert.equal(reviewed.st,1);assert.equal(reviewed.next,'2026-12-29');
 await A.click('[data-rev="b|u"]');assert.deepEqual((await get())[0],reviewed);assert.equal(await A.locator('[data-rev="b|u"]').count(),0);
 // At the next genuine due date, the schedule can advance exactly once.
 for(const p of [A,B])await p.clock.setFixedTime(new Date('2026-12-29T12:00:00+09:00'));
 await A.reload();await A.waitForSelector('[data-rev="b|u"]');await B.reload();await B.waitForSelector('[data-rev="b|u"]');
 await B.click('[data-rev="b|u"]');const next=(await get())[0];assert.equal(next.st,2);assert.equal(next.next,'2027-01-05');
 await A.click('[data-shaky="b|u"]');assert.deepEqual((await get())[0],next);
 // The old "learning complete" button cannot reset a unit completed elsewhere.
 await B.waitForTimeout(450);await B.click('[data-fin="b|n"]');const finished=(await get())[1];assert.equal(finished.done,'2026-12-29');await A.click('[data-fin="b|n"]');assert.deepEqual((await get())[1],finished);
 // Independent unit actions preserve the other unit.
 await A.click('[data-open="b"]');await A.waitForSelector('[data-tog="b|u"]');await B.click('[data-open="b"]');
 await B.click('[data-tog="b|u"]');const undone=(await get())[0];assert.equal(undone.done,null);
 await A.click('[data-tog="b|u"]');assert.deepEqual((await get())[0],undone);assert.deepEqual((await get())[1],finished);
 await B.click('[data-tog="b|u"]');assert.deepEqual((await get())[0],next);assert.deepEqual(errors,[]);
 console.log('STALE SYLLABUS REVIEW OK · two tabs 1/3/7-day phases, stale shaky/finish/checkbox protected, independent unit retained');
}finally{await browser.close();}
