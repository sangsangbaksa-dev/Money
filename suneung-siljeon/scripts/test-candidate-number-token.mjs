import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {eightDigits,fillCandidate,inspectCandidate,bindWrittenId} from '../public/js/exam/candidate.js';
for(const raw of ['1a2345618','prefix12345618suffix','123456189','１２３４５６１８９','１２３４５６１８余','1234-5618-','①2345618','²2345618','1234 5618'])assert.equal(eightDigits(raw),'',raw);
for(const raw of ['12345618','１２３４５６１８','１２３４-５６１８','１２３４－５６１８',12345618])assert.equal(eightDigits(raw),'12345618');
const legacy={idText:[...'１２３４５６１８'],marks:{1:[3]}};inspectCandidate(legacy);assert.equal(legacy.idText.join(''),'12345618');assert.deepEqual(legacy.marks,{1:[3]});assert.equal(legacy.candidateRecoveryWarning,undefined);
const newExam={key:'kor',marks:{}};assert.notEqual(fillCandidate(newExam,{number:'1a2345618'},()=>0),'12345618');
// The actual exported handler invokes save only after a valid exact input.
const fake=Array.from({length:8},()=>({value:'',focus(){},select(){},addEventListener(){}})),stored={idText:[...'22345618']};let writes=0,notices=0;bindWrittenId({querySelectorAll:()=>fake},stored,()=>writes++,()=>notices++);
fake[0].onpaste({preventDefault(){},clipboardData:{getData:()=> '1a2345618'}});assert.equal(stored.idText.join(''),'22345618');assert.equal(writes,0);assert.equal(notices,1);
fake[0].value='123456789';fake[0].oninput({});assert.equal(writes,0);assert.equal(stored.idText.join(''),'22345618');
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',timezoneId:'Asia/Seoul'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');if(!localStorage.getItem('md.cfg'))localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'kor',voice:'off',noise:'off',prep:'0'}));});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','digital');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#wid0');
 const paste=(k,text)=>p.evaluate(({k,text})=>{const data=new DataTransfer();data.setData('text/plain',text);document.querySelector('#wid'+k).dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},{k,text});
 const read=()=>p.evaluate(()=>({digits:[...document.querySelectorAll('[data-id-text]')].map(x=>x.value).join(''),stored:JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].idText.join(''),marks:JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].marks}));
 await paste(0,'22345618');assert.equal((await read()).stored,'22345618');await p.locator('#omr .b[data-q="id0"][data-v="2"]').tap();await p.locator('#omr .b[data-q="1"][data-v="3"]').tap();const before=await read();
 for(const raw of ['1a2345618','123456189','2028학년도 수험번호 12345618','1234 5618','①2345618','1234-5618-','   ']){await paste(0,raw);assert.deepEqual(await read(),before);assert.match(await p.locator('#exam-notice').textContent(),/수험번호는 8자리/);}
 await p.fill('#wid1','3-4');assert.deepEqual(await read(),before);await p.fill('#wid0','123456189');assert.deepEqual(await read(),before);
 await p.fill('#wid7','12');assert.deepEqual(await read(),before,'overflow from a later column must not be truncated');
 // Valid full-number paste into a middle field updates only the written number.
 await paste(4,'１２３４－５６１８');assert.equal((await read()).stored,'12345618');assert.deepEqual((await read()).marks,before.marks);
 // Intermediate IME text has no durable effect; final exact digit advances once.
 const field=p.locator('#wid1');await field.focus();await field.evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));el.value='４';el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:'４'}));});assert.equal((await read()).stored,'12345618');assert.equal(await p.evaluate(()=>document.activeElement.id),'wid1');
 await field.evaluate(el=>{el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'４'}));el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertCompositionText',data:'４'}));});assert.equal((await read()).stored,'14345618');assert.equal(await p.evaluate(()=>document.activeElement.id),'wid2');
 await p.fill('#wid2','２');assert.equal((await read()).stored,'14245618');assert.equal(await p.evaluate(()=>document.activeElement.id),'wid3');
 await p.fill('#wid3','');assert.equal((await read()).stored,'1425618');await p.locator('#wid3').press('Backspace');assert.equal(await p.evaluate(()=>document.activeElement.id),'wid2');await p.fill('#wid3','４');assert.equal((await read()).stored,'14245618');
 await p.reload();await p.waitForSelector('#wid0');assert.equal((await read()).stored,'14245618');assert.deepEqual((await read()).marks,before.marks);assert.deepEqual(errors,[]);
 console.log('CANDIDATE NUMBER TOKEN OK: actual mobile paste/input, strict whole-token, fullwidth/hyphen, IME, focus, legacy and marks unchanged');
}finally{await browser.close();}
