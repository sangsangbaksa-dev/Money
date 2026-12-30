// Public landing and student routes: no mini-drills or social challenges, actual exam and saved records preserved.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
 for(const width of [390,1440]){
  const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.goto('http://localhost/');await p.waitForURL('**/intro.html');await p.waitForSelector('.subject-list a');
  assert.equal(await p.locator('#ss-trial,[data-trial],#crows,#together').count(),0);
  assert.doesNotMatch(await p.locator('body').innerText(),/30초 마킹|10문항 마킹|친구 초대|마킹 연습/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'landing overflow');
  if(process.env.SS_SCREENSHOTS)await p.screenshot({path:`/tmp/ss303-landing-${width}.png`,fullPage:true});
  await p.locator('.hero a[href="./#setup"]').click();await p.waitForSelector('#f');
  assert.deepEqual(await p.locator('[name=omr] option').evaluateAll(es=>es.map(e=>e.value)),['digital','paper']);
  await p.goto('http://localhost/#home');await p.waitForSelector('#quick-go');
  assert.equal(await p.locator('[data-go=drill],[data-go=room],[data-go=challenge]').count(),0);
  assert.equal(await p.locator('#learn-next').count(),0,'기록이 없으면 바로 시작만 보입니다');
  assert.deepEqual(await p.locator('[data-pick]').evaluateAll(es=>es.map(e=>e.dataset.pick)),['day','kor','math','eng','hist','tam1','tam2','lang2']);
  if(process.env.SS_SCREENSHOTS)await p.screenshot({path:`/tmp/ss303-home-${width}.png`,fullPage:true});
  await p.locator('.start-go [data-go=setup]').click();await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.locator('#f [type=submit]').click();
  await p.waitForSelector('#omr');await fillCandidate(p);
  await p.locator('#omr .b[data-q="1"][data-v="3"]').click();await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
  assert.match(await p.locator('#point-note').textContent(),/연습용.*실제 배점/);
  await p.fill('#paste','3'+'1'.repeat(44));await p.click('#grade-btn');await p.waitForSelector('#next');
  assert.equal(await p.locator('#mark-replay,.mark-replay').count(),0);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).length),1);
  assert.deepEqual(errors,[]);await p.close();
 }
 console.log('FOCUSED EXAM OK: mobile and desktop actual submission and grade, no abandoned routes');
}finally{await browser.close();}
