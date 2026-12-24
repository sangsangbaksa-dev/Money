// 숫자가 문자열로 들어 있던 임시 답안 복원, 중복·오류 화면 표시와 실제 채점.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch();
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'math',mathLayout:'sample28',prep:'0',omr:'digital',noise:'off',voice:'off',fix:'free'});});
 await fillCandidate(p);
 const mark=(q,v)=>p.locator(`#omr .b[data-q="${q}"][data-v="${v}"]`);
 await mark(1,2).click();await mark('22_2',3).click();
 await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun')),m=d.run.queue[0].marks;m[1]=['２',2];m.id0=['1'];m['22_2']=['3'];m[2]=['6'];m[3]=['7'];m[4]=['1','2'];m['23_2']=['x'];localStorage.setItem('md.examRun',JSON.stringify(d));});
 await p.reload();await p.waitForSelector('#omr .b[data-q="1"]');
 for(const [q,v] of [[1,2],['id0',1],['22_2',3],[4,1],[4,2]])assert.equal(await mark(q,v).getAttribute('aria-pressed'),'true',q+' 시각 마킹 복원 실패');
 assert.equal(await p.locator('#o22').textContent(),'3');assert.equal(await p.locator('#o23').textContent(),'오류');
 const live=await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run.queue[0].marks;});assert.deepEqual(live[1],[2]);assert.deepEqual(live[4],[1,2]);
 await p.click('#submit');await p.waitForSelector('.precheck');
 assert.match(await p.locator('.precheck').innerText(),/객관식 2문항의 잘못된 마킹/);assert.match(await p.locator('.precheck').innerText(),/단답형 1문항의 마킹 자리 또는 숫자/);
 await p.click('.precheck [data-j="2"]');await mark(2,4).click();assert.equal(await mark(2,4).getAttribute('aria-pressed'),'true');
 await p.click('#submit');await p.waitForSelector('.precheck');assert.match(await p.locator('.precheck').innerText(),/객관식 1문항의 잘못된 마킹/);
 await p.click('.precheck [data-a="1"]');await p.waitForSelector('#paste');
 await p.fill('#paste','2411'+'1'.repeat(17)+' 3 '+'1 '.repeat(8));await p.click('#grade-btn');await p.waitForSelector('.scorebig');
 const r=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).at(-1));
 assert.equal(r.right,3);assert.equal(r.wrong.find(w=>w.q===3).a,'오류');assert.equal(r.wrong.find(w=>w.q===4).a,'중복');assert.equal(r.wrong.find(w=>w.q===23).a,'오류');
 assert.deepEqual(errors,[]);console.log('RESTORE MARKS OK · numeric strings, duplicate, invalid, correct and grade');
}finally{await browser.close();}
