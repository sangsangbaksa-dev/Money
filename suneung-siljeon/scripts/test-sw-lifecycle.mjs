// 실제 Service Worker가 두 버전을 교체하는 동안 시험/채점 자료가 보존되는지 검증합니다.
import assert from 'node:assert/strict';
import { waitForWaitingWorker } from './wait-sw.mjs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillCandidate } from './candidate-fixture.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'), root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json','.pdf':'application/pdf','.mjs':'application/javascript'};
let version='old';
const srv=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');
 let b=await readFile(f);
 if(name==='/js/config.js')b='export const CONFIG={};';
 if(name==='/sw.js')b=b.toString().replace(/suneung-siljeon-v\d+/,"suneung-siljeon-fixture-"+version);
 if(name==='/'||name==='/index.html'||name==='/2028.html')b=b.toString().replace('<head>','<head><meta name="fixture-release" content="'+version+'">');
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(b);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port+'/';
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},reducedMotion:'reduce'});
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await ctx.addInitScript(()=>{if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=omr]','digital');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr');
 const old=()=>p.evaluate(async()=>({marker:(await (await fetch('/index.html')).text()).match(/name="fixture-release" content="([^"]+)/)?.[1],keys:await caches.keys(),wait:!!(await navigator.serviceWorker.getRegistration())?.waiting}));
 await p.locator('#omr .b[data-q="1"][data-v="3"]').click();
 await fillCandidate(p);
 const trial=await ctx.newPage();trial.on('pageerror',e=>errors.push(e.message));await trial.goto(base+'intro.html');await trial.waitForFunction(()=>!!navigator.serviceWorker.controller);await trial.click('.guide-links a[href="#price"]');await trial.click('#ambience summary');await trial.click('#ambient');
 version='new';
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});
 await waitForWaitingWorker(p);
 let c=await old();assert.equal(c.marker,'old');assert.ok(c.keys.includes('suneung-siljeon-fixture-old-core')&&c.keys.includes('suneung-siljeon-fixture-new-core'));console.log('old held while exam');
 await p.reload();await p.waitForSelector('#omr');assert.equal(await p.locator('#omr .b.on[data-q="1"]').getAttribute('data-v'),'3');assert.equal(await p.locator('#nm').inputValue(),'가상수험생');assert.equal((await old()).marker,'old');
 await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
 await p.fill('#paste','1'.repeat(45));
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();r.waiting?.postMessage({type:'md-check-update'})});
 await p.waitForTimeout(1800);assert.equal((await old()).marker,'old');console.log('old held while scoring');
 await p.locator('#grade-btn').click();await p.waitForSelector('#next');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).length),1);
 await p.goto(base+'#home');await p.waitForTimeout(1800);assert.equal((await old()).marker,'old','다른 탭의 공개 연습이 열린 채 새 버전이 활성화됨');
 // 다른 탭의 연습이 끝나도 이 탭에서 푸는 문제가 남아 있으면 기다립니다.
 await p.evaluate(()=>localStorage.setItem('md.cards',JSON.stringify({decks:[{id:'d',name:'복습'}],cards:Array.from({length:12},(_,i)=>({id:'c'+i,front:'문제 '+i,back:'답 '+i,deck:''}))})));
 await p.goto(base+'#cards');await p.click('[data-ft="quiz"]');await p.press('#fqgo','Enter');
 const question=await p.locator('.fqask .fcq').textContent();
 await trial.click('#ambient');await trial.waitForFunction(()=>document.querySelector('#ambient').getAttribute('aria-pressed')==='false');
 const held=async message=>{
  await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();r.waiting.postMessage({type:'md-check-update'})});
  await p.waitForTimeout(1800);assert.equal((await old()).marker,'old',message);
 };
 await held('퀴즈를 푸는 동안 새 버전이 활성화됨');
 assert.equal(await p.locator('.fqask .fcq').textContent(),question);await p.click('#fqstop');
 // 관리 탭을 닫아도 입력한 내용이 남아 있으면, 다시 열어 저장할 때까지 기다립니다.
 const draft='아직 적는 중 | ';
 await p.click('.seg [data-ft="manage"]');await p.fill('#fcbulk textarea',draft);await p.click('.seg [data-ft="study"]');
 await held('숨겨진 일괄 추가 초안이 사라짐');
 await p.goto(base+'#study');await p.waitForSelector('.fcentry [data-go="cards"]');
 await held('공부 화면에서 카드 초안이 남아 있는 동안 새 버전이 활성화됨');
 await p.goto(base+'#cards');
 await p.click('.seg [data-ft="manage"]');assert.equal(await p.inputValue('#fcbulk textarea'),draft);
 await p.fill('#fcbulk textarea','');await p.click('[data-ed="c11"]');
 await p.selectOption('.fcedit select','d');await p.locator('.fcedit select').blur();
 await held('덱만 수정하는 동안 새 버전이 활성화됨');
 assert.equal(await p.inputValue('.fcedit select'),'d');await p.click('.fcedit [data-cx]');await p.goto(base+'#home');
 await p.waitForFunction(()=>document.querySelector('meta[name="fixture-release"]')?.content==='new',null,{timeout:20000});
 c=await old();assert.equal(c.marker,'new');assert.ok(!c.keys.includes('suneung-siljeon-fixture-old-core'));assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).length),1);console.log('new active after grading');
 await trial.close();await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);await p.goto(base+'2028.html?range=fourth&start=19%3A00');await p.waitForSelector('#agenda-list');assert.equal(await p.locator('#plan-end').textContent(),'21:20');assert.equal(await p.locator('meta[name="fixture-release"]').getAttribute('content'),'new');
 await p.goto(base+'#cards');await p.reload();await p.click('[data-ft="manage"]');await p.fill('#fcfind','문제 11');assert.equal(await p.locator('.fclist li').count(),1);
 await p.goto(base+'#records');await p.waitForSelector('body[data-view=records] .rec');
 await p.evaluate(async()=>{
   const {resultView}=await import('/js/exam/score.js');
   const {recs}=await import('/js/domain/model.js');
   resultView(recs()[0]);
 });
 await p.click('#sharecard');
 await p.waitForSelector('.result-pop canvas');
 await p.waitForSelector('#save-result:enabled');
 assert.equal(await p.locator('.result-pop canvas').getAttribute('width'),'1080');
 await p.keyboard.press('Escape');
 assert.deepEqual(errors,[]);console.log('SW LIFECYCLE OK');
}finally{await browser.close();srv.close();}
