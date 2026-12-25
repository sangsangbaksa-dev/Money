// 손상된 시간·수정테이프 원본 보호와 새 시험 교체 확인. 실제 자료 없이 브라우저 내부 가상 답안만 사용.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';import {readFile} from 'node:fs/promises';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch();
try{
 for(const mode of ['time','missing','missingLap','hole','tape','expiredInconsistent','saved']){
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce',acceptDownloads:true}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  await p.addInitScript(()=>{if(!localStorage.getItem('md.mig')){localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');}});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'kor',prep:'0',omr:'digital',noise:'off',voice:'off'});});
  const marks=(q,v)=>p.locator(`#omr .b[data-q="${q}"][data-v="${v}"]`);
  await marks(1,2).click();await marks(2,3).click();if(mode==='tape'){await marks(3,2).click();await marks(4,2).click();await marks(5,2).click();}
  const original=await p.evaluate(mode=>{
   const d=JSON.parse(localStorage.getItem('md.examRun')),s=d.run.queue[0];
   if(mode==='time'){s.t0='bad';s.tapes='bad';}
   if(mode==='missing')delete s.t0;
   if(mode==='missingLap'){delete s.t0;s.marks={};s.tm={};s.tf={};s.edits=0;s.laps=[{t:3,q:null}];}
   if(mode==='hole')d.run.queue.unshift(null);
   if(mode==='tape'){s.t0=String(s.t0);s.tapes={1:{at:String(Date.now()+800),value:'4'},2:{at:'bad',value:5},3:{at:1,value:4},4:{at:Date.now()+800,erase:true,value:5},5:{at:Date.now()+800,erase:false,value:0}};}
   // A timestamp earlier than the exam start is corrupt, not a valid aged draft.
   if(mode==='expiredInconsistent')d.at=Date.now()-15*86400000;
   if(mode==='saved'){d.run.i=1;d.run.done=[s];s.saved=true;d.run.done[0].saved=true;}
   const raw=JSON.stringify(d);localStorage.setItem('md.examRun',raw);return raw;
  },mode);
  await p.reload();
  if(mode==='tape'){
    await p.waitForSelector('#omr .sheet');
    assert.match(await p.locator('#remain').textContent(),/^\d+:\d{2}$/);
    await p.waitForFunction(()=>document.querySelector('#omr .b[data-q="1"][data-v="4"]').getAttribute('aria-pressed')==='true');
    assert.equal(await marks(2,3).getAttribute('aria-pressed'),'true','깨진 테이프 상태가 기존 답을 바꿈');
    for(const q of [3,4,5])assert.equal(await marks(q,2).getAttribute('aria-pressed'),'true','잘못된 수정테이프가 기존 마킹을 바꿈: '+q);
    await marks(2,5).click();assert.equal(await marks(2,5).getAttribute('aria-pressed'),'true','손상 테이프로 마킹이 잠김');
    const run=await p.evaluate(async()=>(await import('/js/core/state.js')).S.run);assert.equal(typeof run.queue[0].t0,'number');
  }else{
    await p.evaluate(()=>location.hash='setup');await p.waitForSelector('#f');
    const damaged=['time','missing','missingLap','hole','expiredInconsistent'].includes(mode);assert.equal(await p.locator('#draft-export').count(),damaged?1:0);
    if(damaged){
      assert.equal(await p.evaluate(()=>localStorage.getItem('md.examRun')),original);
      assert.match(await p.locator('.resumerun').textContent(),/복원하지 못했습니다/);
      const dlP=p.waitForEvent('download');await p.click('#draft-export');const dl=await dlP;assert.equal(await readFile(await dl.path(),'utf8'),original);
      assert.equal(await p.locator('.dlg').count(),0,'원본 저장 버튼이 시험 시작을 제출함');
      await p.click('#f [type=submit]');await p.waitForSelector('.dlg');assert.match(await p.locator('.dlg').textContent(),/원본이 교체/);await p.click('.dlg [data-a="0"]');
      assert.equal(await p.evaluate(()=>localStorage.getItem('md.examRun')),original,'취소 시 원래 임시 답안 유실');
      await p.click('#f [type=submit]');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#remain',{state:'attached'});assert.notEqual(await p.evaluate(()=>localStorage.getItem('md.examRun')),original);
    }
  }
  assert.deepEqual(errors,[]);await p.close();
 }
 console.log('DRAFT DAMAGE OK · 원본 다운로드/교체 확인, 오래된 손상 시각 보호, 저장 완료, 손상 테이프 복구');
}finally{await browser.close();}
