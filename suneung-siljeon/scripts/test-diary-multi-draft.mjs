// Synthetic local 390px tabs: independent drafts survive closing/reopening.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),browser=await chromium.launch({args:['--disable-background-networking','--mute-audio']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>ws.close());await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const day='2026-12-27',errors=[],open=async(init)=>{const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));if(init)await p.addInitScript(init);await p.goto('http://localhost/#lf-diary');await p.waitForSelector('#lfdP');return p;};
 const read=p=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('md.diary.')&&k.endsWith('Draft')).map(k=>({key:k,...JSON.parse(localStorage.getItem(k))}))),texts=async p=>(await read(p)).map(r=>r.p).sort();
 const choose=(p,text)=>p.locator('#lfdWas > div').filter({hasText:text}).locator('[data-diary-use]').click(),discard=(p,text)=>p.locator('#lfdWas > div').filter({hasText:text}).locator('[data-diary-drop]').click();
 const a=await open(),b=await open();await b.fill('#lfdP','B 다짐');await b.fill('#lfdR','B 회고');await a.fill('#lfdP','A 다짐');await a.fill('#lfdR','A 회고');assert.deepEqual(await texts(a),['A 다짐','B 다짐']);
 await b.close();const c=await open();assert.equal(await c.inputValue('#lfdP'),'');assert.match(await c.locator('#lfdWas').innerText(),/A 다짐.*A 회고/s);assert.match(await c.locator('#lfdWas').innerText(),/B 다짐.*B 회고/s);
 // Explicit choice saves B only; a live A writer is neither discarded nor overwritten.
 await choose(c,'B 다짐');await c.click('#lfdSave');assert.deepEqual(await texts(a),['A 다짐']);assert.equal(await c.evaluate(day=>JSON.parse(localStorage.getItem('md.lf.diary'))[day].p,day),'B 다짐');assert.match(await c.locator('#lfdWas').innerText(),/A 다짐/);
 // Discard modal sees an exact revision; live A update during the prompt is not erased.
 await discard(c,'A 다짐');await c.waitForSelector('.dlg');await a.fill('#lfdP','A 수정');await c.locator('.dlg [data-a="1"]').click();await c.locator('.toast').filter({hasText:'임시 글이 바뀌어 버리지 않았습니다'}).waitFor();assert.deepEqual(await texts(c),['A 수정']);
 // Selecting another writer, then editing, forks a separate draft.
 await choose(c,'A 수정');await c.fill('#lfdP','C 다시 쓰기');assert.deepEqual(await texts(c),['A 수정','C 다시 쓰기']);await c.close();const d=await open();assert.match(await d.locator('#lfdWas').innerText(),/A 수정/);await d.locator('#lfdRefresh').click();assert.equal(await d.inputValue('#lfdP'),'B 다짐');assert.match(await d.locator('#lfdWas').innerText(),/C 다시 쓰기/);
 // Owner mismatch prevents old editor writes and other-owner recovery display.
 await d.evaluate(()=>localStorage.setItem('md.owner',JSON.stringify('synthetic-B')));await a.fill('#lfdP','이전 소유자 늦은 수정');assert.deepEqual(await texts(d),['A 수정','C 다시 쓰기']);const other=await open();assert.equal(await other.locator('#lfdWas').count(),0);
 // Legacy migration under quota failure preserves original bytes; next normal
 // render durably copies both the active and stale recovery draft.
 await other.evaluate(day=>{localStorage.clear();localStorage.setItem('md.diaryDraft',JSON.stringify({[day]:{p:'옛 다짐',r:'',base:'["",""]',was:{p:'옛 복구',r:'옛 회고'}}}));},day);
 const blocked=await open(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith('md.diary.')&&k.endsWith('Draft'))throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};});
 assert.equal(await blocked.evaluate(day=>JSON.parse(localStorage.getItem('md.diaryDraft'))[day].p,day),'옛 다짐');assert.match(await blocked.locator('#lfdDraftStatus').innerText(),/원본은 유지/);
 await blocked.fill('#lfdP','공간 부족 글');assert.match(await blocked.locator('#lfdDraftStatus').innerText(),/임시 저장하지 못했습니다/);assert.deepEqual(await texts(blocked),[]);await blocked.close();
 const migrated=await open();assert.deepEqual(await texts(migrated),['옛 다짐','옛 복구']);assert.equal(await migrated.evaluate(day=>JSON.parse(localStorage.getItem('md.diaryDraft'))[day],day),undefined);assert.match(await migrated.locator('#lfdWas').innerText(),/옛 다짐/);assert.match(await migrated.locator('#lfdWas').innerText(),/옛 복구/);
 assert.deepEqual(errors,[]);console.log('DIARY MULTI DRAFT OK · independent tabs, explicit recovery/save/discard, revision guard, owner boundary, legacy migration and quota hold');
}finally{await browser.close();}
