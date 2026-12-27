import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const rec={id:'r1',subject:'수학',date:'2026-12-24',title:'가상 시험',type:'suneung',sys:'y28',total:'10',score:80,max:100,wrong:[{q:7,a:'2',k:'4'}]};
 await ctx.addInitScript(rec=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,records:[rec],notes:{'r1:7':{memo:'기존 메모',unit:'수열'}}}))localStorage.setItem('md.'+k,JSON.stringify(v));},rec);
 const A=await ctx.newPage(),B=await ctx.newPage();for(const p of [A,B]){p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));await p.goto('http://localhost/#notes');await p.waitForSelector('[data-id="r1:7"]');await p.click('[data-id="r1:7"] details.more summary');}
 const memo=p=>p.locator('[data-id="r1:7"] [name=memo]'),saved=()=>A.evaluate(()=>JSON.parse(localStorage.getItem('md.notes'))['r1:7']);
 await memo(B).fill('다른 탭 메모');assert.equal((await saved()).memo,'다른 탭 메모');
 await memo(A).fill('내가 적던 오래된 탭 메모');assert.equal((await saved()).memo,'다른 탭 메모');assert.equal(await memo(A).inputValue(),'내가 적던 오래된 탭 메모');
 assert.match(await A.locator('#note-memo-recovery').innerText(),/내가 적던 오래된 탭 메모/);
 const deviceOnly=await A.evaluate(async()=>{const {isSyncKey}=await import('/js/lib/account.js');return Object.keys(localStorage).filter(k=>k.startsWith('md.noteMemoRecovery-')).map(k=>isSyncKey(k.slice(3)));});
 assert.ok(deviceOnly.length && deviceOnly.every(x=>x===false),'recovery drafts stay on this device');
 await A.reload();await A.waitForSelector('#note-memo-recovery');assert.match(await A.locator('#note-memo-recovery').innerText(),/내가 적던 오래된 탭 메모/);
 await A.locator('#note-memo-recovery [data-memo-apply]').click();await memo(B).fill('확인창 열린 동안 바뀐 메모');await A.locator('.dlg [data-a="1"]').click();assert.equal((await saved()).memo,'확인창 열린 동안 바뀐 메모');assert.match(await A.locator('#note-memo-recovery').innerText(),/내가 적던 오래된 탭 메모/);
 await A.locator('#note-memo-recovery [data-memo-apply]').click();await A.locator('.dlg [data-a="1"]').click();assert.equal((await saved()).memo,'내가 적던 오래된 탭 메모');assert.equal((await saved()).unit,'수열');
 // Durable quota refusal must not claim success or lose the typed memo on redraw.
 if(!await A.locator('[data-id="r1:7"] details.more[open]').count())await A.click('[data-id="r1:7"] details.more summary');
 await A.evaluate(()=>{const native=Storage.prototype.setItem;window.unblock=()=>Storage.prototype.setItem=native;Storage.prototype.setItem=function(k,v){if(this===localStorage&&(k==='md.notes'||k.startsWith('md.noteMemoRecovery-')))throw new DOMException('fixture quota','QuotaExceededError');return native.call(this,k,v);};});
 await memo(A).fill('저장 실패한 내 메모');assert.equal((await saved()).memo,'내가 적던 오래된 탭 메모');assert.match(await A.locator('#note-memo-recovery').innerText(),/저장 실패한 내 메모/);
 await A.reload();await A.waitForSelector('#note-memo-recovery');assert.match(await A.locator('#note-memo-recovery').innerText(),/저장 실패한 내 메모/);
 await A.evaluate(()=>localStorage.setItem('md.owner','fixture-other'));await A.reload();await A.waitForSelector('[data-id="r1:7"]');assert.equal(await A.locator('#note-memo-recovery').isVisible(),false);
 await A.evaluate(()=>localStorage.removeItem('md.owner'));await A.reload();await A.waitForSelector('#note-memo-recovery');assert.match(await A.locator('#note-memo-recovery').innerText(),/저장 실패한 내 메모/);
 // Changed question must never receive a recovered memo automatically.
 await B.evaluate(rec=>localStorage.setItem('md.records',JSON.stringify([{...rec,wrong:[{q:7,a:'2',k:'5'}]}])),rec);await A.reload();await A.waitForSelector('#note-memo-recovery');assert.equal(await A.locator('#note-memo-recovery [data-memo-apply]').count(),0);assert.match(await A.locator('#note-memo-recovery').innerText(),/저장 실패한 내 메모/);
 assert.deepEqual(errors,[]);console.log('NOTE MEMO CONFLICT RECOVERY OK');
}finally{await b.close();}
