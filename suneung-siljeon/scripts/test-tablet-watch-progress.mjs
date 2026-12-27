import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:768,height:1024},screen:{width:768,height:1024},hasTouch:true,isMobile:true,serviceWorkers:'block',timezoneId:'Asia/Seoul'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const route=r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();};await p.route('**/*',route);
 await p.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');if(!localStorage.getItem('md.cfg'))localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'kor',omr:'digital',voice:'off',noise:'off',prep:'0',coach:'10',skipHint:'on'}));if(!localStorage.getItem('md.cp'))localStorage.setItem('md.cp',JSON.stringify({kor:'20:1,1:5'}));});
 await p.clock.install({time:new Date('2026-12-27T12:00:00+09:00')});
 const read=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]),tap=s=>p.locator(s).tap();
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await tap('#f [type=submit]');await p.waitForSelector('#omr');
 await tap('#omr .b[data-q="1"][data-v="3"]');const before=await read();assert.deepEqual(before.marks['1'],[3]);assert.equal(await p.locator('#pace').getAttribute('hidden'),null);
 // Visible OMR still derives an observed question; no manual prompt.
 await tap('#lap');assert.equal(await p.locator('#lapq').count(),0);assert.equal((await read()).laps.at(-1).q,1);
 await tap('#omr-display');assert.equal(await p.locator('#omr').isVisible(),false);assert.equal(await p.locator('#pace').getAttribute('hidden'),'');
 // Even though q1 was marked, the paper student's lap begins unknown.
 await p.clock.fastForward(61_000);assert.doesNotMatch(await p.locator('#banner').textContent(),/목표보다 늦습니다/);await tap('#lap');await p.waitForSelector('#lapq');let lap=(await read()).laps.at(-1);assert.equal(lap.q,null);assert.ok(lap.t>=60);
 for(const bad of ['+12','12.0','1e1','1000','0','46']){
   await p.fill('#lapq',bad);await tap('.lapbox [type=submit]');assert.equal(await p.locator('#lapq').isVisible(),true);assert.equal((await read()).laps.at(-1).q,null);assert.match(await p.locator('#lapq-help').textContent(),/입력해 주세요/);
 }
 await p.clock.fastForward(9_000);await p.fill('#lapq','２０');await tap('.lapbox [type=submit]');assert.deepEqual((await read()).laps.at(-1),{t:lap.t,q:20});
 let state=await read();assert.deepEqual(state.marks,before.marks);assert.equal(state.t0,before.t0);assert.equal(state.recordId,before.recordId);assert.equal(state.cps[0].done,1);assert.equal(Object.hasOwn(state.cps[0],'ok'),false);
 // Hidden marks cannot trigger false pace/skip coaching even after 4 minutes.
 await p.clock.fastForward(180_000);assert.equal(await p.locator('#pace').getAttribute('hidden'),'');assert.deepEqual((await read()).hinted??{},{});
 await p.reload();await p.waitForSelector('.watch-only');await tap('#lap');await p.waitForSelector('#lapq');assert.equal((await read()).laps.at(-1).q,null);await tap('.lapbox [data-x]');assert.equal((await read()).laps.at(-1).q,null);
 // Return to visible OMR: marks and time are unchanged, next checkpoint is observed.
 await tap('#omr-display');await p.clock.fastForward(60_000);state=await read();assert.deepEqual(state.marks,before.marks);assert.equal(state.t0,before.t0);assert.equal(state.cps[1].done,1);assert.equal(state.cps[1].ok,true);assert.deepEqual(state.hinted??{},{});assert.equal(await p.locator('#pace').getAttribute('hidden'),null);await tap('#lap');assert.equal(await p.locator('#lapq').count(),0);assert.equal((await read()).laps.at(-1).q,1);
 assert.deepEqual(errors,[]);await p.close();
 // Phone's default OMR-free mode keeps its explicit number/unknown lap flow.
 const phone=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',timezoneId:'Asia/Seoul'});
 await phone.route('**/*',route);await phone.addInitScript(()=>{localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'kor',voice:'off',noise:'off',prep:'0'}));});
 await phone.goto('http://localhost/#setup');await phone.waitForSelector('#f');assert.equal(await phone.inputValue('[name=omr]'),'paper');await phone.locator('#f [type=submit]').tap();await phone.waitForSelector('.watch-only');await phone.locator('#lap').tap();await phone.waitForSelector('#lapq');await phone.fill('#lapq','15');await phone.locator('.lapbox [type=submit]').tap();assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].laps.at(-1).q),15);
 console.log('TABLET WATCH PROGRESS OK: manual/unknown lap, exact timestamp, unchanged OMR/timer, hidden checkpoints and hints suspended, visible restored');
}finally{await browser.close();}
