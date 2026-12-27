// Local browser: do not discard a student's draft when the actual diary write fails.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--mute-audio']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));
 const day='2026-12-27';
 await p.goto('http://localhost/#lf-diary');await p.waitForSelector('#lfdP');
 await p.evaluate(day=>localStorage.setItem('md.lf.diary',JSON.stringify({[day]:{p:'원래 다짐',r:'원래 회고',at:1}})),day);
 await p.reload();await p.waitForSelector('#lfdP');
 const read=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)||'{}'),k);
 const drafts=()=>p.evaluate(day=>Object.keys(localStorage).filter(k=>k.startsWith('md.diary.')&&k.endsWith('Draft')).map(k=>JSON.parse(localStorage.getItem(k))).filter(r=>r.day===day),day);
 const block=()=>p.evaluate(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockDiary&&k==='md.lf.diary')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};window.blockDiary=true;});
 await p.fill('#lfdP','새로운 다짐');await p.fill('#lfdR','새로운 회고');
 await block();await p.click('#lfdSave');
 assert.equal((await read('lf.diary'))[day].p,'원래 다짐');
 assert.equal((await drafts()).find(r=>r.p==='새로운 다짐')?.p,'새로운 다짐','failed save erased the durable draft');
 assert.equal(await p.inputValue('#lfdP'),'새로운 다짐');
 await p.reload();await p.waitForSelector('#lfdP');assert.equal(await p.inputValue('#lfdP'),'새로운 다짐');
 await p.click('#lfdSave');assert.equal((await read('lf.diary'))[day].p,'새로운 다짐');assert.equal((await drafts()).length,0);
 // Failed delete likewise retains the currently stored record.
 await block();await p.click('#lfdDel');await p.locator('.dlg [data-a="1"]').click();
 assert.equal((await read('lf.diary'))[day].p,'새로운 다짐');assert.equal(await p.inputValue('#lfdP'),'새로운 다짐');
 await p.evaluate(()=>window.blockDiary=false);await p.click('#lfdDel');await p.locator('.dlg [data-a="1"]').click();assert.equal((await read('lf.diary'))[day],undefined);
 // Two tabs on the same date: another student's screen is the same synthetic local diary, not another account.
 const q=await ctx.newPage();q.on('pageerror',e=>errors.push(e.message));await q.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));
 await p.evaluate(day=>localStorage.setItem('md.lf.diary',JSON.stringify({[day]:{p:'기본',r:'',at:2}})),day);
 await p.reload();await p.waitForSelector('#lfdP');await q.goto('http://localhost/#lf-diary');await q.waitForSelector('#lfdP');
 await p.fill('#lfdP','오래된 탭 다짐');await q.fill('#lfdP','새 탭 저장');await q.click('#lfdSave');
 await p.click('#lfdSave');await p.locator('.dlg [data-a="0"]').click();
 assert.equal((await read('lf.diary'))[day].p,'새 탭 저장');assert.equal(await p.inputValue('#lfdP'),'오래된 탭 다짐');
 assert.equal((await drafts()).find(r=>r.p==='오래된 탭 다짐')?.p,'오래된 탭 다짐');
 // If the fresh value changes again while the dialog is open, a yes for the old value is not enough.
 await p.click('#lfdSave');await p.waitForSelector('.dlg');await q.fill('#lfdP','확인 중 새 저장');await q.click('#lfdSave');
 await p.locator('.dlg [data-a="1"]').click();await p.locator('.toast').filter({hasText:'확인하는 동안 글이 바뀌었습니다'}).waitFor();
 assert.equal((await read('lf.diary'))[day].p,'확인 중 새 저장');
 await p.click('#lfdSave');await p.locator('.dlg [data-a="1"]').click();assert.equal((await read('lf.diary'))[day].p,'오래된 탭 다짐');
 // Deleting from a stale screen cannot remove a changed entry.
 await q.fill('#lfdP','기록을 또 수정');await q.click('#lfdSave');await q.locator('.dlg [data-a="1"]').click();assert.equal((await read('lf.diary'))[day].p,'기록을 또 수정');
 await p.click('#lfdDel');await p.locator('.toast').filter({hasText:'다른 화면에서 글이 바뀌었습니다'}).waitFor();assert.equal((await read('lf.diary'))[day].p,'기록을 또 수정');
 // Damaged source is not an empty diary and must not be overwritten.
 await p.evaluate(()=>localStorage.setItem('md.lf.diary','null'));await p.reload();await p.waitForSelector('#lfdP');await p.fill('#lfdP','복구할 글');await p.click('#lfdSave');
 await p.locator('.toast').filter({hasText:'다짐·회고를 저장하지 못했습니다'}).waitFor();assert.equal(await p.evaluate(()=>localStorage.getItem('md.lf.diary')),'null');assert.equal(await p.inputValue('#lfdP'),'복구할 글');
 assert.deepEqual(errors,[]);console.log('DIARY DURABLE SAVE OK');
}finally{await browser.close();}
