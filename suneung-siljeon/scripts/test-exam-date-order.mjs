import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {orderedRecords,previousExam,latestComparable} from '../public/js/lib/exam-record.js';
import {cleanRecord} from '../public/js/lib/clean-record.js';
import {mergeRecord} from '../public/js/lib/merge-record.js';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const time=s=>Date.parse(s);
const errors=[];
async function page(zone,at,seed={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',timezoneId:zone});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date(at));
 await ctx.addInitScript(seed=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');for(const [k,v] of Object.entries({...seed,mig:1,seenWelcome:true}))localStorage.setItem('md.'+k,JSON.stringify(v));},seed);
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');return p;
}
const get=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)||'null'),k);
const set=(p,k,v)=>p.evaluate(({k,v})=>localStorage.setItem('md.'+k,JSON.stringify(v)),{k,v});
async function finish(p,title,answer,save=false){
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','hist');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');
 await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#paste');
 await p.fill('#ttl',title);await p.fill('#paste','1'.repeat(20));await p.fill('#mine',answer);
 if(save){await p.locator('#grade-btn').tap();await p.waitForSelector('.scorebig');}
 else{await p.locator('#grade-later').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');}
}
try{
 const midnight=time('2026-12-27T00:05:00+09:00'),korean=await page('Asia/Seoul',midnight);
 await finish(korean,'자정 시험','1'.repeat(20));
 const draft=await get(korean,'examRun');assert.equal(draft.run.done[0].examDay,'2026-12-27');
 const traveller=await page('UTC',time('2026-12-27T02:00:00Z'),{examRun:draft});
 await traveller.locator('#resume').tap();await traveller.waitForSelector('#paste');await traveller.locator('#grade-btn').tap();await traveller.waitForSelector('.scorebig');
 const z=(await get(traveller,'records'))[0];assert.equal(z.date,'2026-12-27');assert.equal(z.examAt,midnight);assert.equal(z.score,50);
 // Two real browser sessions on the same day. Afternoon is graded before
 // the morning draft; late save must not put the morning result first.
 const a=time('2026-12-26T09:00:00+09:00'),b=time('2026-12-26T15:00:00+09:00');
 const morning=await page('Asia/Seoul',a),afternoon=await page('Asia/Seoul',b);
 await finish(morning,'오전 시험','2'.repeat(20));const old=await get(morning,'examRun');
 await finish(afternoon,'오후 시험','1'.repeat(20),true);const newer=(await get(afternoon,'records'))[0];
 const late=await page('Asia/Seoul',time('2026-12-26T21:00:00+09:00'),{examRun:old,records:[newer]});
 await late.locator('#resume').tap();await late.waitForSelector('#paste');await late.locator('#grade-btn').tap();await late.waitForSelector('.scorebig');assert.doesNotMatch(await late.locator('.pills').innerText(),/지난번보다/);
 const list=await get(late,'records'),early=list.find(x=>x.title==='오전 시험');assert.equal(early.examAt,a);
 assert.equal(previousExam(list,early),undefined);assert.equal(previousExam(list,newer).id,early.id);
 assert.equal(latestComparable(list).at(-1).id,newer.id);
 await late.goto('http://localhost/#setup');await late.waitForSelector('#f');await late.selectOption('[name=scope]','one');await late.selectOption('[name=subject]','hist');
 assert.match(await late.locator('#lastline').innerText(),/50\/50점/);
 assert.equal(cleanRecord(early).examAt,a);
 assert.equal(mergeRecord(early,{...early,examAt:undefined}).rec.examAt,a);
 const legacy={...early,id:'legacy-id'};delete legacy.examAt;assert.deepEqual(orderedRecords([newer,legacy,early]).map(r=>r.id),[early.id,legacy.id,newer.id]);
 assert.deepEqual(errors,[]);console.log('EXAM DATE ORDER OK · KST→UTC delayed grading and same-day late morning save');
}finally{await browser.close();}
