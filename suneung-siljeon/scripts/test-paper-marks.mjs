// node suneung-siljeon/scripts/test-paper-marks.mjs
// 합성 PDF와 기기 내 OMR만 사용해 필기부터 성적 저장까지 확인합니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {fillCandidate} from './candidate-fixture.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public',import.meta.url)), base='http://localhost';
const browser=await chromium.launch({args:['--mute-audio']});
const errors=[],uploads=[],output=process.env.SUNEUNG_QA_OUTPUT;
const bar='.paper-marks', pick='.pm-number select', mark=v=>'[data-pm="'+v+'"]';
const cell=(q,v)=>'#exam-sheet-scroll .b[data-q="'+q+'"][data-v="'+v+'"]';
const pane=(p,value)=>p.tap('.pvtoggle [data-pane='+value+']');
const answer=(p,value)=>p.tap(mark(value));
const choose=(p,n)=>p.selectOption(pick,String(n));
const draft=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]);

async function makePdf() {
  const template=await browser.newPage();
  await template.setContent('<meta charset="UTF-8"><style>body{font:19px serif;padding:0 28px}h1{font-size:28px;border-bottom:2px solid;padding:8px 0}p{line-height:1.6}section{columns:2;column-gap:32px}</style>'+
    '<h1>연습 문제</h1><section>'+Array.from({length:12},(_,i)=>'<p><b>'+(i+1)+'.</b> 다음 글을 읽고 화자의 생각과 가장 가까운 것을 고르시오.</p><p>① 가　② 나　③ 다　④ 라　⑤ 마</p>').join('')+'</section>');
  const buffer=await template.pdf({format:'A4'});
  await template.close();
  return {name:'PRIVATE.pdf',mimeType:'application/pdf',buffer};
}
async function setup(paper,width,height,subject='kor',options={}) {
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height},
    isMobile:true,hasTouch:true,deviceScaleFactor:1,colorScheme:width===360?'light':'dark'});
  const p=await ctx.newPage();
  p.setDefaultTimeout(9500);
  p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if (req.method()!=='GET'||u.pathname.startsWith('/api/')) {uploads.push(req.method()+' '+u.pathname);return r.abort();}
    if (u.origin!==base) return r.abort();
    if (u.pathname==='/js/config.js') return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return f.startsWith(root+path.sep)&&existsSync(f)?r.fulfill({path:f,...(/\.m?js$/.test(f)?{contentType:'text/javascript'}:{})}):r.abort();
  });
  await p.addInitScript(cfg=>{
    if (localStorage.getItem('md.mig')) return;
    for (const [k,v] of Object.entries({cfg,mig:1,seenWelcome:true})) localStorage.setItem('md.'+k,JSON.stringify(v));
  },{sys:'y28',scope:'one',subject,omr:'digital',noise:'off',prep:'0',coach:'off',events:'off',voice:'off',fix:'free'});
  await p.goto(base+'/?practice='+subject+'&omr=pdf#setup');
  if (options.fix) await p.selectOption('[name=fix]',options.fix,{force:true});
  if (options.prep) await p.selectOption('[name=prep]',options.prep,{force:true});
  await p.locator('#timed-paper input[type=file]').setInputFiles(paper);
  await p.locator('[data-pdf-file]').waitFor();
  await p.tap('#f button[type=submit]');
  await p.locator('#pv .pvpages').waitFor({state:'attached'});
  await p.locator(bar).waitFor({state:'attached'});
  return p;
}

