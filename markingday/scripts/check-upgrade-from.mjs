// 실행 예: MARKINGDAY_LEGACY_PUBLIC=/path/to/old/public node scripts/check-upgrade-from.mjs
// 배포 직전 실제 구버전 → 현재 버전 Service Worker와 시험 자료 호환 검증.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fillCandidate } from './candidate-fixture.mjs';

const oldRoot=process.env.MARKINGDAY_LEGACY_PUBLIC;
assert.ok(oldRoot,'MARKINGDAY_LEGACY_PUBLIC에 구버전 public 경로를 지정하세요');
const {chromium}=createRequire(import.meta.url)('playwright');
const newRoot=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json','.pdf':'application/pdf','.mjs':'application/javascript'};
let version='old';
const srv=createServer(async(req,res)=>{
  try{
    const name=decodeURIComponent(new URL(req.url,'http://local').pathname);
    const root=path.resolve(version==='old'?oldRoot:newRoot),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));
    if(!f.startsWith(root+path.sep))throw Error('outside');
    let b=await readFile(f);
    if(name==='/js/config.js') b='export const CONFIG={};';
    if(name==='/'||name==='/index.html') b=b.toString().replace('<head>','<head><meta name="fixture-release" content="'+version+'">');
    res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(b);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port+'/';
const browser=await chromium.launch({args:['--mute-audio']});
try {
 for(const phase of ['exam','score','records']){
  version='old';
  const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:1280,height:900},reducedMotion:'reduce'});
  await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await ctx.addInitScript(()=>{if(location.protocol!=='http:')return;if(!localStorage.getItem('md.mig')){localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
  const errors=[];
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const p=await ctx.newPage();p.setDefaultTimeout(20000);
  await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');
  await p.selectOption('[name=omr]','digital');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');
  await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr .b[data-q="1"]',{state:'attached'});
  await p.fill('#nm','가상수험생');await p.fill('#hw','가상 확인 문구');
  for(let k=0;k<8;k++)await p.locator(`#omr .b[data-q="id${k}"][data-v="${k+1}"]`).click();
  await p.locator('#omr .b[data-q="1"][data-v="4"]').click();
  for(const [k,d] of ['1','2','3'].entries())await p.locator(`#omr .b[data-q="16_${k}"][data-v="${d}"]`).click();
  await p.locator('#omr .b[data-q="23"][data-v="5"]').click();
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.examRun'))?.run?.queue?.[0]?.marks?.[23]?.[0]===5);
  const snap=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run);
  const oldSess=(await snap()).queue[0];
  assert.deepEqual(oldSess.spec.short,[16,17,18,19,20,21,22,29,30]);
  assert.equal(oldSess.recordId,undefined);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.name'))),'가상수험생','구버전 성명 저장 조건');
  if(phase==='records'){
    await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#grade-btn');
    await p.locator('[data-k="1"][data-v="4"]').click();await p.locator('[data-k="16"]').fill('123');await p.locator('[data-k="23"][data-v="5"]').click();
    await p.locator('#grade-btn').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('.scorebig');
    const oldRecords=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));
    assert.equal(oldRecords.length,1);assert.equal(oldRecords[0].right,3);
    const noteId=oldRecords[0].id+':2';
    await p.evaluate(id=>localStorage.setItem('md.notes',JSON.stringify({[id]:{memo:'가상 구버전 오답 기록',status:'open'}})),noteId);
    await p.locator('#next').click();await p.waitForSelector('#app .rec');
    version='new';
    await p.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update()});
    await p.waitForFunction(()=>document.querySelector('meta[name="fixture-release"]')?.content==='new',null,{timeout:30000});
    await p.waitForSelector('#app .rec');
    const result=await p.evaluate(async id=>{const {wrongItems}=await import('/js/domain/model.js');return {records:JSON.parse(localStorage.getItem('md.records')),memo:wrongItems().find(w=>w.id===id)?.memo,heading:document.querySelector('.rchead').textContent};},noteId);
    assert.deepEqual(result.records,oldRecords,'기존 성적 기록 변경');
    assert.equal(result.memo,'가상 구버전 오답 기록');
    assert.ok(!result.heading.includes('가상수험생'),'이전 응시자 이름이 새 성적표에 자동 표시됨');
    // 실제 새 워커의 저장본만 남긴 상태에서도 새로운 2028 연습과 채점을 완료합니다.
    await ctx.unrouteAll({behavior:'wait'}); await ctx.setOffline(true);
    await p.goto(base+'#setup');await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#f');
    await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');
    assert.equal(await p.inputValue('[name=mathLayout]'),'sample28');
    await p.selectOption('[name=omr]','digital');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');
    await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr .b[data-q="1"]',{state:'attached'});
    await fillCandidate(p);await p.locator('#omr .b[data-q="1"][data-v="5"]').click();
    await p.locator('#omr .b[data-q="22_2"][data-v="3"]').click();
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#omr .b[data-q="1"]',{state:'attached'});
    assert.equal(await p.locator('#omr .b.on[data-q="1"]').getAttribute('data-v'),'5');
    assert.equal(await p.locator('#o22').textContent(),'3');
    await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#grade-btn');
    await p.locator('[data-k="1"][data-v="5"]').click();await p.locator('[data-k="22"]').fill('3');
    await p.locator('#grade-btn').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('.scorebig');
    await p.locator('#next').click();await p.waitForSelector('#app .rec');
    await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#app .rec');
    const offlineRecords=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));
    assert.equal(offlineRecords.length,2);assert.deepEqual(offlineRecords[0],oldRecords[0]);
    assert.equal(offlineRecords[1].mathLayout,'sample28');assert.equal(offlineRecords[1].right,2);assert.equal(offlineRecords[1].score,5);
    console.log('LEGACY UPGRADE OFFLINE OK: 기존 기록 + 캐시된 새 2028 시험·채점·복원');
    await ctx.close();assert.deepEqual(errors,[]);
    console.log('LEGACY UPGRADE OK: records 기존 성적·오답노트 그대로 보존, 자동 전환');
    continue;
  }
  version='new';
  await p.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update()});
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting,null,{timeout:30000});
  const marker=()=>p.evaluate(()=>document.querySelector('meta[name=fixture-release]').content);
  assert.equal(await marker(),'old','시험 도중 구버전 교체');
  if(phase==='score'){
   await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#grade-btn');
   await p.fill('#ttl','가상 구버전 채점');await p.fill('#paste','4');
   await p.locator('[data-k="16"]').fill('123');
   await p.locator('[data-k="23"][data-v="5"]').click();
   await p.evaluate(async()=>{(await navigator.serviceWorker.getRegistration()).waiting?.postMessage({type:'md-check-update'})});
   await p.waitForTimeout(1800);assert.equal(await marker(),'old','채점 도중 구버전 교체');
  }
  await p.close();
  await new Promise(r=>setTimeout(r,1000));
  const fresh=await ctx.newPage();fresh.setDefaultTimeout(20000);
  await fresh.goto(base+'#'+phase);await fresh.waitForFunction(()=>document.querySelector('meta[name=fixture-release]')?.content==='new',null,{timeout:30000});
  const cache=await fresh.evaluate(()=>caches.keys());assert.ok(!cache.includes('markingday-v175-core'));
  const session=await fresh.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]);
  assert.deepEqual(session.marks,oldSess.marks,'구버전 답안 유실');
  assert.equal(session.t0,oldSess.t0,'구버전 시험 시간 변경');
  if(phase==='exam'){
    await fresh.waitForSelector('#omr .b[data-q="1"]',{state:'attached'});
    assert.equal(await fresh.locator('#o16').textContent(),'123');
    assert.equal(await fresh.locator('#nm').inputValue(),'가상수험생');
    assert.equal(await fresh.locator('#hw').inputValue(),'가상 확인 문구');
    assert.equal(await fresh.locator('#omr .b.on[data-q="23"]').getAttribute('data-v'),'5');
    assert.equal(await fresh.locator('#omr [data-q="23_0"]').count(),0,'구배열을 2028 예시 배열로 변경');
    await fillCandidate(fresh);
    await fresh.locator('#submit').click();await fresh.locator('.dlg [data-a="1"]').click();await fresh.waitForSelector('#grade-btn');
    await fresh.locator('[data-k="1"][data-v="4"]').click();await fresh.locator('[data-k="16"]').fill('123');await fresh.locator('[data-k="23"][data-v="5"]').click();
  }else{
    await fresh.waitForSelector('#grade-btn');
    assert.equal(await fresh.locator('#ttl').inputValue(),'가상 구버전 채점');
    assert.equal(await fresh.locator('[data-k="16"]').inputValue(),'123');
    assert.equal(await fresh.locator('[data-k="23"][data-v="5"]').getAttribute('aria-pressed'),'true');
  }
  await fresh.locator('#grade-btn').click();await fresh.locator('.dlg [data-a="1"]').click();await fresh.waitForSelector('.scorebig');
  const records=await fresh.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));
  assert.equal(records.length,1);assert.equal(records[0].right,3);assert.equal(records[0].sys,'y28');assert.equal(records[0].mathLayout,undefined);
  assert.ok(records[0].id);assert.ok(!JSON.stringify(records[0]).includes('가상수험생'));
  await fresh.locator('#next').click();await fresh.waitForSelector('#app .rec');
  await fresh.goto(base+'#setup');await fresh.waitForSelector('[name=mathLayout]',{state:'attached'});
  assert.equal(await fresh.inputValue('[name=mathLayout]'),'sample28','새 시험 기본은 2028 공개예시');
  await ctx.close();assert.deepEqual(errors,[]);
  console.log('LEGACY UPGRADE OK:',phase,'구버전 보존 → 현버전 시험/채점 복원 및 채점');
 }
}finally{await browser.close();srv.close();}
