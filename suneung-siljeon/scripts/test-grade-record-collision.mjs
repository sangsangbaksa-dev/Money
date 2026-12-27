import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');});await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));
 const tap=s=>p.locator(s).tap(),choose=yes=>tap('.dlg [data-a="'+(+yes)+'"]'),draft=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))?.run),rows=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]'));
 const start=async()=>{
   await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await tap('#f [type=submit]');await p.waitForSelector('#submit');await tap('#submit');await choose(true);await p.waitForSelector('#grade-btn');await p.fill('#mine','2'.repeat(45));await p.fill('#paste','2'.repeat(45));await p.fill('#ttl','내 국어 연습');return (await draft()).done[0].recordId;
 };
 const defer=async()=>{await tap('#grade-later');await p.waitForFunction(()=>document.body.dataset.view==='home');await p.goto('http://localhost/#setup');await p.reload();await p.waitForSelector('#f');};
 const resume=async()=>{await p.waitForSelector('#resume');await tap('#resume');await p.waitForSelector('#grade-btn');assert.equal(await p.inputValue('#mine'),'2'.repeat(45));assert.equal(await p.inputValue('#ttl'),'내 국어 연습');};
 let id=await start();
 const old={id,date:'2026-10-01',examAt:Date.parse('2026-10-01T08:40:00+09:00'),type:'suneung',sys:'y28',subject:'수학',title:'다른 오래된 시험',score:'30',max:100,total:30,wrong:[],rawExtra:'원본'},raw=[null,old,{id:'legacy-extra',subject:'영어',score:'7',wrong:[],memo:'날짜 없는 원본'}];
 await p.evaluate(raw=>localStorage.setItem('md.records',JSON.stringify(raw)),raw);await defer();assert.equal(await p.locator('#resume').count(),1);
 await tap('#f [type=submit]');await p.waitForSelector('.dlg');await choose(false);assert.equal((await draft()).done[0].recordId,id);await resume();
 await tap('#grade-btn');await p.waitForSelector('.dlg');assert.match(await p.locator('#askm').innerText(),/새 기록/);await choose(false);assert.equal((await draft()).done[0].recordId,id);assert.deepEqual(await rows(),raw);assert.equal(await p.inputValue('#mine'),'2'.repeat(45));
 // If the conflicting row changes during consent, keep the form and ask again.
 await tap('#grade-btn');await p.waitForSelector('.dlg');const changed=[raw[0],{...old,title:'다른 시험 제목 변경'},raw[2]];
 await p.evaluate(changed=>localStorage.setItem('md.records',JSON.stringify(changed)),changed);await choose(true);
 assert.deepEqual(await rows(),changed);assert.equal((await draft()).done[0].recordId,id);assert.equal(await p.inputValue('#mine'),'2'.repeat(45));
 await tap('#grade-btn');await p.waitForSelector('.dlg');
 // A new unrelated row is not a reason to overwrite others or discard input.
 const latest=[...changed,{id:'another-local',date:'2026-12-25',subject:'영어',total:20,score:10,max:50,wrong:[]}];
 await p.evaluate(latest=>localStorage.setItem('md.records',JSON.stringify(latest)),latest);await choose(true);await p.waitForSelector('.scorebig');let saved=await rows();assert.deepEqual(saved.slice(0,latest.length),latest);assert.notEqual(saved.at(-1).id,id);assert.equal(saved.at(-1).score,100);await tap('#next');
 // Bare tombstone does not prove this pending draft was explicitly deleted.
 id=await start();await p.evaluate(id=>localStorage.setItem('md.deleted',JSON.stringify([id])),id);await defer();await resume();await tap('#grade-btn');await p.waitForSelector('.dlg');assert.match(await p.locator('#askm').innerText(),/새 기록/);await choose(true);await p.waitForSelector('.scorebig');saved=await rows();assert.notEqual(saved.at(-1).id,id);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.deleted'))),[id]);await tap('#next');
 // True cleanup-gap receipt remains idempotent on reload; old exact-grade
 // evidence without the new receipt is also recognized, not just the ID.
 id=await start();
 await p.evaluate(()=>{const native=Storage.prototype.setItem;window.gap=false;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k==='md.examRun'&&window.gap)throw new DOMException('fixture quota','QuotaExceededError');const r=native.call(this,k,v);if(this===localStorage&&k==='md.records')window.gap=true;return r;};});
 await tap('#grade-btn');await p.waitForSelector('.scorebig');const committed=await rows(),gap=await draft();assert.equal(gap.done[0].recordId,id);assert.ok(gap.done[0].gradeCommitReceipt);assert.equal(gap.done[0].saved,undefined);
 await p.reload();await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),0);assert.deepEqual(await rows(),committed);
 await p.evaluate(gap=>{for(const s of [...gap.queue,...gap.done])delete s.gradeCommitReceipt;localStorage.setItem('md.examRun',JSON.stringify({at:Date.now(),run:gap}));},gap);await p.reload();await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),0);assert.deepEqual(await rows(),committed);
 // Even matching exam metadata is insufficient for mismatched legacy score evidence.
 await p.evaluate(({gap,id})=>{for(const s of [...gap.queue,...gap.done])delete s.gradeCommitReceipt;localStorage.setItem('md.examRun',JSON.stringify({at:Date.now(),run:gap}));const rows=JSON.parse(localStorage.getItem('md.records'));rows.find(r=>r?.id===id).score=99;localStorage.setItem('md.records',JSON.stringify(rows));},{gap,id});await p.reload();await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),1);
 // Saved state is explicit evidence even when the record is subsequently removed.
 await p.evaluate(({gap,id})=>{for(const s of [...gap.queue,...gap.done]){s.saved=true;delete s.gradeDraft;}localStorage.setItem('md.examRun',JSON.stringify({at:Date.now(),run:gap}));localStorage.setItem('md.records',JSON.stringify(JSON.parse(localStorage.getItem('md.records')).filter(r=>r?.id!==id)));localStorage.setItem('md.deleted',JSON.stringify([id]));},{gap,id});
 await p.reload();await p.waitForSelector('#f');assert.equal(await p.locator('#resume').count(),0);
 // Unreadable record storage cannot be overwritten by grading.
 id=await start();await p.evaluate(()=>localStorage.setItem('md.records','{broken records'));await tap('#grade-btn');assert.match(await p.locator('.toast').last().textContent(),/시험 기록.*확인/);assert.equal(await p.evaluate(()=>localStorage.getItem('md.records')),'{broken records');assert.equal((await draft()).done[0].recordId,id);assert.equal((await draft()).done[0].gradeDraft.fields.mine,'2'.repeat(45));
 assert.deepEqual(errors,[]);console.log('GRADE RECORD COLLISION OK');
}finally{await b.close()}
