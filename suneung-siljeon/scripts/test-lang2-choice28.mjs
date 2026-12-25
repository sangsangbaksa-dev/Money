// 2028: optional language selection is shown only for fifth-period practice.
// Do not reuse a Chinese answer key for Japanese or mix their analysis records.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
  const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');assert.ok(!await p.locator('#lang2-option').isVisible());
 await p.selectOption('[name=scope]','day5');assert.ok(await p.locator('#lang2-option').isVisible());
 await p.selectOption('[name=scope]','fourth');assert.ok(!await p.locator('#lang2-option').isVisible());
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','lang2');assert.ok(await p.locator('#lang2-option').isVisible());
 assert.deepEqual(await p.locator('[name=lang2Choice] option').evaluateAll(o=>o.map(x=>x.value)),['','독일어','프랑스어','스페인어','중국어','일본어','러시아어','아랍어','베트남어','한문']);
 const start=async choice=>{
  await p.selectOption('[name=lang2Choice]',choice);assert.match(await p.locator('#exam-summary').innerText(),new RegExp(choice));
  await p.selectOption('[name=omr]','paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');
  await p.locator('#f [type=submit]').click();await p.waitForSelector('#submit');
  assert.match(await p.locator('.examtop .et-sub').innerText(),new RegExp(choice));
  await p.reload();await p.waitForSelector('#submit');assert.match(await p.locator('.examtop .et-sub').innerText(),new RegExp(choice));
  await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
  assert.match(await p.locator('#ttl').inputValue(),new RegExp(choice));
 };
 const grade=async answer=>{await p.fill('#paste',answer.repeat(20));await p.fill('#mine',answer.repeat(20));await p.click('#grade-btn');await p.waitForSelector('.scorebig');await p.click('#next');await p.waitForSelector('.rctbl');};
 await start('중국어');assert.equal(await p.locator('#oldkey').count(),0);await grade('1');
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await start('일본어');assert.equal(await p.locator('#oldkey').count(),0,'다른 외국어 정답표 공유');await grade('2');
 const data=await p.evaluate(async()=>{const {sameExam}=await import('/js/lib/exam-record.js');const rows=JSON.parse(localStorage.getItem('md.records'));return {choices:rows.map(r=>r.choice),same:sameExam(rows[0],rows[1]),keys:Object.keys(localStorage).filter(k=>k.startsWith('md.key.lang2.')).sort()};});
 assert.deepEqual(data.choices,['중국어','일본어']);assert.equal(data.same,false);assert.deepEqual(data.keys,['md.key.lang2.y28.일본어','md.key.lang2.y28.중국어']);
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await start('중국어');await p.locator('#oldkey').waitFor();await p.click('#oldkey');assert.equal(await p.locator('#kt .on[data-k="1"]').getAttribute('data-v'),'1');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);console.log('LANG2 2028 OK: 9 actual options, reload identity, answer-key/record isolation');
}finally{await browser.close();}
