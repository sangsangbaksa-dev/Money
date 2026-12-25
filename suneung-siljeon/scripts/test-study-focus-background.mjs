// Real study/other timer/exam UI with controlled local time and disposable data.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const time=s=>p.clock.setFixedTime(new Date(s+'+09:00'));
 const nav=async view=>{await p.evaluate(v=>location.hash=v,view);await p.waitForFunction(v=>document.body.dataset.view===v,view);};
 const read=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
 await time('2026-12-22T23:59:35');await p.goto('http://localhost/#study');await p.waitForSelector('#go');await p.click('#go');assert.ok(await read('studyRun'));
 await time('2026-12-23T00:00:25');await p.click('#save');await p.waitForSelector('#go');
 assert.deepEqual((await read('study')).map(r=>[r.date,r.sec]),[['2026-12-22',25],['2026-12-23',25]]);assert.equal(await read('studyRun'),null);
 await time('2026-12-23T19:00:00');await p.click('#focus');await time('2026-12-23T19:10:00');await nav('home');
 await time('2026-12-23T19:24:59');await nav('st-pomo');await p.waitForSelector('#st-pgo');await p.click('#st-pgo');assert.equal(await read('st.pomoRun'),null);assert.ok(await read('studyRun'));
 await time('2026-12-23T19:25:01');await p.click('#st-pgo');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomoRun'))?.phase==='focus');
 assert.equal(await read('studyRun'),null);assert.deepEqual((await read('study')).map(r=>r.sec),[25,25,1500]);
 // Separate run that expires during exam. It must be recorded without late bell/restore toast or changing the exam's timer.
 await p.evaluate(()=>localStorage.setItem('md.st.pomoRun','null'));await time('2026-12-23T20:00:00');await nav('study');await p.click('#focus');
 await time('2026-12-23T20:10:00');await nav('setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('.watch-only');
 const before=(await read('examRun')).run.queue[0];await time('2026-12-23T20:25:01');
 const done=await p.evaluate(async()=>{const {studyFocusCheck}=await import('/js/views/study.js');return studyFocusCheck('exam');});
 assert.equal(done,true);assert.equal(await read('studyRun'),null);assert.deepEqual((await read('study')).map(r=>r.sec),[25,25,1500,1500]);
 assert.equal((await read('examRun')).run.queue[0].recordId,before.recordId);assert.equal((await read('examRun')).run.queue[0].t0,before.t0);
 assert.doesNotMatch(await p.locator('#exam-notice').textContent(),/25분 집중|공부 시간/);
 assert.equal(await p.locator('body').getAttribute('data-view'),'exam');
 await p.click('#stop');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>document.body.dataset.view==='home');
 await nav('setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','fourth');await p.selectOption('[name=real]','1');
 await p.click('#f [type=submit]');await p.waitForSelector('#submit');assert.match(await p.locator('#exam-notice').textContent(),/시작 시각.*지났습니다/,'시험 시작 설정 안내는 유지해야 함');
 assert.deepEqual(errors,[]);console.log('STUDY FOCUS BACKGROUND OK');
}finally{await browser.close();}
