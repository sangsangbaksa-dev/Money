// 두 브라우저 탭의 채점 보존/재개. 실제 사용자의 시험이나 계정은 사용하지 않습니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const ctx=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
try{
 const errors=[];
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await ctx.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
 const p=await ctx.newPage(),other=await ctx.newPage();for(const q of [p,other])q.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();
 await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#paste');
 await p.fill('#paste','1352');await p.fill('#mine','1352');
 await p.click('#kt [data-k="2"][data-v="4"]');await p.fill('#kt [data-m="2"]','4');
 await p.click('#grade-later');await p.waitForFunction(()=>document.body.dataset.view==='home');
 await p.reload();await p.goto('http://localhost/#setup');await p.click('#resume');await p.waitForSelector('#paste');
 assert.equal(await p.inputValue('#kt [data-m="2"]'),'4');
 assert.equal(await p.locator('#kt [data-k="2"][data-v="4"]').getAttribute('aria-pressed'),'true');
 const append=async sel=>{const x=p.locator(sel);await x.focus();await x.press('End');await x.press('4');};
 await append('#mine');await append('#paste');
 assert.equal(await p.inputValue('#mine'),'13524');
 assert.equal(await p.inputValue('#kt [data-m="2"]'),'4');
 assert.equal(await p.inputValue('#kt [data-m="5"]'),'4');
 assert.equal(await p.locator('#kt [data-k="2"][data-v="4"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('#kt [data-k="5"][data-v="4"]').getAttribute('aria-pressed'),'true');
 // Explicit edit in the bulk string is still authoritative.
 await p.fill('#mine','12524');assert.equal(await p.inputValue('#kt [data-m="2"]'),'2');
 await p.fill('#kt [data-m="2"]','4');
 await p.evaluate(()=>{const e=document.querySelector('#mine');e.value='13524';e.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste',bubbles:true}));});
 assert.equal(await p.inputValue('#kt [data-m="2"]'),'3');
 // Old drafts had no provenance metadata. Their ordinary text can recover manual overrides too.
 await p.fill('#mine','1352');await p.fill('#kt [data-m="2"]','4');
 await p.click('#grade-later');await p.waitForFunction(()=>document.body.dataset.view==='home');
 await p.evaluate(()=>{const x=JSON.parse(localStorage.getItem('md.examRun'));for(const s of [...x.run.queue,...x.run.done])if(s.gradeDraft)delete s.gradeDraft.bulkSeen;localStorage.setItem('md.examRun',JSON.stringify(x));});
 await p.reload();await p.goto('http://localhost/#setup');await p.click('#resume');await p.waitForSelector('#mine');await append('#mine');
 assert.equal(await p.inputValue('#kt [data-m="2"]'),'4');
 console.log('  ok 새·옛 초안 재개 후 수동 교정 보존, 명시적 일괄 수정/붙여넣기는 반영');
 await p.click('#grade-later');await p.waitForFunction(()=>document.body.dataset.view==='home');await p.goto('http://localhost/#setup');await p.waitForSelector('#dropun');
 await other.goto('http://localhost/#setup');await other.waitForSelector('#dropun');
 const replace=async id=>{
   await other.evaluate(id=>{const x=JSON.parse(localStorage.getItem('md.examRun'));x.at=Date.now()+1;for(const s of [...x.run.queue,...x.run.done])if(!s.brk){s.recordId=id;s.title='새 가상 답안 '+id;if(s.gradeDraft)s.gradeDraft.mine[1]='5';}localStorage.setItem('md.examRun',JSON.stringify(x));},id);
   const deadline=Date.now()+5000;while(await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run?.done?.[0]?.recordId;})!==id){if(Date.now()>deadline)throw Error('same-tab snapshot did not update');await new Promise(r=>setTimeout(r,25));}
 };
 const draft=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')));
 await p.click('#dropun');await p.waitForSelector('.dlg [data-a="1"]');await replace('new-other-tab');
 await p.click('.dlg [data-a="1"]');await p.locator('.toast').filter({hasText:'시험 답안이 변경되었습니다'}).waitFor();
 let current=await draft();assert.equal(current.run.done[0].recordId,'new-other-tab');assert.equal(current.run.done[0].gradeDraft.mine[1],'5');
 // A new exam confirmation also must not discard an unseen replacement draft.
 await p.locator('#f [type=submit]').tap();await p.waitForSelector('.dlg [data-a="1"]');await replace('newer-other-tab');
 await p.click('.dlg [data-a="1"]');await p.locator('.toast').filter({hasText:'시험 답안이 변경되었습니다'}).last().waitFor();
 current=await draft();assert.equal(current.run.done[0].recordId,'newer-other-tab');assert.equal(current.run.done[0].gradeDraft.mine[1],'5');
 assert.equal(await p.evaluate(()=>document.body.dataset.view),'setup');
 // Repaint from the actual persisted draft, then simulate deletion refusing all local writes of null.
 await p.reload();await p.waitForSelector('#dropun');
 await p.evaluate(()=>{const write=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k==='md.examRun'&&v==='null')throw Error('synthetic storage failure');return write.call(this,k,v);};});
 await p.click('#dropun');await p.click('.dlg [data-a="1"]');await p.locator('.toast').filter({hasText:'답안을 버리지 못했습니다'}).waitFor();
 assert.equal((await draft()).run.done[0].recordId,'newer-other-tab');assert.equal(await p.locator('#resume').count(),1);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 assert.deepEqual(errors,[]);console.log('  ok 두 탭 버리기/새 시험 확인 중 교체된 답안 보존, 삭제 저장 실패 복구');
}finally{await ctx.close();await browser.close();}
console.log('GRADE RESUME STALE OK');
