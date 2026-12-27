// Actual local student UI: included score evidence drives goals and comparison prompts.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const base={type:'suneung',sys:'y28',subject:'국어',title:'합성 시험',total:45,max:100,score:80,wrong:[],used:4000,date:'2026-12-27'},included={...base,id:'included'},skipped={...base,id:'skipped',score:10},unknown={...base,id:'unknown',score:undefined},target={targets:{국어:90}};
 await p.clock.setFixedTime(new Date('2026-12-27T12:00:00+09:00'));
 await p.addInitScript(({included,skipped,target})=>{if(!sessionStorage.getItem('home-seeded')){sessionStorage.setItem('home-seeded','1');localStorage.setItem('md.records',JSON.stringify([included,skipped]));localStorage.setItem('md.statSkip',JSON.stringify({skipped:true}));localStorage.setItem('md.goals',JSON.stringify(target));localStorage.setItem('md.seenWelcome','true');}},{included,skipped,target});
 const redraw=async(records,skip={},goals={},notes={})=>p.evaluate(async({records,skip,goals,notes})=>{for(const [k,v] of Object.entries({records,statSkip:skip,goals,notes}))localStorage.setItem('md.'+k,JSON.stringify(v));const {home}=await import('/views/home.js');home();},{records,skip,goals,notes});
 const title=()=>p.locator('#learn-next').innerText(),meter=()=>p.locator('.goalrow').filter({hasText:'국어'}).innerText(),recent=()=>p.locator('.dash-stats button').filter({hasText:'최근 점수'}).innerText();
 await p.goto('http://localhost/#home');await p.waitForSelector('#learn-next');assert.equal(await title(),'목표까지 10점');assert.match(await meter(),/80\/90/);assert.match(await recent(),/10\/100.*통계 제외/s);
 await p.evaluate(()=>location.hash='goals');await p.waitForSelector('#gf');assert.equal(await p.locator('.gnow').innerText(),'최근 80 · 최고 80');
 await p.evaluate(()=>location.hash='home');await p.waitForSelector('#learn-next');
 // Unknown last row remains visible as history, but is not a comparable score.
 await redraw([included,unknown]);assert.equal(await title(),'비교할 시험 더 보기');assert.match(await p.locator('.learn-detail').innerText(),/확인된 점수 1회/);assert.match(await recent(),/점수\/만점 확인 필요/);
 // Same familiar subject, but independent system/type/layout/denominator
 // configurations must not inflate the comparison cohort.
 for(const other of [{...base,id:'different',sys:'y27'},{...base,id:'different',type:'naesin'},{...base,id:'different',mathLayout:'sample28'},{...base,id:'different',total:30},{...base,id:'different',max:80}]){
   await redraw([other,included]);assert.equal(await title(),'비교할 시험 더 보기');assert.match(await p.locator('.learn-detail').innerText(),/확인된 점수 1회/);
 }
 await redraw([included,{...base,id:'second'}]);assert.equal(await title(),'세 번째 시험');
 await redraw([included,{...base,id:'second'},unknown]);assert.equal(await title(),'비교할 시험 더 보기');assert.match(await p.locator('.learn-detail').innerText(),/확인된 점수 2회/);
 // A skipped score and an unknown score leave the goal unmeasured, not zero.
 // The unknown row's valid wrong-note review remains independently available.
 const noteRow={...unknown,wrong:[{q:7,a:'1',k:'2'}]};
 await redraw([skipped,noteRow],{skipped:true},target,{'unknown:7':{status:'open',due:'2026-12-27'}});
 assert.match(await meter(),/-\/90/);assert.match(await p.locator('#app').innerText(),/목표와 비교할 확인된 성적이 없습니다/);assert.equal(await title(),'오늘 복습 1문항');
 await p.evaluate(()=>location.hash='goals');await p.waitForSelector('#gf');assert.equal(await p.locator('.gnow').count(),0);assert.match(await p.locator('.gmissing').innerText(),/비교할 확인된 성적 없음/);
 assert.deepEqual(errors,[]);console.log('HOME SCORE COHORT OK · goal progress with verified included score, history and wrong notes preserved, exact comparison count, empty score evidence');
}finally{await browser.close();}
