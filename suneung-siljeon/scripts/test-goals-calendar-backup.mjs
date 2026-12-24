// 합치기 백업은 기존 목표와 시험 일정을 삭제하지 않습니다. 가상 기록만 사용합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 await page.goto('http://localhost/#records');await page.waitForSelector('#imp',{state:'attached'});
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('goals',{dday:{label:'수능',date:''},targets:{수학:90}});});
 await page.setInputFiles('#imp',{name:'goals.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],goals:{dday:{label:'모의고사',date:'2027-03-01'},targets:{수학:50,국어:80}}}))});
 await page.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();
 const r=await page.evaluate(()=>JSON.parse(localStorage.getItem('md.goals')));
 assert.deepEqual(r,{dday:{label:'모의고사',date:'2027-03-01'},targets:{수학:90,국어:80}});
 await page.setInputFiles('#imp',{name:'old-goals.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],goals:{dday:{label:'과거',date:'2020-01-01'},targets:{수학:20,영어:85}}}))});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.goals')).targets.영어===85);
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.goals'))),{dday:{label:'모의고사',date:'2027-03-01'},targets:{수학:90,국어:80,영어:85}});
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('exams',Array.from({length:100},(_,i)=>({id:'current-'+i,date:'2027-01-01',name:'가상 시험 '+i,memo:''})));});
 await page.setInputFiles('#imp',{name:'exams.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],exams:[{id:'old-import',date:'2020-01-01',name:'오래된 시험',memo:''}]}))});
 await page.locator('.toast').filter({hasText:'기존 시험 일정은 유지'}).waitFor();
 const calendar=await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('md.exams'));return {count:l.length,current:l.filter(x=>x.id.startsWith('current-')).length,old:l.some(x=>x.id==='old-import')};});
 assert.deepEqual(calendar,{count:100,current:100,old:false});assert.deepEqual(errors,[]);
 // 한 자리 여유가 있다면 과거보다 가까운 미래의 일정부터 가져옵니다.
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('exams',store.get('exams',[]).slice(0,99));});
 await page.setInputFiles('#imp',{name:'future.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],exams:[{id:'old-import',date:'2020-01-01',name:'오래된 시험'},{id:'far',date:'2099-01-01',name:'먼 시험'},{id:'near',date:'2098-01-01',name:'가까운 시험'}]}))});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.exams')).some(x=>x.id==='near'));
 const final=await page.evaluate(()=>JSON.parse(localStorage.getItem('md.exams')).map(x=>x.id));assert.equal(final.length,100);assert.ok(!final.includes('far')&&!final.includes('old-import'));
 // 한도가 꽉 찬 상태의 새 일정 추가도 기존 시험을 자동으로 지우면 안 됩니다.
 await page.evaluate(async()=>{const {renderExamCalendar}=await import('/widgets/stats.js');const app=document.querySelector('#app');app.innerHTML='<div id="fixture-calendar"></div>';renderExamCalendar(document.querySelector('#fixture-calendar'));});
 await page.fill('.exadd [name=name]','새로운 시험');await page.fill('.exadd [name=date]','2099-02-01');await page.click('.exadd [type=submit]');
 assert.match(await page.textContent('.exmsg'),/100개/);assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.exams')).map(x=>x.id)),final);
 assert.equal(await page.inputValue('.exadd [name=name]'),'새로운 시험');
 // 쓰기가 실패했을 때 화면에만 추가/삭제하고 입력 내용까지 잃어서는 안 됩니다.
 await page.evaluate(async()=>{const {store}=await import('/core/store.js'),{renderExamCalendar}=await import('/widgets/stats.js');store.set('exams',[{id:'keep',date:'2099-01-01',name:'기존 일정',memo:''}]);renderExamCalendar(document.querySelector('#fixture-calendar'));const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockExam&&k==='md.exams')throw new DOMException('full','QuotaExceededError');return set.call(this,k,v);};window.blockExam=true;});
 await page.fill('.exadd [name=name]','저장할 시험');await page.fill('.exadd [name=date]','2099-02-01');await page.click('.exadd [type=submit]');
 assert.match(await page.textContent('.exmsg'),/저장하지 못/);assert.equal(await page.inputValue('.exadd [name=name]'),'저장할 시험');assert.deepEqual(await page.evaluate(async()=>{const {store}=await import('/core/store.js');return store.get('exams',[]).map(x=>x.id);}),['keep']);
 await page.click('[data-ask]');await page.click('[data-del]');assert.match(await page.textContent('.exconf'),/저장하지 못/);assert.equal(await page.locator('.exi').count(),1);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.exams')).length),1);
 await page.evaluate(()=>window.blockExam=false);await page.click('[data-del]');assert.equal(await page.locator('.exi').count(),0);
 await page.fill('.exadd [name=name]','저장할 시험');await page.fill('.exadd [name=date]','2099-02-01');await page.click('.exadd [type=submit]');assert.equal(await page.locator('.exi').count(),1);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.exams'))[0].name),'저장할 시험');assert.deepEqual(errors,[]);
 console.log('GOALS CALENDAR BACKUP OK · 기존 목표/다가오는 시험 일정 보존');

}finally{await browser.close()}
