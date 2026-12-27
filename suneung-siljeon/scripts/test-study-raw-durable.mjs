import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',now=Date.parse(date+'T12:00:00+09:00');
 await p.clock.setFixedTime(new Date(now));
 await p.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');if(!localStorage.getItem('md.study'))localStorage.setItem('md.study',JSON.stringify({legacy:'읽을 수 없는 기존 기록',data:[{sec:900}]}));});
 await p.goto('http://localhost/#study');await p.waitForSelector('#add');const get=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)||'null'),k);const raw=await get('study');
 await p.click('#add');await p.fill('.dlg [name=m]','5');await p.locator('.dlg form .btn.pri').click();
 assert.deepEqual(await get('study'),raw,'manual append must never replace malformed raw collection');assert.equal(await p.locator('.dlg [name=m]').inputValue(),'5');await p.click('.dlg [data-x]');
 const valid={id:'old',date,subject:'국어',sec:'120',legacy:true},invalid={date:'bad',sec:90};
 await p.evaluate(rows=>localStorage.setItem('md.study',JSON.stringify(rows)),[valid,invalid]);await p.click('#add');await p.fill('.dlg [name=m]','5');await p.locator('.dlg form .btn.pri').click();assert.deepEqual((await get('study')).slice(0,2),[valid,invalid]);
 await p.locator('[data-dl="old"]').click();await p.click('.dlg [data-a="1"]');assert.equal((await get('study')).some(r=>r.id==='old'),false);assert.deepEqual((await get('study'))[0],invalid);
 const sid='aaaaaaaaaaaa',id='timer-studyRun-'+sid+'-'+date,run={sid,subject:'수학',start:now-120000,t0:now-120000,acc:120,days:{[date]:120},paused:true,focus:false};
 const setup=async(key,value,historyKey,history,view)=>{await p.evaluate(({key,value,historyKey,history})=>{localStorage.setItem('md.'+key,JSON.stringify(value));localStorage.setItem('md.'+historyKey,JSON.stringify(history));},{key,value,historyKey,history});await p.evaluate(async view=>(await import('/js/core/router.js')).go(view),view);};
 const old={id,date,subject:'수학',sec:60,old:true};
 await setup('studyRun',run,'study',[old,invalid],'study');await p.click('#save');assert.deepEqual(await get('study'),[old,invalid]);assert.ok((await get('studyRun')).pendingSave);
 const exact={...old,sec:120};await p.evaluate(rows=>localStorage.setItem('md.study',JSON.stringify(rows)),[exact,invalid]);await p.click('#save');assert.equal(await get('studyRun'),null);assert.deepEqual(await get('study'),[exact,invalid]);
 const pomo={sid:'p1',phase:'focus',subject:'수학',start:now-120000,dur:1500,left:1380,days:{[date]:120},paused:true,pausedAt:now,cycle:1,pendingSave:{at:now,full:false,stop:true}};
 await setup('st.pomoRun',pomo,'st.pomo',raw,'st-pomo');await p.click('#st-pstop');assert.deepEqual(await get('st.pomo'),raw);assert.ok((await get('st.pomoRun')).pendingSave);
 const oldPomo={id:'pomo-p1-'+date,date,subject:'수학',sec:60,full:false};
 await p.evaluate(rows=>localStorage.setItem('md.st.pomo',JSON.stringify(rows)),[oldPomo,invalid]);await p.click('#st-pstop');assert.deepEqual(await get('st.pomo'),[oldPomo,invalid]);assert.ok((await get('st.pomoRun')).pendingSave);
 await p.evaluate(rows=>localStorage.setItem('md.st.pomo',JSON.stringify(rows)),[invalid]);await p.click('#st-pstop');assert.equal(await get('st.pomoRun'),null);assert.deepEqual((await get('st.pomo'))[0],invalid);assert.equal((await get('st.pomo')).at(-1).sec,120);
 assert.deepEqual(errors,[]);console.log('STUDY RAW DURABLE OK');
}finally{await b.close();}
