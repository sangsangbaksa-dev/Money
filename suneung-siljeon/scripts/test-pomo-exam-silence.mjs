// Background study timers cannot hijack an active exam or start another automatic study phase.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const time=s=>p.clock.setFixedTime(new Date(s+'+09:00')),read=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
 const nav=async v=>{await p.evaluate(v=>location.hash=v,v);await p.waitForFunction(v=>document.body.dataset.view===v,v);};
 await time('2026-12-23T19:00:00');await p.goto('http://localhost/#home');await p.waitForSelector('#app > *');
 await p.evaluate(()=>localStorage.setItem('md.st.pomoSet',JSON.stringify({focus:5,brk:1,auto:true,subject:'수학'})));
 await nav('st-pomo');await p.waitForSelector('#st-pgo');await p.click('#st-pgo');assert.equal((await read('st.pomoRun')).phase,'focus');
 await time('2026-12-23T19:01:00');await nav('setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('.watch-only');
 const title=await p.title(),exam=(await read('examRun')).run.queue[0];
 await time('2026-12-23T19:05:01');await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomo')||'[]').length===1);
 assert.equal(await read('st.pomoRun'),null,'시험 중 자동 다음 뽀모도로가 시작됨');
 assert.deepEqual(await read('st.pomoNext'),{phase:'brk',cycle:1});
 assert.equal((await read('st.pomo'))[0].sec,300);
 assert.doesNotMatch(await p.locator('#exam-notice').textContent(),/뽀모도로|집중 5분/);
 // A noise focus timer may also end while a real exam is continuing.
 await p.evaluate(async()=>{localStorage.setItem('md.focus',JSON.stringify({start:Date.now()-60000,end:Date.now(),sub:'국어',min:1}));(await import('/js/views/noise.js')).focusCheck('exam');});
 assert.equal(await read('focus'),null);assert.equal((await read('study'))[0].sec,60);
 assert.doesNotMatch(await p.locator('#exam-notice').textContent(),/순공|집중 끝/);
 await p.waitForTimeout(1100);assert.equal(await p.title(),title);
 assert.equal((await read('examRun')).run.queue[0].recordId,exam.recordId);assert.equal((await read('examRun')).run.queue[0].t0,exam.t0);
 assert.deepEqual(errors,[]);console.log('BACKGROUND POMO EXAM SILENCE OK');
}finally{await browser.close();}
