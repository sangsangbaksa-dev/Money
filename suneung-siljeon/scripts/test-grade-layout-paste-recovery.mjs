// Offline browser: restore original numbered math answer table, change practice form.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {subjectSpec} from '../public/js/domain/data.js';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
const spec=subjectSpec('y28','math','practice');
const answers=Array.from({length:30},(_,i)=>String(spec.short.includes(i+1)?100+i:i%5+1));
const key=answers.map((a,i)=>`${i+1}\t${a}\t${spec.defaultPts(i+1)}`).join('\n');
const mine=['번호\t내 답', ...answers.map((a,i)=>`${i+1}\t${[4,16].includes(i)?'':a}`)].join('\n');
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');await p.selectOption('[name=mathLayout]','sample28');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.selectOption('[name=prep]','0');
 await p.locator('#f [type=submit]').click();await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
 const paste=(sel,text)=>p.locator(sel).evaluate((el,v)=>{el.focus();const dt=new DataTransfer();dt.setData('text/plain',v);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},text);
 await paste('#paste',key);await paste('#mine',mine);await p.waitForSelector('#layoutswap');
 await p.click('#grade-later');await p.goto('http://localhost/#setup');await p.reload();await p.click('#resume');await p.waitForSelector('#layoutswap');
 const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')));
 const full=await snapshot();
 assert.equal(full.run.done[0].gradeDraft.bulkRaw.key,key);
 assert.equal(full.run.done[0].gradeDraft.bulkRaw.mine,mine);
 // An older draft without original rows must not silently change the form.
 await p.evaluate(()=>{const x=JSON.parse(localStorage.getItem('md.examRun'));for(const s of [...x.run.queue,...x.run.done])if(s.gradeDraft)delete s.gradeDraft.bulkRaw;localStorage.setItem('md.examRun',JSON.stringify(x));});
 await p.reload();await p.waitForSelector('#layoutswap');
 await p.click('#layoutswap');
 await p.locator('.toast').filter({hasText:'원래 표를 새 배열에서 읽을 수 없습니다'}).waitFor();
 assert.equal((await snapshot()).run.done[0].spec.mathLayout,'sample28');
 // Explicitly pasting the student's source again restores the missing cells.
 await paste('#paste',key);await paste('#mine',mine);
 await p.click('#grade-later');await p.goto('http://localhost/#setup');await p.reload();await p.click('#resume');await p.waitForSelector('#layoutswap');
 await p.click('#layoutswap');await p.waitForSelector('#kt [data-k="16"]');
 assert.match(await p.textContent('#sum'),/30\/30문항 입력.*100점/);
 for(let i=1;i<=30;i++){
   const expected=answers[i-1];
   if(spec.short.includes(i))assert.equal(await p.inputValue(`[data-k="${i}"]`),expected,'key '+i);
   else assert.equal(await p.locator(`[data-k="${i}"][aria-pressed=true]`).getAttribute('data-v'),expected,'key '+i);
   assert.equal(await p.inputValue(`[data-p="${i}"]`),String(spec.defaultPts(i)),'points '+i);
   assert.equal(await p.inputValue(`[data-m="${i}"]`),[5,17].includes(i)?'':expected,'answer '+i);
 }
 // A new visible field edit invalidates the obsolete raw text, including after reload.
 await p.fill('#mine','12345');
 assert.equal((await snapshot()).run.done[0].gradeDraft.bulkRaw.mine,null);
 await p.reload();await p.waitForSelector('#mine');
 assert.equal(await p.inputValue('#mine'),'12345');
 assert.equal((await snapshot()).run.done[0].gradeDraft.bulkRaw.mine,null);
 assert.deepEqual(errors,[]);
 console.log('GRADE LAYOUT PASTE RECOVERY OK: 30 numbered keys, points, and answers after resumption and switch');
}finally{await browser.close();}
