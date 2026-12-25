import {createRequire} from 'node:module';import path from 'node:path';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)), {chromium}=createRequire(import.meta.url)('playwright'), b=await chromium.launch({args:['--mute-audio']});
try{for(const type of ['legacy','early-prep','normal']){let p=await b.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});return r.fulfill({path:path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname))}).catch(()=>r.fulfill({status:404,body:''}));});await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
await p.evaluate(async type=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'day',subject:'kor',omr:'paper',noise:'off',voice:'off',prep:type==='early-prep'?'300':'0'});},type);if(type==='early-prep')await p.click('#nowstart');await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#br');
const data=await p.evaluate(type=>{const d=JSON.parse(localStorage.getItem('md.examRun')),prev=d.run.queue[0],item=d.run.queue[1],now=Date.now();const hadStamp=Number.isFinite(prev.endedAt);prev.t0=now-20*60000;prev.used=300;
if(type==='legacy')delete prev.endedAt;
else if(type==='early-prep'){prev.t0=now-10*60000;prev.used=0;prev.endedAt=now-15*60000;}
else prev.endedAt=now-15*60000;
d.run.done[0]={...prev};delete item.end;d.at=now-15*60000;localStorage.setItem('md.examRun',JSON.stringify(d));return {hadStamp,breakMin:item.min,expectedRemaining:item.min-15};},type);
await p.reload();await p.waitForSelector('#br');const actual=await p.textContent('#br');const [min,sec]=actual.split(':').map(Number); assert.ok(data.hadStamp,'실제 제출 시각 저장'); assert.ok(Math.abs(min*60+sec-data.expectedRemaining*60)<=2,JSON.stringify({type,...data,actual}));console.log(type,actual);await p.close();}
}finally{await b.close()}
