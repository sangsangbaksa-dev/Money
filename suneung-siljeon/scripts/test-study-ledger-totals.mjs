import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',row=(id,date,sec)=>({id,date,sec,subject:'수학'});
 const today=row('dup',date,600),old=row('old','2026-12-19',3600),conflict=[row('bad',date,300),row('bad',date,3600)];
 const study=[today,today,old,...conflict],pomo=[row('p',date,true),row('n',date,-500),row('known',date,300)];
 await p.addInitScript(({study,pomo})=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,study,'st.pomo':pomo}))localStorage.setItem('md.'+k,JSON.stringify(v));},{study,pomo});
 await p.clock.setFixedTime(new Date(date+'T12:00:00+09:00'));await p.goto('http://localhost/#home');await p.waitForSelector('.dash-stats');
 const go=async(v,sel)=>{await p.goto('http://localhost/#'+v);await p.waitForSelector(sel);};
 const total=()=>p.evaluate(async()=>{const m=await import('/js/domain/model.js');return m.studyToday();});
 assert.equal(await total(),900,'exact duplicates once, conflicting and impossible rows excluded');assert.match(await p.locator('.dash-stats [data-go=study]').textContent(),/확인 15분/);
 await go('study','#study-today-title');assert.match(await p.locator('#study-today-title').innerText(),/확인 15분/);assert.match(await p.locator('#study-sub-totals').innerText(),/15분/);
 await go('st-report','.st-rtiles');assert.match(await p.locator('.st-sum').innerText(),/비교.*보류/);assert.match(await p.locator('.st-rtiles .tile').first().textContent(),/확인 15분/);
 // Incomplete totals cannot silently fail or award a challenge.
 await p.evaluate(()=>localStorage.setItem('md.st.chal',JSON.stringify({id:'test',start:'2026-12-26',days:1,min:10,title:'가상 목표'})));
 const status=await p.evaluate(async()=>{const c=await import('/js/views/challenge.js');return {state:c.status().cells[0].st,msg:c.checkChallenge()};});assert.deepEqual(status,{state:'unknown',msg:''});
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.st.chal')).id),'test');
 // Legacy no-ID rows remain distinct; old malformed dated row affects neither current period.
 await p.evaluate(({today,old})=>{localStorage.setItem('md.study',JSON.stringify([today,today,old,{date:'2026-11-01',sec:-25},...Array.from({length:2},()=>({date:'2026-12-26',subject:'수학',sec:60}))]));localStorage.setItem('md.st.pomo','[]');},{today,old});
 await go('home','.dash-stats');assert.equal(await total(),720);assert.match(await p.locator('.dash-stats [data-go=study]').textContent(),/12분/);assert.doesNotMatch(await p.locator('.dash-stats [data-go=study]').textContent(),/확인/);
 await go('st-report','.st-rtiles');assert.match(await p.locator('.st-sum').innerText(),/덜 공부/);assert.equal(await p.evaluate(async()=>{const c=await import('/js/views/challenge.js');return c.status().cells[0].st;}),'ok');
 // Raw malformed top-level is not evidence of 0 minutes or no activity.
 await p.evaluate(()=>{localStorage.setItem('md.study','{broken');localStorage.setItem('md.st.pomo','[]');});
 await go('home','.dash-stats');assert.match(await p.locator('.dash-stats [data-go=study]').textContent(),/시간 미확인/);
 await go('st-report','.st-rtiles');assert.match(await p.locator('.st-sum').innerText(),/비교.*보류/);assert.equal(await p.evaluate(()=>localStorage.getItem('md.study')),'{broken');assert.deepEqual(errors,[]);
 console.log('STUDY LEDGER TOTALS OK');
}finally{await b.close();}
