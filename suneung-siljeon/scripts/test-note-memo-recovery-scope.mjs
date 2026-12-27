import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
const rec={id:'r1',subject:'수학',date:'2026-12-24',title:'가상 시험',type:'suneung',sys:'y28',total:10,score:80,max:100,wrong:[{q:7,a:'2',k:'4'}]};
try{
 async function setup(){
  const ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await ctx.addInitScript(rec=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,records:[rec],notes:{'r1:7':{memo:'기존 메모'}}}))localStorage.setItem('md.'+k,JSON.stringify(v));},rec);
  const open=async()=>{const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));await p.goto('http://localhost/#notes');await p.waitForSelector('[data-id="r1:7"]');return p;};
  return {ctx,open,errors};
 }
 const beforeUnload=p=>p.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return e.defaultPrevented;});
 const fail=async(p,mode,text)=>{
   await p.click('[data-id="r1:7"] details.more summary');
   await p.evaluate(mode=>{const native=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&(k==='md.notes'||mode!=='device'&&k.startsWith('md.noteMemoRecovery-'))||this===sessionStorage&&mode==='memory'&&k.startsWith('md.noteMemoRecovery-'))throw new DOMException('fixture quota','QuotaExceededError');return native.call(this,k,v);};},mode);
   const memo=p.locator('[data-id="r1:7"] [name=memo]');await memo.click();await memo.fill(text);
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.notes'))['r1:7'].memo),'기존 메모');assert.match(await p.locator('#note-memo-recovery').innerText(),new RegExp(text));
 };
 const close=async p=>{const warnings=[];p.on('dialog',async d=>{warnings.push(d.type());await d.accept();});const done=p.waitForEvent('close');await p.close({runBeforeUnload:true});await done;return warnings;};
 // Session-only recovery disappears on a genuinely closed/new tab.
 const tab=await setup(),A=await tab.open();await fail(A,'tab','탭 한정 메모');
 assert.deepEqual(await A.evaluate(()=>[...Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k.startsWith('md.noteMemoRecovery-'))]),[]);
 assert.equal(await A.evaluate(()=>Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.key(i)).filter(k=>k.startsWith('md.noteMemoRecovery-')).length),1);
 const initial=await A.locator('#note-memo-recovery').innerText(),guard=await beforeUnload(A);
 const accept=d=>d.accept();A.on('dialog',accept);await A.reload();A.off('dialog',accept);await A.waitForSelector('#note-memo-recovery');assert.match(await A.locator('#note-memo-recovery').innerText(),/닫기 전.*복사/);assert.equal(await beforeUnload(A),true);
 await A.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copied=s;}}}));await A.locator('#note-memo-recovery [data-memo-copy]').click();assert.equal(await A.evaluate(()=>copied),'탭 한정 메모');
 const dialogs=await close(A);const clean=await tab.open();assert.equal(await clean.locator('#note-memo-recovery').isVisible(),false);
 assert.match(initial,/이 탭에만.*임시|탭 한정/);assert.match(initial,/닫기 전.*복사/);assert.equal(guard,true);assert.ok(dialogs.includes('beforeunload'),'real close should warn after user edits');
 // Stable device recovery survives close/open, unlike tab fallback.
 await fail(clean,'device','기기 저장 메모');assert.match(await clean.locator('#note-memo-recovery').innerText(),/이 기기에.*저장/);assert.equal(await beforeUnload(clean),false);await close(clean);const reopened=await tab.open();assert.match(await reopened.locator('#note-memo-recovery').innerText(),/기기 저장 메모/);assert.match(await reopened.locator('#note-memo-recovery').innerText(),/이 기기에.*저장/);
 // A previous durable revision of the same token must never upgrade a
 // newer session-only revision's safety claim.
 await fail(reopened,'device','오래된 기기 복구');
 await reopened.evaluate(()=>{const native=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k.startsWith('md.noteMemoRecovery-'))throw new DOMException('fixture quota','QuotaExceededError');return native.call(this,k,v);};});
 await reopened.locator('[data-id="r1:7"] [name=memo]').fill('최신 탭 복구');
 const latest=reopened.locator('#note-memo-recovery .card').filter({hasText:'최신 탭 복구'});assert.equal(await latest.locator('[data-memo-scope]').getAttribute('data-memo-scope'),'tab');assert.match(await latest.innerText(),/닫기 전.*복사/);
 assert.equal(await beforeUnload(reopened),true);await close(reopened);const oldOnly=await tab.open();assert.match(await oldOnly.locator('#note-memo-recovery').innerText(),/오래된 기기 복구/);assert.doesNotMatch(await oldOnly.locator('#note-memo-recovery').innerText(),/최신 탭 복구/);
 assert.deepEqual(tab.errors,[]);await tab.ctx.close();
 // Memory-only fallback is even more fragile and requires copy before reload.
 const mem=await setup(),M=await mem.open();await fail(M,'memory','메모리 임시 메모');assert.match(await M.locator('#note-memo-recovery').innerText(),/메모리.*임시/);assert.match(await M.locator('#note-memo-recovery').innerText(),/새로고침.*닫기/);assert.equal(await beforeUnload(M),true);
 await M.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async s=>{window.copied=s;}}}));await M.locator('#note-memo-recovery [data-memo-copy]').click();assert.equal(await M.evaluate(()=>copied),'메모리 임시 메모');assert.match(await M.locator('#note-memo-recovery').innerText(),/메모리.*임시/);assert.deepEqual(mem.errors,[]);await mem.ctx.close();
 console.log('NOTE MEMO RECOVERY SCOPE OK');
}finally{await b.close();}
