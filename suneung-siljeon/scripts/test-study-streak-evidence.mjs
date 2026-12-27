import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',row=(id,date,sec)=>({id,date,sec,subject:'수학'}),known=[row('today',date,300),row('yesterday','2026-12-25',1200)],conflict=[row('c','2026-12-24',600),row('c','2026-12-24',900)];
 await p.addInitScript(rows=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,study:rows,'st.streak':{goal:10}}))localStorage.setItem('md.'+k,JSON.stringify(v));},[...known,...conflict,row('bad-today',date,-1)]);
 await p.clock.setFixedTime(new Date(date+'T12:00:00+09:00'));await p.goto('http://localhost/#st-streak');await p.waitForSelector('.grid4');
 const tile=i=>p.locator('.grid4 .tile').nth(i).textContent(),cell=d=>p.locator('.st-grass [data-d="'+d+'"]'),set=rows=>p.evaluate(rows=>localStorage.setItem('md.study',JSON.stringify(rows)),rows),refresh=async()=>{await p.reload();await p.waitForSelector('.st-goalf');};
 assert.match(await tile(0),/확인 1일/);assert.match(await tile(1),/확인 1일/);assert.match(await tile(2),/확인 1일/);assert.match(await tile(3),/확인 1일/);
 assert.match(await p.locator('.st-note').innerText(),/기록.*확인/);assert.doesNotMatch(await p.locator('.st-note').innerText(),/연속 2일이 됩니다/);assert.match(await cell('2026-12-24').getAttribute('aria-label'),/시간 미확인/);
 await cell('2026-12-24').click();assert.match(await p.locator('#st-gpick').innerText(),/시간 미확인/);
 assert.match(await cell('2026-12-25').getAttribute('aria-label'),/20분$/);
 // Damage beyond current/30-day gaps cannot taint exact current or month.
 await set([...known,row('old','2026-10-01',-1)]);await refresh();
 assert.match(await tile(0),/연속 공부1일/);assert.doesNotMatch(await tile(0),/확인/);assert.match(await tile(1),/확인 1일/);assert.doesNotMatch(await tile(3),/확인/);assert.match(await p.locator('.st-note').innerText(),/연속 2일이 됩니다/);
 // Confirmed threshold still proves success despite additional uncertain time.
 await set([row('today',date,600),known[1],row('bad-today',date,-1)]);await refresh();assert.match(await tile(0),/2일/);assert.doesNotMatch(await tile(0),/확인/);assert.match(await p.locator('.st-note').innerText(),/목표를 달성/);
 await p.evaluate(()=>localStorage.setItem('md.study','{broken'));await refresh();assert.match(await tile(0),/미확인/);assert.match(await p.locator('.st-big').textContent(),/시간 미확인/);assert.equal(await cell(date).count(),1);
 assert.doesNotMatch(await p.locator('#app').innerText(),/아직 공부 기록이 없습니다/);assert.equal(await p.evaluate(()=>localStorage.getItem('md.study')),'{broken');assert.deepEqual(errors,[]);
 console.log('STUDY STREAK EVIDENCE OK');
}finally{await b.close();}
