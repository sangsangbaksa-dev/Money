// 전각 숫자와 소수 구분자: 실제 채점표·임시 저장·이전 정답 및 오답 손실 회귀.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {normAns, validMark, validPoints, pointCents} from '../public/js/lib/exam-record.js';
import {fillCandidate} from './candidate-fixture.mjs';
assert.equal(normAns('２３'),'23');assert.ok(validMark('０',{short:[1]},1));
assert.equal(pointCents('２．５'),250);
for(const v of ['①','２．５５５','－１','２，５','²',{},true])assert.equal(validPoints(v),false,String(v));
for(const v of ['⑥','²','１２３４','2．3',{},true])assert.equal(validMark(v,{short:[1]},1),false,String(v));
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
   if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();
   return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));
 });
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 const start=mode=>p.evaluate(async mode=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'math',mathLayout:'sample28',prep:'0',omr:mode,noise:'off',voice:'off'});},mode);
 const input=(kind,q)=>p.locator(`#kt input[data-${kind}="${q}"]`);
 const draft=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].gradeDraft);
 const records=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));
 const key='1'.repeat(21)+' '+Array(9).fill('23').join(' ');
 await start('paper');await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
 await p.fill('#paste',key);await p.fill('#mine',key);
 const p1=+(await input('p',1).inputValue()),p2=+(await input('p',2).inputValue());
 await input('k',22).fill('２３');await input('m',22).fill('２３');await input('p',1).fill('２．５');await input('p',2).fill(String(p2+p1-2.5));
 assert.equal(await input('k',22).inputValue(),'23');assert.equal(await input('m',22).inputValue(),'23');assert.equal(await input('p',1).inputValue(),'2.5');
 assert.equal((await draft()).key[22],'23');assert.equal((await draft()).pts[1],'2.5');
 // 구버전에서 입력한 전각 초안도 복구하면서 같은 값으로 보입니다.
 await p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun'));const g=d.run.queue[0].gradeDraft;g.key[22]='２３';g.mine[22]='２３';g.pts[1]='２．５';localStorage.setItem('md.examRun',JSON.stringify(d));});
 await p.reload();await p.waitForSelector('#kt');
 assert.equal(await input('k',22).inputValue(),'23');assert.equal(await input('m',22).inputValue(),'23');assert.equal(await input('p',1).inputValue(),'2.5');
 await input('p',1).fill('２．５５５');await p.click('#grade-btn');assert.match(await p.locator('.toast').last().textContent(),/1번 배점/);
 await input('p',1).fill('２．５');await input('k',22).fill('²');await p.click('#grade-btn');assert.match(await p.locator('.toast').last().textContent(),/22번 단답형/);
 await input('k',22).fill('２３');await p.click('#grade-btn');await p.waitForSelector('.scorebig');
 const r=(await records())[0];assert.equal(r.score,r.max);assert.equal(r.right,30);
 // 이전에 저장된 전각 정답과 배점을 불러오고, 옮겨 적지 못한 2.5점 손실도 정확히 계산합니다.
 await p.evaluate(()=>{const k='md.key.math.sample28';const old=JSON.parse(localStorage.getItem(k));old.key[1]='１';old.key[22]='２３';old.pts[1]='２．５';localStorage.setItem(k,JSON.stringify(old));});
 await start('transfer');await p.waitForSelector('#strip');
 await p.locator('#strip .sb[data-q="1"][data-v="1"]').click();
 await p.click('#tstart');await fillCandidate(p);await p.locator('#omr .b[data-q="1"][data-v="2"]').click();
 await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#oldkey');
 await p.click('#oldkey');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'paste','이전 정답 불러온 후 포커스가 사라짐');
 assert.equal(await p.locator('#kt [data-k="1"][data-v="1"]').getAttribute('aria-pressed'),'true');
 assert.equal(await input('k',22).inputValue(),'23');assert.equal(await input('p',1).inputValue(),'2.5');
 await p.click('#grade-btn');await p.waitForSelector('.scorebig');
 const last=(await records()).at(-1);assert.equal(last.mis.find(x=>x.q===1).lost,2.5);assert.deepEqual(errors,[]);
 console.log('SCORE WIDTH OK · paper input, old draft/key, rejection and transfer loss');
}finally{await browser.close();}
