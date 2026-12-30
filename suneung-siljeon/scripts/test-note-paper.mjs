// node suneung-siljeon/scripts/test-note-paper.mjs
// 격리한 기기의 합성 문제지 두 개로 실전 채점부터 오답 복습까지 확인합니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {fillCandidate} from './candidate-fixture.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url)), base='http://localhost';
const browser=await chromium.launch({args:['--mute-audio']});
const errors=[], requests=[], button='[data-note-paper]', canvas='.note-paper canvas';
const output=process.env.SUNEUNG_QA_OUTPUT;
async function pdf(label) {
  const p=await browser.newPage();
  await p.setContent('<meta charset="utf-8"><style>body{font:24px sans-serif;padding:4%}article{break-before:page}h2{border-bottom:2px solid;padding-bottom:24px}</style>'+
    '<h2>국어 영역 · '+label+'</h2><p>1. 다음 글의 중심 내용으로 가장 적절한 것은?</p><article>2. 문맥에 알맞은 표현을 고르시오.</article>');
  const buffer=await p.pdf({format:'A4'});
  await p.close();
  return {name:'PRIVATE-worksheet.pdf',mimeType:'application/pdf',buffer};
}
async function takeExam(doc,width,mode) {
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',colorScheme:width<500?'dark':'light',viewport:{width,height:860}});
  ctx.setDefaultTimeout(9000);
  await ctx.route('**/*',r=>{
    const req=r.request(), {origin,pathname}=new URL(req.url());
    // 공용 화면이 요청하는 정적 글꼴도 네트워크로 내보내지 않습니다.
    if (req.method()==='GET' && req.resourceType()==='stylesheet' &&
        req.url()==='https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css') return r.abort();
    if (origin!==base || req.method()!=='GET' || pathname.startsWith('/api/')) {
      requests.push(req.method()+' '+pathname);
      return r.abort();
    }
    if (pathname==='/js/config.js') return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if (!file.startsWith(root) || !existsSync(file)) return r.abort();
    return r.fulfill({path:file,...(/\.m?js$/.test(file)?{contentType:'text/javascript'}:{})});
  });
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(memory=>{
    if (memory) Object.defineProperty(window,'indexedDB',{value:null});
    if (localStorage.getItem('md.mig')) return;
    const cfg={sys:'y28',scope:'one',subject:'kor',omr:'digital',noise:'off',prep:0,clock:'analog',coach:'off',events:'off',voice:'off'};
    for (const [k,v] of Object.entries({cfg,mig:1,seenWelcome:true})) localStorage.setItem('md.'+k,JSON.stringify(v));
  },mode==='memory');
  await p.goto(base+'/?practice=kor&omr=pdf#setup');
  await p.locator('#timed-paper input[type=file]').setInputFiles(doc);
  await p.locator('[data-pdf-file]').waitFor();
  await p.locator('[data-pdf-keep]').setChecked(mode!=='tab');
  await p.click('#f button[type=submit]');
  await p.locator('#pv .pvpages').waitFor({state:'attached'});
  const pane=p.locator('.pvtoggle [data-pane=ans]');
  if (await pane.isVisible()) await pane.click();
  await p.waitForSelector('#omr .b');
  await p.evaluate(()=>{
    for (const el of document.querySelectorAll('#omr .b[data-v="1"]')) el.click();
  });
  await fillCandidate(p);
  await p.click('#submit');
  if (await p.locator('.dlg [data-a="1"]').count()) await p.click('.dlg [data-a="1"]');
  await p.fill('#paste','23'+'1'.repeat(43));
  if (mode==='saved' || mode==='collision') {
    // 기기 기록을 저장할 수 없으면 원본과 연결하지 않습니다. 기존 답안으로 다시 채점할 수 있어야 합니다.
    await p.evaluate(async collision=>{
      const {store}=await import('/js/core/store.js');
      if (collision) {
        const {S}=await import('/js/core/state.js'), sess=S.run.done[0];
        store.set('records',[{type:'suneung',id:sess.recordId,date:sess.examDay,examAt:sess.t0-1,
          subject:'국어',score:97,max:100,right:44,total:45,wrong:[{q:1,a:'1',k:'3',s:false}]}]);
      }
      const write=store.set;
      store.set=(key,...args)=>key==='records'?false:write(key,...args);
      window.allowSave=()=>{store.set=write;};
    },mode==='collision');
    await p.click('#grade-btn');
    if (mode==='collision') await p.click('.dlg [data-a="1"]');
    assert.deepEqual(await p.evaluate(async()=>{
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const rec=await loadPaper(TIMED_PAPER_SLOT);
      window.allowSave();
      return [!!rec,!!rec?.review,JSON.parse(localStorage.getItem('md.records')||'[]').length];
    }),[true,false,mode==='collision'?1:0]);
    await p.reload();
    await p.locator('#grade-btn').waitFor();
  }
  await p.click('#grade-btn');
  await p.click('#tonotes');
  await p.locator('.nlist .note').first().waitFor();
  assert.equal(await p.locator('.nlist .note').count(),2);
  assert.equal(await p.locator(canvas).count(),0);
  return p;
}

