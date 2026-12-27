import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const a={id:'same-exam',name:'수학 모의고사',date:'2027-01-05',memo:'A'},b={...a,name:'국어 모의고사',date:'2027-01-06',memo:'B'},c={id:'separate',name:'다른 시험',date:'2027-01-07',memo:''};
 await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 const test=async(current,incoming)=>{await p.evaluate(async rows=>{localStorage.setItem('md.exams',JSON.stringify(rows));location.hash='records';},current);await p.waitForSelector('#imp',{state:'attached'});
 await p.setInputFiles('#imp',{name:'synthetic-calendar.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],exams:incoming}))});await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.exams')||'[]').some(r=>r?.id==='separate'));await p.locator('.toast').filter({hasText:'새 시험 기록'}).last().waitFor();const notice=await p.locator('.toast').last().innerText(),saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.exams')));await p.evaluate(()=>location.hash='exams');await p.waitForSelector('.exadd');const names=await p.locator('.exi .exbody b').allTextContents();return {notice,saved,names};};
 const first=await test([],[a,b,c]),reverse=await test([],[b,a,c]),existing=await test([a],[b,c]);
 for(const r of [first,reverse]){assert.deepEqual(r.saved,[c]);assert.deepEqual(r.names,['다른 시험']);assert.match(r.notice,/같은 일정 ID에 내용이 다른 1개 묶음.*보류/);assert.match(r.notice,/시험 일정 1개를 불러왔습니다/);}
 assert.deepEqual(existing.saved,[a,c]);assert.deepEqual(existing.names,['수학 모의고사','다른 시험']);assert.match(existing.notice,/기존 일정과 내용이 다른 1개는 현재 일정을 유지/);assert.doesNotMatch(existing.notice,/같은 일정 ID에 내용이 다른/);
 // Normal exact duplicates are not conflicts; numeric legacy IDs and an
 // omitted/empty memo still identify identical dates and content.
 const d={id:7,name:'가상 중복 일정',date:'2027-01-10'},dupe=await test([],[d,{...d,id:'7',memo:''},c]);
 assert.deepEqual(dupe.saved,[c,{...d,id:'7',memo:''}]);assert.match(dupe.notice,/내용이 같은 시험 일정 1개/);assert.doesNotMatch(dupe.notice,/보류|내용이 다른/);
 const already=await test([a],[{...a},c]);assert.deepEqual(already.saved,[a,c]);assert.match(already.notice,/내용이 같은 시험 일정 1개/);
 // A malformed row sharing the same ID cannot make another row authoritative;
 // unrelated valid events still restore and all existing raw rows survive.
 const raw=[null,{unexpected:'원본 보존'}],mixed=await test(raw,[a,{...a,date:'2027-02-30'},c,{id:'malformed-memo',name:'확인 필요',date:'2027-01-12',memo:{toString:'x'}}]);
 assert.deepEqual(mixed.saved,[...raw,c]);assert.match(mixed.notice,/같은 일정 ID에 내용이 다른 1개 묶음/);assert.match(mixed.notice,/형식을 확인할 수 없는 시험 일정 2개/);
 // Existing raw ambiguous duplicate IDs remain untouched, including unrelated
 // recovery rows. A new independent valid event is still appended.
 const ambiguous=await test([a,b,...raw],[{...a},c]);assert.deepEqual(ambiguous.saved,[a,b,...raw,c]);assert.match(ambiguous.notice,/기존에 같은 일정 ID가 여러 개인 1개 묶음/);
 assert.deepEqual(errors,[]);console.log('CALENDAR IMPORT CONFLICTS OK · order-independent same-ID hold, stale current preserved, exact duplicates, unrelated valid/raw rows retained');
}finally{await browser.close();}
