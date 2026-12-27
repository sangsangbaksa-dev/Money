// Actual local app: corrupted schedule source is not an empty calendar; stale delete cannot erase an updated event.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const a=await ctx.newPage(),b=await ctx.newPage();for(const p of [a,b]){p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));}
 const open=async p=>{await p.goto('http://localhost/#exams');await p.reload();await p.waitForSelector('.exadd');};
 const read=()=>a.evaluate(()=>localStorage.getItem('md.exams'));
 const put=v=>a.evaluate(v=>localStorage.setItem('md.exams',v),v);
 const add=async (p,name,date)=>{await p.fill('.exadd [name=name]',name);await p.fill('.exadd [name=date]',date);await p.click('.exadd [type=submit]');};
 await open(a);
 await put('null');await a.reload();await a.waitForSelector('.exadd');await add(a,'새 모의고사','2027-01-06');
 assert.equal(await read(),'null','damaged raw schedule must survive failed add');
 assert.match(await a.textContent('.exmsg'),/일정.*확인/);assert.equal(await a.inputValue('.exadd [name=name]'),'새 모의고사');
 const event={id:'synthetic-exam',name:'기존 일정',date:'2027-01-08',memo:'범위 A'};
 await put(JSON.stringify([null,event,{unexpected:'원본 보존'}]));await a.reload();await a.waitForSelector('.exadd');await add(a,'새 모의고사','2027-01-06');
 const all=JSON.parse(await read());assert.equal(all.length,4);assert.deepEqual(all.slice(0,3),[null,event,{unexpected:'원본 보존'}]);assert.match(await a.locator('.excal').textContent(),/새 모의고사/);
 // A newer revision of the selected event must not be erased by a stale list.
 await open(a);await open(b);const row=a.locator('.exi[data-id=synthetic-exam]');await row.locator('[data-ask]').click();
 await b.evaluate(()=>{const e=JSON.parse(localStorage.getItem('md.exams'));e.find(x=>x?.id==='synthetic-exam').memo='범위 B';localStorage.setItem('md.exams',JSON.stringify(e));});
 await row.locator('[data-del]').click();const newer=JSON.parse(await read());assert.equal(newer.find(x=>x?.id==='synthetic-exam').memo,'범위 B');assert.match(await row.textContent(),/바뀌/);
 // Reopen and delete the intended current row, keeping other/damaged rows intact.
 await open(a);const fresh=a.locator('.exi[data-id=synthetic-exam]');await fresh.locator('[data-ask]').click();await fresh.locator('[data-del]').click();
 assert.equal(JSON.parse(await read()).some(x=>x?.id==='synthetic-exam'),false);assert.ok(JSON.parse(await read()).some(x=>x===null));
 assert.match(await a.textContent('.exmsg'),/원본은 남아 있습니다/);
 // Ambiguous duplicate IDs must not delete two events at once.
 const dup=[event,{...event,name:'다른 일정',date:'2027-01-09'}];
 await put(JSON.stringify(dup));await open(a);const duplicate=a.locator('.exi[data-id=synthetic-exam]').first();await duplicate.locator('[data-ask]').click();await duplicate.locator('[data-del]').click();assert.deepEqual(JSON.parse(await read()),dup);
 // Unparseable disk text is recovery evidence as well.
 await put('damaged');await a.reload();await a.waitForSelector('.exadd');await add(a,'다른 모의고사','2027-01-10');assert.equal(await read(),'damaged');
 // Merge backups through the shared calendar importer; unreadable existing rows are never replaced.
 const incoming={exams:[{id:'imported',name:'가상 가져온 시험',date:'2027-01-11'}]};
 const merge=()=>a.evaluate(async d=>(await import('/js/widgets/stats.js')).importStats(d),incoming);
 assert.equal((await merge()).examSourceBlocked,true);assert.equal(await read(),'damaged');
 const uncertain=[null,{unexpected:'확인되지 않은 원본'},event];await put(JSON.stringify(uncertain));const result=await merge();assert.equal(result.examSourceBlocked,false);
 assert.deepEqual(JSON.parse(await read()).slice(0,3),uncertain);assert.equal(JSON.parse(await read())[3].id,'imported');
 assert.deepEqual(errors,[]);console.log('EXAM CALENDAR INTEGRITY OK');
}finally{await browser.close();}
