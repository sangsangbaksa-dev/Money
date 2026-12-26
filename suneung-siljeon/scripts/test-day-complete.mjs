import { waitForResolved } from './wait-resolved.mjs';
// 2028 공개 시간표(안)에 맞춘 실제 앱의 7과목 OMR·출제/채점·복구 종합 시나리오.
// 실제 개인 정보, 음성 파일이나 정답 데이터는 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fillCandidate } from './candidate-fixture.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({args:['--mute-audio']});
const examDay = '2027-11-18';
const at = hm => new Date(examDay+'T'+hm+':00+09:00');
const schedule = [
  ['kor','국어','08:40','10:00'], ['math','수학','10:30','12:10'], ['eng','영어','13:10','14:20'],
  ['hist','한국사','14:50','15:20'], ['tam1','통합사회','15:35','16:15'],
  ['tam2','통합과학','16:30','17:10'], ['lang2','제2외국어/한문','17:35','18:05'],
];
try {
 for (const mode of ['digital','transfer','paper']) {
  const ctx = await browser.newContext({ serviceWorkers:'block', timezoneId:'Asia/Seoul', viewport:{width:1280,height:900}, reducedMotion:'reduce' });
  ctx.setDefaultTimeout(10000);
  await ctx.route('**/*', r => {
    const {origin,pathname} = new URL(r.request().url());
    if (origin!==base) return r.abort();
    if (pathname==='/') return r.fulfill({ contentType:'text/html', body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>' });
    if (pathname==='/config.js') return r.fulfill({contentType:'application/javascript',body:'export const CONFIG = {}'});
    const file=path.resolve(root,'.'+pathname);
    if(!file.startsWith(root)||!file.endsWith('.js')) return r.abort();
    return r.fulfill({path:file,contentType:'application/javascript'});
  });
  const p=await ctx.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.clock.install({time:at('08:09')});
  await p.addInitScript(omr=>{
    if(localStorage.getItem('md.mig'))return;
    const cfg={sys:'y28',scope:'day5',subject:'kor',mathLayout:'sample28',omr,real:'1',prep:'0',noise:'off',voice:'off',fix:'free'};
    if(omr==='paper')localStorage.setItem('suneung-siljeon-omr-choice-desktop','paper');
    for(const [k,v] of Object.entries({mig:1,seenWelcome:true,cfg}))localStorage.setItem('md.'+k,JSON.stringify(v));
  },mode);
  const read=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
  const run=async()=> (await read('examRun'))?.run;
  const view=async name=>p.locator('body[data-view="'+name+'"] #app > *').first().waitFor({state:'attached'});
  const toTime=async time=>{await p.clock.setSystemTime(time);await p.clock.runFor(1000);};
  const to=hm=>toTime(at(hm));
  const reload=async name=>{await p.reload({waitUntil:'domcontentloaded'});await view(name);};
  await p.goto(base+'/#setup'); await view('setup');
  // 이전 버전에서 시작한 옮겨 적기 시험은 여전히 완료할 수 있습니다. 새 설정에는 선택지가 없습니다.
  if(mode==='transfer') await p.evaluate(async()=>{const {startRun}=await import('/exam/session.js');startRun('suneung',{sys:'y28',scope:'day5',subject:'kor',mathLayout:'sample28',omr:'transfer',real:'1',prep:'0',noise:'off',voice:'off',fix:'free'});});
  else await p.locator('#f button[type="submit"]').click();
  await view('exam');
  const results=[];
  for(const [i,[key,title,start,end]] of schedule.entries()){
    await to(start);
    await waitForResolved(p, async ({k,mode})=>{const {S}=await import('/core/state.js');return S.run?.queue[S.run.i]?.key===k&&!!document.querySelector(mode==='paper'?'#remain':mode==='transfer'?'#strip .sb[data-q="1"]':'#omr .b[data-q="1"]')},{k:key,mode});
    const sess=await p.evaluate(async()=>{const {S}=await import('/core/state.js');const s=S.run.queue[S.run.i];return {title:s.title,recordId:s.recordId,q:s.spec.q,max:s.spec.max,short:s.spec.short||[],firstPts:s.spec.defaultPts(1),t0:s.t0};});
    assert.equal(sess.title,title);
    assert.equal(sess.t0,at(start).getTime(),key+' 본령 시각');
    if(key==='math') assert.deepEqual(sess.short,[22,23,24,25,26,27,28,29,30]);
    assert.ok(sess.recordId);
    if(mode!=='paper') await fillCandidate(p);
    else {assert.equal(await p.locator('#omr').count(),0);assert.equal(await p.locator('.examtop.watch-only .clock.analog').count(),1);}
    if(mode==='transfer'){
      await p.evaluate(({q,short})=>{
        for(let n=1;n<=q;n++){
          if(short.includes(n)){
            const input=document.querySelector(`#strip .si[data-q="${n}"]`);
            input.value=n%2?'123':'3';input.dispatchEvent(new Event('input',{bubbles:true}));
          }else document.querySelector(`#strip .sb[data-q="${n}"][data-v="${n===2?2:1}"]`).click();
        }
      },sess);
      if(i===1||i===4){
        await reload('exam');
        assert.equal(await p.locator('#nm').inputValue(),'가상수험생',key+' 옮기기 전 기재 복원');
        if(key==='math')assert.equal(await p.locator('#strip .si[data-q="22"]').inputValue(),'3');
      }
      await toTime(new Date(at(end).getTime()-10*60e3));
      await p.waitForSelector('#omr .b[data-q="1"]',{state:'attached'});
      assert.ok((await run()).queue.find(s=>s.key===key).tx,key+' 자동 옮기기 시작');
    }
    if(mode!=='paper') await p.evaluate(({q,short})=>{
      for(let n=1;n<=q;n++){
        if(short.includes(n)){
          const digits=n%2 ? [1,2,3] : [null,0,3]; // 백의 자리에는 0이 인쇄되어 있지 않습니다
          for(let k=0;k<3;k++)if(digits[k]!=null)document.querySelector(`#omr .b[data-q="${n}_${k}"][data-v="${digits[k]}"]`).click();
        }else document.querySelector(`#omr .b[data-q="${n}"][data-v="${n===1?2:1}"]`).click();
      }
    },sess);
    if(i===1||i===4){
      await reload('exam');
      if(mode!=='paper')assert.equal(await p.locator('#nm').inputValue(),'가상수험생',key+' 기재 복원');
      if(key==='math'&&mode!=='paper')assert.equal(await p.locator('#o22').textContent(),'3','단답형 복원');
    }
    const keyText=Array.from({length:sess.q},(_,j)=>sess.short.includes(j+1)?((j+1)%2?'123':'3'):'1').join(' ');
    const mineText=Array.from({length:sess.q},(_,j)=>sess.short.includes(j+1)?((j+1)%2?'123':'3'):(j===0?'2':'1')).join(' ');
    results.push({...sess,keyText,mineText,subject:title});
    await to(end);
    if(i<schedule.length-1){
      await p.waitForSelector('#br');
      assert.equal((await run()).done.length,i+1);
      if(i===2||i===5){await reload('exam');await p.waitForSelector('#br');}
    }else await view('score');
  }
  const before=await run();
  assert.deepEqual(before.done.map(s=>s.recordId),results.map(r=>r.recordId),'완료 교시의 ID/순서');
  assert.equal(new Set(before.done.map(s=>s.recordId)).size,7);
  assert.ok(before.done.every(s=>!s.identityIncomplete?.length),'완성한 인적사항이 미완성으로 처리됨');
  const currentTitle=()=>p.locator('#ttl').inputValue();
  const fillGrade=async r=>{
    assert.match(await currentTitle(),new RegExp(r.subject));
    const rows=await p.locator('#kt .kr').count();assert.equal(rows,r.q);
    await p.fill('#paste',r.keyText);
    assert.match(await p.locator('#sum').textContent(),new RegExp('정답 '+r.q+'/'+r.q+'문항 입력'));
    if(mode==='paper'){await p.fill('#mine',r.mineText);assert.equal(await p.locator('[data-m="1"]').inputValue(),'2');}
    else assert.equal(await p.locator('#kt .kr').first().locator('.mine').textContent(),'②');
  };
  await fillGrade(results[0]);
  // 첫 교시 성적만 성공, 나머지 임시 답안은 갱신을 실패하도록 의도적으로 재현.
  await p.evaluate(()=>{
    const write=Storage.prototype.setItem;
    window.gap={saved:false,blocked:0};
    Storage.prototype.setItem=function(k,v){
      if(this===localStorage&&k==='md.examRun'&&window.gap.saved){window.gap.blocked++;throw new DOMException('full','QuotaExceededError');}
      const ok=write.call(this,k,v);
      if(this===localStorage&&k==='md.records')window.gap.saved=true;
      return ok;
    };
  });
  await p.click('#grade-btn'); await p.waitForSelector('.scorebig');
  assert.ok(await p.evaluate(()=>window.gap.blocked>0));
  assert.equal((await run()).done[0].saved,undefined,'첫 교시 임시 상태가 실제로 갱신 실패했는지');
  assert.equal((await read('records')).length,1);
  await reload('score');
  assert.match(await currentTitle(),/수학/,'저장한 국어로 잘못 복귀');
  for(const [i,r] of results.entries()){
    if(i===0)continue;
    await fillGrade(r);
    if(i===1){
      if(mode==='paper'){assert.equal(await p.locator('[data-m="22"]').inputValue(),'3');assert.equal(await p.locator('[data-m="23"]').inputValue(),'123');}
      else {assert.equal(await p.locator('#kt .kr').nth(21).locator('.mine').textContent(),'3');
      assert.equal(await p.locator('#kt .kr').nth(22).locator('.mine').textContent(),'123');}
      await reload('score');
      assert.match(await p.locator('#sum').textContent(),/정답 30\/30문항 입력/);
      if(mode==='paper')assert.equal(await p.locator('[data-m="23"]').inputValue(),'123','종이 단답형 복원');
    }
    await p.click('#grade-btn');await p.waitForSelector('.scorebig');
    assert.ok((await p.title()).includes('채점 결과 · '+r.subject));assert.equal(await p.evaluate(()=>document.activeElement.tagName),'H1');
    assert.equal((await read('records')).length,i+1,r.subject+' 성적 저장');
    await p.click('#next');
    await view(i===results.length-1?'records':'score');
    if(i<results.length-1){assert.ok((await p.title()).includes('채점 · '+results[i+1].subject));assert.equal(await p.evaluate(()=>document.activeElement.tagName),'H1');}
  }
  assert.equal(await read('examRun'),null,'마지막 교시 채점 후 답안 정리');
  const records=await read('records');
  for(const [i,r] of results.entries()){
    const got=records[i];assert.equal(got.id,r.recordId);assert.equal(got.subject,r.subject);assert.equal(got.total,r.q);
    assert.equal(got.max,r.max);assert.equal(got.right,r.q-1);assert.equal(got.score,r.max-r.firstPts);assert.equal(got.wrong.length,1);assert.equal(got.wrong[0].q,1);
    assert.equal(got.date,examDay);
    if(mode==='transfer'){assert.equal(got.transfer,600);assert.deepEqual(got.mis,[{q:1,s:'1',o:'2',lost:r.firstPts},{q:2,s:'2',o:'1',lost:0}]);}
    assert.ok(!JSON.stringify(got).includes('가상수험생'),'성적에 이름 남음');
  }
  const reportOrder=await p.locator('.rctbl tbody th').allTextContents();
  assert.deepEqual(reportOrder,results.map(r=>r.subject),'2028 성적표에 통합사회/통합과학 교시 순서가 뒤바뀜');
  const sumCell=await p.locator('.rctbl tfoot tr').first().locator('td').first().textContent();
  const kst=[0,1,4,5].map(i=>results[i]);assert.equal(sumCell,kst.reduce((n,r)=>n+r.max-r.firstPts,0)+'/'+kst.reduce((n,r)=>n+r.max,0));
  await reload('records');assert.deepEqual(await read('records'),records,'다시 열 때 중복 채점');
  // 같은 날 한꺼번에 만든 시험 ID가 무작위 순서라면 간단 백업/동기화의 날짜+ID
  // 정렬에서 마지막 교시가 엉뚱한 과목으로 바뀔 수 있습니다.
  await p.evaluate(()=>localStorage.setItem('md.records','[]'));
  await reload('records');
  await p.locator('#imp').setInputFiles({name:'day-2028-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({records}))});
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length===7);
  assert.deepEqual((await read('records')).map(r=>r.id),results.map(r=>r.recordId),'하루 시험의 백업 복원 교시 순서가 뒤섞임');

  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log(mode.toUpperCase()+' DAY COMPLETE OK: 2028 7과목 본령/종료/답안/채점, 첫 기록 저장 직후 복원, 중복 없음');
 }
}finally{await browser.close();}