async function fits(p) {
  await p.locator(bar).waitFor();
  const report=await p.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect();
    const row=rect(document.querySelector('.paper-marks')), pdf=rect(document.querySelector('#pv'));
    const targets=[...document.querySelectorAll('[data-pm]')].map(rect);
    return [
      targets.length, row.top>=pdf.bottom, row.bottom<=innerHeight+1, document.documentElement.scrollWidth<=innerWidth+1,
      targets.every((b,i)=>b.left>=0&&b.right<=innerWidth&&b.top===targets[0].top&&b.width>=44&&b.height>=44&&
        (!i||b.left>=targets[i-1].right-.5)), document.querySelector('.pm-number select').offsetWidth>=44
    ];
  });
  assert.deepEqual(report,[5,true,true,true,true,true]);
}
async function fitted(p,zoom) {
  await p.waitForFunction(z=>{
    const box=document.querySelector('#pv .pvpages'), page=box?.querySelector('.pp');
    return !!page && box.clientWidth>0 && Math.abs((box.clientWidth-16)*z-page.offsetWidth)<1;
  },zoom);
}
const locationOnPage=p=>p.evaluate(()=>{
  const box=document.querySelector('#pv .pvpages'), page=box.querySelector('.pp').getBoundingClientRect();
  return [box.scrollLeft/page.width,(document.querySelector('#pv .pvbar').getBoundingClientRect().bottom-page.top)/page.width];
});
try {
  const paper=await makePdf();
  for (const [width,height] of [[320,568],[360,780],[412,915]]) {
    const p=await setup(paper,width,height);
    await fits(p);
    await p.waitForFunction(()=>document.querySelector('#pv canvas:not(.ink)')?.width>200);
    await p.tap('#pv [data-t=pen]');
    const box=await p.locator('#pv canvas.ink').first().boundingBox();
    // 필기와 연속 마킹. 별도 답 배열 없이 OMR 칸에 한 번만 반영합니다.
    for (const [i,v] of [3,2,5].entries()) {
      await p.mouse.move(box.x+24,box.y+25+i*25);
      await p.mouse.down();
      await p.mouse.move(box.x+90,box.y+25+i*25,{steps:6});
      await p.mouse.up();
      await answer(p,v);
      assert.equal(await p.inputValue(pick),String(i+2));
      assert.equal(await p.getAttribute(cell(i+1,v),'aria-pressed'),'true');
    }
    const taken=await draft(p);
    assert.equal(taken.paperQ,4);
    assert.deepEqual([1,2,3].map(n=>taken.marks[n]),[[3],[2],[5]]);
    assert.ok([1,2,3].every(n=>Number.isInteger(taken.tm[n])&&Number.isInteger(taken.tf[n])));
    assert.equal(taken.edits,0);
    assert.equal(Object.values(taken.ink).flat().length,3);
    await fits(p);
    if (output) await p.screenshot({path:path.join(output,'paper-marks-'+width+'.png')});
    await p.reload();
    await fits(p);
    assert.equal(await p.inputValue(pick),'4');
    assert.deepEqual((await draft(p)).ink,taken.ink);
    await choose(p,1);
    assert.equal(await p.getAttribute(mark(3),'aria-pressed'),'true');
    await answer(p,4);
    assert.equal(await p.inputValue(pick),'1');
    assert.deepEqual((await draft(p)).marks[1],[4]);
    await answer(p,4);
    assert.deepEqual((await draft(p)).marks[1],[]);
    assert.equal((await draft(p)).edits,2);
    await choose(p,45);
    await answer(p,1);
    assert.equal(await p.inputValue(pick),'45');
    assert.deepEqual((await draft(p)).marks[45],[1]);
    await pane(p,'ans');
    assert.equal(await p.isVisible(bar),false);
    await p.locator(mark(2)).evaluate(el=>el.click());
    assert.deepEqual((await draft(p)).marks[45],[1]);
    await p.locator(cell(45,3)).evaluate(el=>el.click());
    await pane(p,'paper');
    assert.equal(await p.getAttribute(mark(3),'aria-pressed'),'true');
    await p.setViewportSize({width:768,height:800});
    assert.equal(await p.isVisible(bar),false);
    await p.locator(mark(2)).evaluate(el=>el.click());
    assert.deepEqual((await draft(p)).marks[45],[3]);
    await p.setViewportSize({width,height});
    await fits(p);
    if (width===360) {
      // 답안지 탭에서 새로고침해도 문제지 너비가 숨김 상태의 기본값으로 고정되지 않습니다.
      await pane(p,'ans');
      await p.reload();
      await p.locator(bar).waitFor({state:'attached'});
      await pane(p,'paper');
      await fitted(p,1);
      await p.tap('#pv [data-a=in]');
      await p.tap('#pv [data-a=in]');
      await fitted(p,1.4);
      await p.evaluate(()=>{
        const box=document.querySelector('#pv .pvpages');
        document.querySelector('#pv').scrollTop=130;
        box.scrollLeft=(box.scrollWidth-box.clientWidth)/2;
      });
      const at=await locationOnPage(p);
      assert.ok(at[0]>.05 && at[1]>.1);
      await pane(p,'ans');
      await p.setViewportSize({width:568,height:320});
      await p.waitForTimeout(260); // 창 크기 변경 뒤 200ms 동안 기다리는 경로도 확인합니다.
      await pane(p,'paper');
      for (const size of [{width:568,height:320},{width,height}]) {
        await p.setViewportSize(size);
        await fitted(p,1.4);
        await fits(p);
        const saved=await draft(p);
        assert.deepEqual(saved.ink,taken.ink);
        assert.deepEqual(saved.marks[45],[3]);
        assert.equal(await p.inputValue(pick),'45');
        assert.ok((await locationOnPage(p)).every((v,i)=>Math.abs(v-at[i])<.01));
        if (output) await p.screenshot({path:path.join(output,'paper-zoom-'+size.width+'.png')});
      }
      // 실제 성적표에 들어가는 OMR 값도 빠른 마킹과 일치해야 합니다.
      await pane(p,'ans');
      await fillCandidate(p);
      await p.tap('#submit');
      if (await p.locator('.dlg [data-a="1"]').count()) await p.tap('.dlg [data-a="1"]');
      await p.fill('#paste','125'+'1'.repeat(41)+'3');
      await p.tap('#grade-btn');
      await p.locator('.scorebig').waitFor();
      const result=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).at(-1));
      assert.equal(result.right,3);
      assert.ok(!result.wrong.some(w=>[2,3,45].includes(w.q)));
      assert.ok(!Object.hasOwn(result,'paperQ'));
    }
    await p.context().close();
  }
  {
    const p=await setup(paper,375,760,'math',{fix:'tape',prep:'60'});
    assert.ok(await p.locator('body.locked').count());
    assert.equal(await p.isVisible(bar),false);
    await p.locator(mark(1)).evaluate(el=>el.click());
    assert.equal((await draft(p)).marks[1],undefined);
    await p.tap('#nowstart');
    await fits(p);
    await choose(p,21);
    await answer(p,3);
    assert.equal(await p.inputValue(pick),'22');
    assert.equal(await p.locator('[data-pm]:visible').count(),0);
    await p.tap('.pm-short');
    assert.equal(await p.getAttribute('#app','data-pane'),'ans');
    await p.locator('#exam-sheet-scroll .sq.cur').waitFor();
    assert.equal(await p.locator('#exam-sheet-scroll .sq.cur .sqh .n').textContent(),'22');
    await p.tap(cell('22_2',7));
    await pane(p,'paper');
    assert.deepEqual((await draft(p)).marks['22_2'],[7]);
    await choose(p,21);
    // 느린 기기에서 새로고침하는 동안 6초가 흘러 버리지 않도록 시간을 고정합니다.
    await p.clock.setFixedTime(new Date(Date.now()));
    await answer(p,2);
    await p.locator('.pm-wait').waitFor();
    const pending=await draft(p);
    assert.deepEqual(pending.marks[21],[3]);
    assert.equal(pending.tapes[21].value,2);
    await p.locator(mark(4)).evaluate(el=>el.click());
    assert.deepEqual((await draft(p)).tapes,pending.tapes);
    await p.reload();
    await p.locator('.pm-wait').waitFor();
    await p.clock.setFixedTime(new Date(pending.tapes[21].at+50));
    await p.locator('[data-pm="2"][aria-pressed=true]').waitFor();
    const changed=await draft(p);
    assert.equal(changed.paperQ,21);
    assert.equal(changed.edits,1);
    assert.deepEqual(changed.marks[21],[2]);
    assert.equal(changed.tapes,undefined);
    // 종료 직전 수정 중이면 원래 값을 보존하고, 종료 시각 이후에는 누른 클릭도 무시합니다.
    const end=changed.t0+changed.spec.min*60000;
    await p.clock.setFixedTime(new Date(end-500));
    await answer(p,5);
    assert.equal((await draft(p)).tapes[21].value,5);
    await choose(p,19);
    const late=await p.evaluate(async end=>{
      const {S}=await import('/js/core/state.js'), sess=S.curSess;
      Date.now=()=>end;
      document.querySelector('[data-pm="1"]').click();
      return sess.marks[19];
    },end);
    assert.equal(late,undefined);
    await p.locator('#grade-btn').waitFor();
    const final=await p.evaluate(async()=>(await import('/js/core/state.js')).S.run.done[0]);
    assert.deepEqual(final.marks[21],[2]);
    assert.deepEqual(final.marks['22_2'],[7]);
    assert.equal(final.marks[19],undefined);
    assert.equal(await p.locator(bar).count(),0);
    await p.context().close();
  }
  {
    const p=await setup(paper,390,844,'tam2');
    await fits(p);
    const first=await draft(p);
    assert.equal(first.title,'통합과학');
    assert.equal(await p.locator(pick+' option').count(),first.spec.q);
    // 기기 저장이 거절되면 현재 선택을 표시하고 같은 번호에 남아 오류를 알립니다.
    await p.evaluate(()=>{
      const put=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,...args){if(key==='md.examRun')throw Error('test');return put.call(this,key,...args);};
      window.allowSave=()=>{Storage.prototype.setItem=put;};
    });
    await answer(p,5);
    await p.locator('#draft-warning').waitFor();
    assert.equal(await p.inputValue(pick),'1');
    assert.equal(await p.getAttribute(mark(5),'aria-pressed'),'true');
    assert.equal((await draft(p)).marks[1],undefined);
    await p.evaluate(()=>window.allowSave());
    await p.tap('#draft-retry');
    assert.deepEqual((await draft(p)).marks[1],[5]);
    await choose(p,2);
    // 다른 탭의 답안 또는 계정이 바뀐 뒤 이전 단추는 마킹할 수 없습니다.
    const stale=await p.evaluate(async()=>{
      const {S}=await import('/js/core/state.js'), sess=S.curSess, el=document.querySelector('[data-pm="1"]');
      const before=localStorage.getItem('md.examRun');
      localStorage.setItem('md.examRun','null');
      el.click();
      const stale=sess.marks[2];
      localStorage.setItem('md.examRun',before);
      localStorage.setItem('md.owner',JSON.stringify('other-test'));
      dispatchEvent(new Event('md-user'));
      el.click();
      return [!!stale,!!sess.marks[2],localStorage.getItem('md.examRun')===before];
    });
    assert.deepEqual(stale,[false,false,true]);
    await p.context().close();
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(uploads,[]);
  console.log('통과 · 휴대폰 PDF 세 문항 연속 필기·마킹·재개·채점, 본령·수정테이프·종료, 수학 단답형, 계정·저장 보호, 320~768px');
} finally {
  await browser.close();
}
