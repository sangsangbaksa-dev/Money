import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',old={id:'existing',date,subject:'수학',sec:'900',metadata:'원본'},damaged={id:'damaged',date:'unknown',sec:600,raw:'원본'},next={id:'new',date,subject:'국어',sec:300};
 await p.addInitScript(rows=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,study:rows}))localStorage.setItem('md.'+k,JSON.stringify(v));},[old,damaged]);
 await p.clock.setFixedTime(new Date(date+'T12:00:00+09:00'));await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 const get=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.study'))),upload=async rows=>{await p.setInputFiles('#imp',{name:'analysis.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],study:rows}))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();await p.waitForSelector('#imp',{state:'attached'});};
 await upload([next]);let saved=await get();assert.deepEqual(saved.filter(x=>x.id!=='new'),[old,damaged]);assert.deepEqual(saved.find(x=>x.id==='new'),next);
 // Same ID with different evidence must not silently erase the original or
 // count both; retain both and label uncertainty, exact repeat idempotent.
 const different={...old,sec:1800};await upload([different,next]);saved=await get();assert.deepEqual(saved.filter(x=>x.id==='existing').map(x=>x.sec),['900',1800]);assert.equal(await p.evaluate(async()=>(await import('/js/domain/model.js')).studyToday()),300);await upload([different,next]);assert.deepEqual(await get(),saved);
 // An unreadable ledger stays byte-for-byte intact; independent import still
 // succeeds with a specific reason that the study section was skipped.
 await p.evaluate(()=>localStorage.setItem('md.study','{broken legacy'));await upload([next]);assert.equal(await p.evaluate(()=>localStorage.getItem('md.study')),'{broken legacy');assert.match(await p.locator('.toast').last().textContent(),/공부 기록.*원본.*유지/);
 // The current cap may still trim healthy history as before, but cannot
 // silently discard an unidentified damaged row or one conflicting side.
 const capped=[damaged,...Array.from({length:5999},(_,i)=>({id:'cap-'+i,date,subject:'수학',sec:60}))];
 await p.evaluate(rows=>localStorage.setItem('md.study',JSON.stringify(rows)),capped);await upload([next]);assert.deepEqual(await get(),capped);assert.match(await p.locator('.toast').last().textContent(),/공부 기록.*원본.*유지/);
 assert.deepEqual(errors,[]);console.log('ANALYSIS STUDY RAW PRESERVATION OK');
}finally{await b.close();}