// 현재 카드 목록의 비동기 검사가 끝나는 시점을 기다립니다.
async function checkLinks(p) {
  return p.evaluate(async()=>{
    const {wrongItems}=await import('/js/domain/model.js');
    const {closeNotePapers,bindNotePapers}=await import('/js/views/note-paper.js');
    closeNotePapers();
    await bindNotePapers(document.querySelector('.nlist'),new Map(wrongItems().map(w=>[w.id,w])));
    return document.querySelectorAll('[data-note-paper]').length;
  });
}
async function openViewer(p,idx=0,page=1) {
  await p.locator(button).nth(idx).click();
  await p.locator(canvas+'[aria-label="문제지 원본 '+page+'쪽"]').waitFor();
  assert.equal(await p.locator(canvas).count(),1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
try {
  const original=await pdf('연습 A'), different=await pdf('연습 B');
  for (const width of [1280,360]) {
    const p=await takeExam(original,width,'saved');
    await p.locator(button).first().waitFor();
    assert.equal(await p.locator(button).count(),2);
    const proof=await p.evaluate(async()=>{
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const {store}=await import('/js/core/store.js');
      const slot=await loadPaper(TIMED_PAPER_SLOT), rec=store.get('records',[])[0];
      const data=JSON.stringify(store.snapshot());
      return [slot.review.recordId===rec.id,slot.review.examAt===rec.examAt,slot.pages,rec.wrong.length,
        /PRIVATE-|timedPdf|pdfInTab|wb-[a-f0-9]{48}|%PDF-|data:application\/pdf/.test(data),
        !!document.querySelector('.note-paper .wp-frame'),document.querySelector('.nlist .res').innerText];
    });
    assert.deepEqual(proof,[true,true,2,2,false,false,'']);
    await p.reload();
    await p.locator(button).first().waitFor();
    await openViewer(p);
    const first=p.locator('.note').first();
    assert.ok(await first.locator('input[type=file]').count());
    if (output) await first.screenshot({path:path.join(output,'notes-'+width+'.png')});
    await p.click('.note-paper [data-page-next]');
    await p.locator(canvas+'[aria-label$="2쪽"]').waitFor();
    await p.click('.note-paper [data-page-zoom]');
    assert.equal(await p.locator(canvas).evaluate(cv=>cv.style.width),'200%');
    await p.click('.note-paper [data-page-home]');
    await p.locator(canvas+'[aria-label$="1쪽"]').waitFor();
    await openViewer(p,1);
    assert.equal(await p.locator(button).first().getAttribute('aria-expanded'),'false');
    await p.locator(button).nth(1).click();
    assert.equal(await p.locator(canvas).count(),0);
    // 선택한 원본의 문항과 쪽 번호가 있는 경우만 바로 이동합니다.
    await p.evaluate(async()=>{
      const {newQuestion}=await import('/js/lib/workbook.js');
      const {store}=await import('/js/core/store.js');
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      window.original=await loadPaper(TIMED_PAPER_SLOT);
      const q=newQuestion({prompt:'연습',answer:'1'},{id:'practice',subject:'국어',day:'2026-11-01'});
      store.set('workbook',[{...q,paper:{id:window.original.mockId,pages:2,page:2,n:1,title:'국어'}}]);
    });
    await openViewer(p,0,2);
    await first.locator('details.more summary').click();
    await first.locator('[name=memo]').fill('지문과 선택지를 대조하기');
    await p.locator(button).first().click();
    assert.equal(await first.locator('[name=memo]').inputValue(),'지문과 선택지를 대조하기');
    await first.locator('[data-try="5"]').click();
    await first.locator('.res.no').waitFor();
    assert.ok((await first.locator('.res.no').innerText()).includes('오답'));
    if (width===360) {
      await openViewer(p,1);
      await p.evaluate(()=>dispatchEvent(new Event('md-wipe')));
      assert.equal(await p.locator('.note-paper').count(),0);
      await p.context().close();
      continue;
    }
    // 같은 과목과 날짜에 응시한 과거 기록, 중복 ID 및 다른 회차에는 버튼이 생기지 않아야 합니다.
    await p.evaluate(async()=>{
      const {store}=await import('/js/core/store.js'), {notes}=await import('/js/views/notes.js');
      const [rec]=store.get('records',[]);
      window.exam=rec;
      store.set('records',[rec,{...rec,id:'another',examAt:rec.examAt-1}]);
      notes({filter:{st:'open'}});
    });
    assert.equal(await p.locator('.nlist .note').count(),4);
    assert.equal(await checkLinks(p),2);
    await p.evaluate(async()=>{
      const {store}=await import('/js/core/store.js');
      store.set('records',[window.exam,{...window.exam}]);
    });
    assert.equal(await checkLinks(p),0);
    await p.evaluate(async()=>{
      const {store}=await import('/js/core/store.js');
      store.set('records',[{...window.exam,examAt:window.exam.examAt+1}]);
    });
    assert.equal(await checkLinks(p),0);
    await p.evaluate(async()=>{
      const {store}=await import('/js/core/store.js');
      store.set('records',[window.exam]);
    });
    assert.equal(await checkLinks(p),2);
    const replace=async what=>p.evaluate(async({what,bytes})=>{
      const {savePaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const rec=window.original;
      return savePaper(TIMED_PAPER_SLOT,what==='other'?{...rec,buf:new Uint8Array(bytes).buffer}:
        what==='pages'?{...rec,pages:3,review:{...rec.review,pages:3}}:rec);
    },{what,bytes:what==='other'?[...different.buffer]:[]});
    assert.ok(await replace('other'));
    await p.locator(button).first().click();
    await p.locator(button).first().waitFor({state:'detached'});
    assert.equal(await p.locator(canvas).count(),0);
    assert.equal(await checkLinks(p),0);
    assert.ok(await replace('pages'));
    assert.equal(await checkLinks(p),0);
    assert.ok(await replace('restore'));
    assert.equal(await checkLinks(p),2);

    // 같은 원본이 이미 기기에 있더라도 공유 기기 옵션은 이 탭에서만 허용합니다.
    assert.deepEqual(await p.evaluate(async()=>{
      const {timedOriginal,attachTimedPdf,keepTimedPdf}=await import('/js/lib/timed-paper.js');
      const sess={pdfInTab:true,title:'국어',recordId:'temporary'};
      const ok=()=>true;
      window.tab=sess;
      const connected=attachTimedPdf(sess,{rec:window.original,id:window.original.mockId});
      return [connected,!!await timedOriginal(sess,ok),!!await timedOriginal({...sess},ok),await keepTimedPdf(sess,ok)];
    }),[true,true,false,false]);
    assert.equal(await checkLinks(p),2);

    // 늦게 도착한 이전 채점이 다른 탭의 새 시험지를 덮어쓰지 않습니다.
    assert.deepEqual(await p.evaluate(async()=>{
      const {attachTimedPdf,keepTimedPdf,linkTimedResult,reviewOriginal}=await import('/js/lib/timed-paper.js');
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const prev=window.original, sess={recordId:'new-id',title:'국어'}, ok=()=>true;
      attachTimedPdf(sess,{rec:prev,id:prev.mockId});
      const saved=await keepTimedPdf(sess,ok);
      linkTimedResult({recordId:prev.attempt,t0:window.exam.examAt,timedPdf:{id:prev.mockId,pages:prev.pages}},window.exam);
      const found=await reviewOriginal(ok,ok);
      return [saved,!!found,(await loadPaper(TIMED_PAPER_SLOT)).attempt];
    }),[true,false,'new-id']);
    assert.equal(await checkLinks(p),0);
    assert.ok(await replace('restore'));
    assert.equal(await checkLinks(p),2);
    await openViewer(p,0,2);
    assert.deepEqual(await p.evaluate(async()=>{
      const {timedOriginal,keepTimedPdf,reviewOriginal}=await import('/js/lib/timed-paper.js');
      const ok=()=>true;
      localStorage.setItem('md.owner','test-owner');
      dispatchEvent(new Event('md-user'));
      return [!!await timedOriginal(window.tab,ok), await keepTimedPdf(window.tab,ok), !!await reviewOriginal(ok,ok)];
    }),[false,false,false]);
    assert.equal(await p.locator('.note-paper').count(),0);
    await p.context().close();
  }
  {
    const p=await takeExam(original,1024,'collision');
    assert.equal(await checkLinks(p),2);
    assert.deepEqual(await p.evaluate(async()=>{
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const [prev,rec]=JSON.parse(localStorage.getItem('md.records')), slot=await loadPaper(TIMED_PAPER_SLOT);
      return [prev.id!==rec.id,slot.attempt===prev.id,slot.review.recordId===rec.id,slot.review.examAt===rec.examAt];
    }),[true,true,true,true]);
    await p.context().close();
  }
  for (const mode of ['tab','memory']) {
    const p=await takeExam(original,1024,mode);
    assert.equal(await checkLinks(p),0);
    assert.deepEqual(await p.evaluate(async()=>{
      const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
      const rec=await loadPaper(TIMED_PAPER_SLOT);
      return [!!rec,!!rec?.review,JSON.parse(localStorage.getItem('md.records')).length];
    }),[mode==='memory',false,1]);
    await p.context().close();
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  console.log('통과 · 채점 실패 후 재시도, 원본 복습과 쪽 이동, 메모·재풀이, 회차·파일·계정 분리, 탭 한정 보관, 360/1280px, 외부 전송 없음');
} finally {
  await browser.close();
}
