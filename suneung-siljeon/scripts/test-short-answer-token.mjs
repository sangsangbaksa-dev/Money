import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {shortAnswerToken} from '../public/js/lib/exam-record.js';
import {fillCandidate} from './candidate-fixture.mjs';
const invalid=['-12','2/3','1234','1e2','９a','①','²','12 3','１２３４',' 12','12\n'];
for(const text of invalid)assert.equal(shortAnswerToken(text),null,text);
for(const [raw,expected] of [['',''],['０','0'],['１２','12'],['１2３','123'],['000','000']])assert.equal(shortAnswerToken(raw),expected);
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',timezoneId:'Asia/Seoul'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');if(!localStorage.getItem('md.cfg'))localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'math',mathLayout:'sample28',omr:'paper',voice:'off',noise:'off',prep:'0'}));});
 await p.clock.install({time:new Date('2026-12-27T12:00:00+09:00')});
 const tap=s=>p.locator(s).tap(),read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]),grade=async()=> (await read()).gradeDraft;
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=subject]','math');await p.selectOption('[name=omr]','paper');await tap('#f [type=submit]');await p.waitForSelector('#submit');await tap('#submit');await tap('.dlg [data-a="1"]');await p.waitForSelector('#grade-btn');
 for(let i=1;i<=21;i++){assert.equal(await p.locator('#padq').textContent(),i+'번');await tap('#padbtns [data-pad="2"]');}
 const input=p.locator('#padnum'),padQ=()=>p.locator('#padq').textContent(),put=async text=>{await input.fill(text);await tap('#padok');};
 await put('7');await tap('#padprev');assert.equal(await padQ(),'22번');assert.equal(await input.inputValue(),'7');
 const before=await grade();
 for(const text of invalid.filter(t=>!t.includes('\n'))){await put(text);assert.equal(await input.inputValue(),text);assert.equal(await padQ(),'22번');assert.equal((await grade()).mine[22],'7');assert.equal(await input.getAttribute('aria-invalid'),'true');assert.match(await p.locator('#padnum-msg').textContent(),/숫자만/);}
 assert.deepEqual((await grade()).mine,before.mine);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 // A mixed pasted token cannot be committed or silently skipped to scoring/defer.
 await input.focus();await input.evaluate(el=>el.select());await p.keyboard.insertText('2/3');assert.equal(await input.inputValue(),'2/3');await tap('#grade-btn');assert.equal(await padQ(),'22번');assert.match(await p.locator('#padnum-msg').textContent(),/번호별 내 답/);await tap('#grade-later');assert.equal(await p.locator('#grade-btn').isVisible(),true);assert.equal((await grade()).mine[22],'7');
 await put('０');assert.equal((await grade()).mine[22],'0');assert.equal(await padQ(),'23번');await put('１２');assert.equal((await grade()).mine[23],'12');await tap('#padskip');assert.equal((await grade()).mine[24],'-');await put('');assert.equal((await grade()).mine[25],'-');
 // Composition cannot advance until commit; Enter after final fullwidth input does.
 await input.evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));el.value='９';el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:'９'}));document.querySelector('#padok').click();});assert.equal(await padQ(),'26번');assert.ok(!(await grade()).mine[26]);await input.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{data:'９',bubbles:true})));await input.press('Enter');assert.equal((await grade()).mine[26],'9');assert.equal(await padQ(),'27번');for(let i=27;i<=30;i++)await put('1');
 await p.fill('#paste','2'.repeat(21)+' 0 12 1 1 9 1 1 1 1');await tap('#grade-btn');await p.waitForSelector('.scorebig');let row=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).at(-1));assert.equal(row.right,28);assert.deepEqual(row.wrong.map(w=>w.q),[24,25]);await tap('#next');
 // Legacy transfer mode still has a real strip handler. Invalid whole input leaves
 // the previous accepted answer AND its first/last timestamps exactly untouched.
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'math',mathLayout:'sample28',prep:'0',omr:'transfer',noise:'off',voice:'off'});});await p.waitForSelector('#strip');
 const field=p.locator('#strip .si[data-q="22"]');await field.fill('7');const accepted=await read();await p.clock.fastForward(5000);
 for(const text of invalid.filter(t=>!t.includes('\n'))){await field.fill(text);assert.equal(await field.inputValue(),'7');const state=await read();assert.equal(state.strip[22],'7');assert.deepEqual(state.tm,accepted.tm);assert.deepEqual(state.tf,accepted.tf);}
 await field.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));await field.fill('１２');assert.equal((await read()).strip[22],'7');await field.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{data:'１２',bubbles:true})));let state=await read();assert.equal(state.strip[22],'12');assert.equal(await field.inputValue(),'12');assert.equal(state.tf[22],accepted.tf[22]);assert.ok(state.tm[22]>accepted.tm[22]);
 const committed=state;await p.clock.fastForward(3000);await field.dispatchEvent('input');state=await read();assert.deepEqual(state.tm,committed.tm);assert.deepEqual(state.tf,committed.tf);
 await field.fill('０');assert.equal((await read()).strip[22],'0');await field.fill('');assert.equal((await read()).strip[22],undefined);await field.fill('12');await tap('#tstart');await fillCandidate(p);await tap('#omr .b[data-q="1"][data-v="2"]');await field.fill('2/3');assert.equal(await field.inputValue(),'12');assert.equal(await p.locator('#h22').textContent(),'12');
 await tap('#submit');await tap('.dlg [data-a="1"]');await p.waitForSelector('#paste');await p.fill('#paste','1'.repeat(21)+' 12 1 1 1 1 1 1 1 1');await tap('#grade-btn');await p.waitForSelector('.scorebig');row=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).at(-1));assert.equal(row.mis.find(m=>m.q===22).s,'12');assert.ok(row.mis.find(m=>m.q===22).lost>0);
 assert.deepEqual(errors,[]);console.log('SHORT ANSWER TOKEN OK: real phone grading pad, strict transfer input/timestamps, IME, zero/blank, true score and transfer loss');
}finally{await browser.close();}
