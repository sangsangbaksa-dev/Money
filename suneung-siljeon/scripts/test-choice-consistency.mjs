import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {candidateChoiceIssue} from '../public/js/exam/candidate.js';
import {fillCandidate} from './candidate-fixture.mjs';
const choices=['화법과 작문','언어와 매체'],base={spec:{choices},choice:choices[0],marks:{choice:[1]}};
assert.equal(candidateChoiceIssue(base),null);
for(const marks of [[],[1,2],[3],['1']])assert.equal(candidateChoiceIssue({...base,marks:{choice:marks}}).field,'choice');
assert.match(candidateChoiceIssue({...base,marks:{choice:[2]}}).text,/화법과 작문.*언어와 매체/);
assert.equal(candidateChoiceIssue({...base,spec:{}}),null);
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:1024,height:768},serviceWorkers:'block',timezoneId:'Asia/Seoul'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-12-26T12:00:00+09:00')});
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=sys]','y27');await p.waitForSelector('[name=korC]');await p.selectOption('[name=korC]','0');
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]','digital');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#omr');
 await fillCandidate(p);await p.locator('#omr .b[data-q="form"][data-v="1"]').click();
 // A wrong elective is not merely a warning that can be ignored.
 await p.locator('#omr .b[data-q="choice"][data-v="2"]').click();await p.click('#submit');
 await p.locator('.precheck [data-field="choice"]').waitFor();assert.equal(await p.locator('.precheck [data-a="1"]').count(),0);
 assert.match(await p.locator('.precheck [data-field="choice"]').innerText(),/화법과 작문.*언어와 매체/);
 await p.locator('.precheck [data-field="choice"]').click();
 assert.equal(await p.evaluate(()=>document.activeElement.querySelector('[data-q="choice"]')?.dataset.v),'1');
 await p.locator('#omr .b[data-q="choice"][data-v="1"]').click();await p.click('#submit');await p.locator('.precheck [data-a="1"]').waitFor();
 assert.equal(await p.locator('.precheck [data-field="choice"]').count(),0);await p.locator('.precheck [data-a="0"]').click();
 // Natural end cannot rewrite the physical mark or silently mix subjects.
 await p.locator('#omr .b[data-q="choice"][data-v="2"]').click();await p.clock.fastForward(80*60*1000+1500);
 await p.waitForSelector('#grade-btn');
 const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0]);
 assert.equal(stored.choice,'화법과 작문');assert.deepEqual(stored.marks.choice,[2]);assert.ok(stored.identityIncomplete.some(s=>s.includes('언어와 매체')));
 assert.ok(await p.locator('#grade-skip').isVisible());await p.fill('#paste','1'.repeat(45));await p.click('#grade-btn');
 await p.locator('.dlg').waitFor();assert.match(await p.locator('.dlg').innerText(),/설정한 과목\(화법과 작문\)/);
 await p.locator('.dlg [data-a="0"]').click();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 await p.click('#grade-skip');await p.locator('.dlg [data-a="1"]').click();await p.waitForFunction(()=>document.body.dataset.view==='home');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);assert.deepEqual(errors,[]);
 console.log('CHOICE CONSISTENCY OK · 2027 elective mismatch blocked, correct focus, simulated timer end and explicit no-score exit');
}finally{await browser.close();}
