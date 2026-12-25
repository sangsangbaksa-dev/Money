// 두 실제 Chromium 탭, 가상 오답 기록 및 강제 저장 공간 실패.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch(),ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await ctx.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
 const a=await ctx.newPage(),b=await ctx.newPage(),errors=[];for(const p of [a,b]){p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost/#home');await p.waitForSelector('#app > *');}
 const fixture={'a:1':{memo:'old',status:'open',tries:0,unit:'수열'},'b:2':{memo:''}};
 const put=(page,v)=>page.evaluate(v=>localStorage.setItem('md.notes',JSON.stringify(v)),v);
 const note=(page,id,patch)=>page.evaluate(async([id,patch])=>{const {setNote}=await import('/js/domain/model.js');setNote(id,patch);},[id,patch]);
 const block=page=>page.evaluate(()=>{const write=Storage.prototype.setItem;window.stopNotes=true;Storage.prototype.setItem=function(k,v){if(window.stopNotes&&k==='md.notes')throw new DOMException('fixture quota','QuotaExceededError');return write.call(this,k,v);};});
 const resume=page=>page.evaluate(()=>window.stopNotes=false);
 const read=page=>page.evaluate(async()=>{const {store,localChangesPending}=await import('/js/core/store.js');return {visible:store.get('notes',{}),backup:JSON.parse(store.snapshot()['md.notes']),saved:JSON.parse(localStorage.getItem('md.notes')),pending:localChangesPending()};});
 await put(a,fixture);await block(a);await note(a,'a:1',{memo:'새로 작성한 복습 메모'});await note(b,'b:2',{memo:'다른 탭'});await note(b,'a:1',{status:'done',tries:1,solved:'2026-12-25'});
 let s=await read(a);assert.equal(s.pending,true);assert.equal(s.visible['a:1'].memo,'새로 작성한 복습 메모');assert.equal(s.visible['a:1'].status,'done');assert.equal(s.visible['b:2'].memo,'다른 탭');assert.deepEqual(s.backup,s.visible);
 await resume(a);await a.click('#local-save-retry');s=await read(a);assert.equal(s.pending,false);assert.deepEqual(s.saved,s.visible);
 console.log('  ok 미저장 메모와 다른 탭 해결·별도 메모가 함께 저장·백업됨');
 // Same field: keep both views until the student explicitly resolves the conflict.
 await put(b,fixture);await a.evaluate(()=>window.stopNotes=true);await note(a,'a:1',{memo:'이 탭 편집'});await note(b,'a:1',{memo:'다른 탭 편집'});await note(b,'b:2',{memo:'별도 노트'});
 s=await read(a);assert.equal(s.visible['a:1'].memo,'이 탭 편집');assert.equal(s.saved['a:1'].memo,'다른 탭 편집');assert.equal(s.visible['b:2'].memo,'별도 노트');assert.deepEqual(s.backup,s.visible);
 await resume(a);assert.equal(await a.evaluate(()=>!dispatchEvent(new Event('beforeunload',{cancelable:true}))),true);
 assert.equal((await read(a)).saved['a:1'].memo,'다른 탭 편집');
 await a.click('#local-save-retry');await a.waitForSelector('.dlg [data-a="0"]');await a.click('.dlg [data-a="0"]');
 assert.equal((await read(a)).pending,true);
 await a.click('#local-save-retry');await a.click('.dlg [data-a="1"]');
 s=await read(a);assert.equal(s.pending,false);assert.equal(s.saved['a:1'].memo,'이 탭 편집');assert.equal(s.saved['b:2'].memo,'별도 노트');
 // An owner switch must never combine data across accounts.
 await a.evaluate(()=>window.stopNotes=true);await note(a,'a:1',{memo:'이전 계정 임시 메모'});
 await b.evaluate(()=>{localStorage.setItem('md.owner','"synthetic-new"');localStorage.setItem('md.notes',JSON.stringify({'a:1':{memo:'새 계정'}}));});
 s=await read(a);assert.equal(s.pending,false);assert.equal(s.visible['a:1'].memo,'새 계정');assert.deepEqual(s.backup,s.saved);
 assert.deepEqual(errors,[]);console.log('NOTE MEMORY CONFLICT OK · separate edits, overlap confirmation, account isolation');
}finally{await ctx.close();await browser.close();}
