import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const base={type:'suneung',sys:'y28',total:30,max:100,date:'2026-12-27',wrong:[]},make=(id,subject,score,total,right)=>({...base,id,title:id,subject,score,total,right});
 const rows=[make('math-good','수학',90,30,27),make('math-test','수학',0,30,0),make('kor','국어',70,45,33)],exams=[{id:'next',date:'2027-01-05',name:'모의고사'}];
 await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));await p.addInitScript(({rows,exams})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md.records',JSON.stringify(rows));localStorage.setItem('md.exams',JSON.stringify(exams));}},{rows,exams});
 await p.goto('http://localhost/#home');await p.waitForSelector('.nextrev');const before=await p.locator('.nextrev').innerText();assert.match(before,/수학.*45%/);
 await p.evaluate(()=>location.hash='records');await p.waitForSelector('.reclist');await p.click('[data-s="수학"]');const trial=p.locator('details.rec').filter({has:p.locator('summary b',{hasText:'math-test'})});await trial.locator('summary').click();await trial.locator('[data-skip]').click();
 const skip=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.statSkip')));assert.equal(skip['math-test'],true);assert.match(await p.locator('.rec strong').first().textContent(),/0/);
 await p.evaluate(()=>location.hash='home');await p.waitForSelector('.nextrev');const after=await p.locator('.nextrev').innerText();assert.match(after,/국어.*70%/);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))),rows);
 // Explicitly reinclude via the supported UI: genuine zero must contribute.
 const toggle=async(subject,id)=>{await p.evaluate(()=>location.hash='records');await p.waitForSelector('.reclist');await p.click('[data-s="'+subject+'"]');const d=p.locator('details.rec').filter({has:p.locator('summary b',{hasText:id})});await d.locator('summary').click();await d.locator('[data-skip]').click();await p.evaluate(()=>location.hash='home');await p.waitForSelector('#nextex .nextex');};
 await toggle('수학','math-test');assert.equal(await p.locator('.nextrev').innerText(),before);
 // One included subject is not sufficient for a cross-subject weak tip.
 await toggle('국어','kor');assert.equal(await p.locator('.nextrev').count(),0);assert.match(await p.locator('#nextex').innerText(),/모의고사/);
 // Unknown score in a second subject cannot be a fabricated weakness.
 await p.evaluate(async()=>{const rows=JSON.parse(localStorage.getItem('md.records'));rows.push({id:'unknown',date:'2026-12-27',subject:'영어',max:100,wrong:[]});localStorage.setItem('md.records',JSON.stringify(rows));const {home}=await import('/views/home.js');home();});assert.equal(await p.locator('.nextrev').count(),0);
 await toggle('국어','kor');assert.equal(await p.locator('.nextrev').innerText(),before);
 assert.deepEqual(errors,[]);console.log('CALENDAR WEAKNESS SCOPE OK · actual exclusion/reinclude, verified zero and unknown score, one-subject hold, unchanged exam history');
}finally{await browser.close();}
