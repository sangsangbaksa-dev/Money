import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const record={id:'same-backup-id',type:'naesin',date:'2026-12-24',title:'합성 시험',subject:'수학',score:100,max:100,right:5,total:5,wrong:[],used:600,edits:0,pace:null,memo:'A 기존'};
 await p.addInitScript(record=>{if(sessionStorage.getItem('initial'))return;sessionStorage.setItem('initial','1');for(const [k,v] of Object.entries({mig:1,seenWelcome:true,owner:'A-synthetic',records:[record]}))localStorage.setItem('md.'+k,JSON.stringify(v));},record);
 const open=async()=>{await p.goto('http://localhost/#records');await p.waitForSelector('body[data-view="records"]');await p.evaluate(async()=>{const {resultView}=await import('/js/exam/score.js');const {recs}=await import('/js/domain/model.js');resultView(recs()[0]);});await p.waitForSelector('#rmemo');};
 const raw=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
 await open();await p.fill('#rmemo','A 즉시 저장');assert.equal((await raw()).memo,'A 즉시 저장');assert.equal(await p.locator('#rmemost').innerText(),'저장됨');
 await p.reload();await open();assert.equal(await p.inputValue('#rmemo'),'A 즉시 저장');
 // A write failure is shown as pending and retained in tab memory.
 await p.evaluate(()=>{window.nativeWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.records')throw Error('synthetic quota');return window.nativeWrite.call(this,k,v);};});
 await p.fill('#rmemo','A 임시 저장 대기');assert.match(await p.locator('#rmemost').innerText(),/기기 저장 대기/);
 assert.equal((await raw()).memo,'A 즉시 저장');
 assert.equal(await p.evaluate(async()=>(await import('/js/domain/model.js')).recs()[0].memo),'A 임시 저장 대기');
 await p.evaluate(()=>{Storage.prototype.setItem=window.nativeWrite;document.getElementById('rmemo').dispatchEvent(new Event('change',{bubbles:true}));});
 assert.equal((await raw()).memo,'A 임시 저장 대기');
 // A newer same-owner memo is also protected from a stale result view.
 await p.evaluate(()=>{const all=JSON.parse(localStorage.getItem('md.records'));all[0].memo='다른 탭의 최신 메모';all[0].memoAt+=1;localStorage.setItem('md.records',JSON.stringify(all));});
 await p.fill('#rmemo','이 화면의 늦은 편집');
 assert.match(await p.locator('#rmemost').innerText(),/다른 화면/);
 assert.equal((await raw()).memo,'다른 탭의 최신 메모');
 // The captured old result input cannot write into a different synthetic account
 // even when the restored record ID is identical.
 await p.evaluate(record=>{
  const old=document.getElementById('rmemo');
  window.dispatchEvent(new Event('md-wipe'));localStorage.setItem('md.owner',JSON.stringify('B-synthetic'));
  localStorage.setItem('md.records',JSON.stringify([{...record,memo:'B 보존할 메모'}]));
  old.value='A 이전 입력';old.dispatchEvent(new Event('input',{bubbles:true}));old.dispatchEvent(new Event('change',{bubbles:true}));
 },record);
 assert.equal((await raw()).memo,'B 보존할 메모');await p.waitForTimeout(600);assert.equal((await raw()).memo,'B 보존할 메모');assert.deepEqual(errors,[]);
 console.log('RESULT MEMO OWNER OK · immediate persisted input, reload, quota retry, same-ID owner change isolation');
}finally{await browser.close();}
