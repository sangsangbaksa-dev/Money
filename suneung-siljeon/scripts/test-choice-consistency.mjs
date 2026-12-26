import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:1024,height:768},serviceWorkers:'block',timezoneId:'Asia/Seoul'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-26T12:00:00+09:00')});
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=sys]','y27');await p.waitForSelector('[name=korC]');await p.selectOption('[name=korC]','0');
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]','digital');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#omr');
 // 실제 답안지에는 선택과목 마킹란이 없습니다. 시험 설정에서 고른 과목의 답란(35~45번)을 그대로 씁니다.
 assert.equal(await p.locator('#omr .b[data-q="choice"]').count(),0);
 await fillCandidate(p);await p.locator('#omr .b[data-q="35"][data-v="1"]').click();
 await p.clock.fastForward(80*60*1000+1500);await p.waitForSelector('#grade-btn');
 const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0]);
 assert.equal(stored.choice,'화법과 작문');assert.equal(stored.marks.choice,undefined);assert.ok(!stored.identityIncomplete?.length);
 await p.fill('#paste','1'.repeat(45));await p.click('#grade-btn');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length===1);
 const rec=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
 assert.equal(rec.choice,'화법과 작문');assert.equal(rec.right,1);
 assert.deepEqual(errors,[]);
 console.log('CHOICE CONSISTENCY OK · 2027 elective comes from setup, no elective bubble, timer end and scoring');
}finally{await browser.close();}
