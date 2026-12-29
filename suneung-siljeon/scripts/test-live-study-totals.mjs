import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({timezoneId:'Asia/Seoul',viewport:{width:390,height:844},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
 const fixed=async s=>p.clock.setFixedTime(new Date(s+'+09:00'));
 const title=async text=>p.waitForFunction(text=>document.querySelector('#study-today-title')?.textContent===text,text);
 const set=(k,v)=>p.evaluate(async({k,v})=>(await import('/js/core/store.js')).store.set(k,v),{k,v});
 await fixed('2026-12-25T12:00:00');await p.goto('http://localhost/#study');await p.waitForSelector('#go');await p.click('#go');await title('오늘 순공 0분');
 // 저장 가능한 30초가 되기 전까지 경과 시간은 00:29를 넘지 않습니다.
 for (const [when,shown] of [['29.200','00:29'],['29.999','00:29'],['30.000','00:30'],['30.100','00:30'],['59.999','00:59']]) {
  await fixed('2026-12-25T12:00:'+when);
  await p.waitForFunction(text=>document.querySelector('#sw')?.textContent===text,shown);
 }
 const task=p.locator('#addtodo input');await task.fill('입력 중인 할 일');await task.focus();await task.evaluate(el=>el.setSelectionRange(2,4));
 await fixed('2026-12-25T12:15:00');await title('오늘 순공 15분');
 assert.equal(await p.locator('#sw').textContent(),'15:00');assert.match(await p.locator('#study-sub-totals').innerText(),/수학.*15분/s);
 assert.equal(await p.locator('#study-week-bars .barc').last().getAttribute('title'),'15분');
 assert.equal(await task.inputValue(),'입력 중인 할 일');assert.deepEqual(await task.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd]),[true,2,4]);
 await p.click('#pause');await fixed('2026-12-25T12:20:00');await title('오늘 순공 15분');await p.click('#save');await p.waitForSelector('#go');await title('오늘 순공 15분');
 // Start a new timer before midnight, preserve separate day totals after midnight.
 await fixed('2026-12-25T23:55:00');await p.click('#go');await fixed('2026-12-26T00:05:00');await title('오늘 순공 5분');assert.equal(await p.locator('#study-week-bars .barc').last().getAttribute('title'),'5분');
 assert.equal(await p.locator('#study-week-bars .barc').nth(5).getAttribute('title'),'20분');
 await p.click('#save');await p.waitForSelector('#go');await title('오늘 순공 5분');
 // A timer started elsewhere is considered without changing active inputs.
 const start=Date.parse('2026-12-26T00:05:00+09:00');await set('focus',{start,end:start+1500000,t0:start,sub:'국어',sid:'focus-synthetic'});
 await fixed('2026-12-26T00:10:00');await title('오늘 순공 10분');
 assert.match(await p.locator('#study-sub-totals').innerText(),/국어.*5분/s);
 assert.deepEqual(errors,[]);console.log('LIVE STUDY TOTALS OK · actual browser live minutes, paused/saved, midnight, external focus, draft selection preserved');
}finally{await browser.close();}
