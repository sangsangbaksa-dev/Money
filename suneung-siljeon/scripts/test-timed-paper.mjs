// node scripts/test-timed-paper.mjs
// 실전 시간표로 문제지 PDF를 풀고 답안과 필기를 복구합니다. 합성 파일과 격리된 브라우저만 사용합니다.
import { fillCandidate } from './candidate-fixture.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { existsSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({args:['--mute-audio']});
const errors = [], uploads = [];
const file = async text => {
  const template = await browser.newPage();
  await template.setContent('<meta charset="UTF-8"><main style="font:20pt sans-serif">실전 시험지 · '+text+'<p>1. 첫 번째 문제입니다.</p></main><article style="break-before:page">2. 두 번째 쪽</article>');
  const buffer = await template.pdf({format:'A4'});
  await template.close();
  return { name:'PRIVATE-'+text+'.pdf', mimeType:'application/pdf', buffer };
};
const original = await file('원본'), different = await file('다른문제');
const start = '#f button[type="submit"]', first = '#omr .b[data-q="1"][data-v="2"]';
async function setup(width, address = '?practice=kor&omr=pdf#setup', noDb = false) {
  const ctx = await browser.newContext({serviceWorkers:'block', reducedMotion:'reduce', viewport:{width,height:width < 420 ? 780 : 860}});
  ctx.setDefaultTimeout(9000);
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  await ctx.route('**/*', r => {
    const req = r.request(), {origin,pathname} = new URL(req.url());
    if (req.method() !== 'GET' && req.method() !== 'HEAD' || pathname.startsWith('/api/')) {
      uploads.push(req.method()+' '+pathname); return r.abort();
    }
    if (origin !== base) return r.abort();
    if (pathname === '/js/config.js') return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const file = path.resolve(root, '.'+(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root) || !existsSync(file)) return r.abort();
    return r.fulfill({path:file,...(/\.m?js$/.test(file)?{contentType:'text/javascript'}:{})});
  });
  const page = await ctx.newPage();
  await page.addInitScript(off => {
    if (off) Object.defineProperty(window, 'indexedDB', {value:null});
    if (localStorage.getItem('md.mig')) return;
    const cfg = {sys:'y27', subject:'math', scope:'day', omr:'paper', prep:'0', real:'0', voice:'off', noise:'off'};
    for (const [k,v] of Object.entries({cfg, mig:1, seenWelcome:true})) localStorage.setItem('md.'+k,JSON.stringify(v));
  },noDb);
  await page.goto(base+'/'+address);
  await page.waitForSelector('#timed-paper');
  return page;
}
const snapshot = p => p.evaluate(() => JSON.parse(localStorage.getItem('md.examRun'))?.run);
const choose = async (p, doc = original) => {
  await p.locator('#timed-paper input[type=file]').setInputFiles(doc);
  await p.locator('[data-pdf-file]').waitFor();
};
const pane = async (p, name) => {
  const t = p.locator('.pvtoggle [data-pane='+name+']');
  if (await t.isVisible()) await t.click();
};
const showPdf = async p => {
  await p.locator('#pv .pvpages').waitFor({state:'attached'});
  await pane(p,'paper');
  await p.waitForFunction(() => document.querySelector('#pv .pp canvas')?.width > 200);
  assert.equal(await p.locator('#pv .pp').count(),2);
};
const kept = p => p.evaluate(async () => {
  const {loadPaper,TIMED_PAPER_SLOT} = await import('/js/lib/paper.js');
  const rec = await loadPaper(TIMED_PAPER_SLOT);
  return rec && [rec.mockId,rec.name,rec.pages];
});
const answer = p => p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))?.[0]);
const fits = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '화면 양옆 넘침');

try {
  for (const width of [360,768,1280]) {
    const p = await setup(width);
    assert.deepEqual(await p.locator('#f').evaluate(f => ['sys','scope','subject','omr'].map(k=>f.elements[k].value)),['y28','one','kor','digital']);
    assert.equal(new URL(p.url()).search,'');
    assert.equal(await p.locator('#timed-paper').evaluate(el => el.open),true);
    assert.equal(await p.locator('[data-pdf-pick]').evaluate(b => b.getBoundingClientRect().bottom <= document.querySelector('.stage-scroll').getBoundingClientRect().bottom),true,'체험 뒤 PDF 선택이 가려짐');
    await p.click(start);
    assert.match(await p.innerText('.tp-status'),/문제지를 고르거나/);
    await choose(p);
    await fits(p);
    assert.equal(await kept(p),undefined);
    if (width === 768) {
      await p.selectOption('[name=subject]','math');
      await p.click(start);
      assert.match(await p.innerText('.tp-status'),/과목과 맞는지/);
      await p.click('[data-pdf-confirm]');
      await p.selectOption('[name=mathLayout]','practice');
      assert.ok(await p.isVisible('[data-pdf-confirm]'));
      await p.selectOption('[name=subject]','kor');
      await p.click('[data-pdf-confirm]');
      await p.selectOption('[name=sys]','y27');
      await p.locator('#timed-paper [data-pdf-confirm]').waitFor();
      await p.selectOption('[name=sys]','y28');
      await p.locator('[data-pdf-file]').waitFor();
      assert.equal(await p.isVisible('[data-pdf-confirm]'),false);
    }
    await p.click(start);
    await showPdf(p);
    const run = await snapshot(p), session = run.queue[0], id = session.timedPdf.id;
    assert.deepEqual([run.mode,run.queue.length,session.key,session.spec.q,session.spec.min,session.timedPdf.pages],['suneung',1,'kor',45,80,2]);
    assert.match(id,/^wb-[a-f0-9]{48}$/);
    assert.equal(JSON.stringify(run).includes('PRIVATE-'),false);
    assert.equal(JSON.stringify(run.cfg).includes(id),false);
    assert.deepEqual(await kept(p),[id,'문제지.pdf',2]);
    await fits(p);
    await p.click('#pv [data-t=pen]');
    const box = await p.locator('#pv canvas.ink').first().boundingBox();
    await p.mouse.move(box.x+54,box.y+82);
    await p.mouse.down();
    await p.mouse.move(box.x+110,box.y+82,{steps:5});
    await p.mouse.up();
    await pane(p,'ans');
    await p.click(first);
    await p.waitForFunction(() => document.querySelector('#omr .b[data-q="1"][data-v="2"].on'));
    const written = (await snapshot(p)).queue[0].ink;
    assert.ok(Object.values(written).some(v=>v?.length),'필기 저장');
    await p.reload();
    await p.locator(first+'.on').waitFor({state:'attached'});
    await showPdf(p);
    const back = (await snapshot(p)).queue[0];
    assert.equal(back.t0,session.t0,'본령 시각이 바뀜');
    assert.deepEqual(back.ink,written);
    assert.equal(back.timedPdf.id,id);
    if (width !== 768) {
      // 이 가상 사용자에게 연결한 실전 사본 하나만 비우고 기기 파일이 사라진 경우를 확인합니다.
      await p.evaluate(async () => {
        const {delPaper,TIMED_PAPER_SLOT} = await import('/js/lib/paper.js');
        await delPaper(TIMED_PAPER_SLOT);
      });
      await p.reload();
      await p.locator('.tp-reconnect').waitFor({state:'attached'});
      if (width < 720) assert.equal(await p.getAttribute('#app','data-pane'),'ans');
      await pane(p,'paper');
      await p.locator('.tp-reconnect input').setInputFiles(different);
      await p.waitForFunction(()=>document.querySelector('.tp-reconnect p')?.textContent.includes('다른 파일'));
      assert.equal(await kept(p),undefined);
      assert.deepEqual((await snapshot(p)).queue[0].ink,written);
      await p.locator('.tp-reconnect input').setInputFiles(original);
      await showPdf(p);
      assert.deepEqual(await kept(p),[id,'문제지.pdf',2]);
    }
    await pane(p,'ans');
    await p.locator(first+'.on').waitFor();
    await fillCandidate(p);
    await p.click('#submit');
    await p.click('.dlg [data-a="1"]');
    await p.fill('#ttl','합성 모의고사');
    await p.fill('#paste','21345'.repeat(9));
    await p.reload();
    await p.locator('#grade-btn').waitFor();
    await p.click('#grade-btn');
    await p.locator('.scorebig').waitFor();
    const result = await answer(p);
    assert.equal(result.subject,'국어');
    assert.ok(!JSON.stringify(result).includes('PRIVATE-') && !JSON.stringify(result).includes(id));
    assert.equal(await snapshot(p),undefined);
    assert.equal(await p.evaluate(()=>JSON.stringify(localStorage).includes('PRIVATE-')),false);
    await p.goto(base+'/?practice=kor&omr=pdf#setup');
    await p.locator('.tp-saved').waitFor();
    assert.match(await p.textContent('.tp-saved select'), /최근 실전.*국어/);
    await p.selectOption('.tp-saved select','0');
    await p.click('[data-pdf-use]');
    await p.locator('[data-pdf-file]').waitFor();
    assert.match(await p.innerText('[data-pdf-file]'),/최근 실전/);
    await p.context().close();
    console.log('✓',width,'PDF 실전·필기·답안 복구·채점·다시 풀기');
  }
  {
    const p = await setup(360,'#setup');
    await p.click('#timed-paper summary');
    await p.click('[data-pdf-enable]');
    assert.equal(await p.inputValue('[name=scope]'),'one');
    assert.equal(await p.inputValue('[name=omr]'),'digital');
    const bad = {name:'잘못된.txt',mimeType:'text/plain',buffer:Buffer.from('broken')};
    await p.locator('#timed-paper input[type=file]').setInputFiles(bad);
    await p.waitForFunction(()=>document.querySelector('.tp-status').textContent.includes('한 개'));
    await p.click(start);
    assert.equal(await p.getAttribute('body','data-view'),'setup');
    await choose(p);
    await p.locator('#timed-paper input[type=file]').setInputFiles(bad);
    await p.waitForFunction(()=>document.querySelector('.tp-status').textContent.includes('그대로'));
    assert.match(await p.innerText('[data-pdf-file]'),/원본/);
    await p.selectOption('[name=omr]','paper');
    await p.click(start);
    assert.match(await p.innerText('.tp-status'),/화면 OMR/);
    await p.click('[data-pdf-off]');
    await p.click(start);
    await p.waitForSelector('#submit');
    assert.equal((await snapshot(p)).queue[0].timedPdf,undefined);
    assert.equal(await p.locator('#pv').count(),0);
    await p.context().close();
  }
  {
    const p = await setup(768,'?practice=tam2&omr=pdf#setup',true);
    await choose(p);
    await p.click(start);
    await showPdf(p);
    assert.equal((await snapshot(p)).queue[0].title,'통합과학');
    await p.click(first);
    await p.reload();
    await p.locator('.tp-reconnect').waitFor();
    await p.locator(first+'.on').waitFor();
    await p.context().close();
  }
  {
    const p = await setup(1280);
    await choose(p);
    await p.selectOption('[name=prep]','60');
    await p.click(start);
    await p.locator('body.locked #pv .pvpages').waitFor({state:'attached'});
    assert.equal(await p.locator('#pv .pvpages').isVisible(),false,'본령 전 공개');
    assert.equal(await p.isDisabled('#submit'),true);
    await p.evaluate(async () => {
      const {prunePapers} = await import('/js/lib/paper.js');
      await prunePapers([]);
    });
    assert.ok(await kept(p),'내신 원본 정리 중 실전 사본 유실');
    await p.evaluate(()=>{ localStorage.setItem('md.owner',JSON.stringify('other-test')); dispatchEvent(new Event('md-user')); });
    assert.equal(await kept(p),undefined,'다른 계정의 원본 표시');
    await p.context().close();
  }
  {
    const p = await setup(360,'?practice=eng&omr=pdf#setup');
    await p.click('[data-pdf-skip]');
    await p.click(start);
    await p.waitForSelector('#submit');
    const run = await snapshot(p);
    assert.equal(run.queue[0].key,'eng');
    assert.equal(run.queue[0].timedPdf,undefined);
    assert.equal(await p.locator('#pv').count(),0);
    await p.context().close();
  }
  console.log('✓ 잘못된 파일, 종이 전환, 임시 보관, 본령 전 잠금, 계정 분리와 파일 없이 응시');
  {
    const p = await setup(768,'#setup');
    // 참조 정보만 있는 항목, 이 기기의 원본 두 종류, 바뀐 원본과 이름이 같은 시험지를 함께 둡니다.
    await p.locator('#timed-paper input[type=file]').evaluate((input)=>{input.onchange=null;});
    await p.locator('#timed-paper input[type=file]').setInputFiles(original);
    await p.evaluate(async () => {
      const lib = await import('/js/lib/paper.js');
      const {openWorkbookPdf} = await import('/js/lib/workbook-paper.js');
      const {store} = await import('/js/core/store.js');
      const {id,rec} = await openWorkbookPdf(document.querySelector('#timed-paper input[type=file]').files[0]);
      await lib.savePaper(id,rec);
      await lib.savePaper('saved-scan',rec);
      await lib.savePaper('changed-scan',{...rec,revision:crypto.randomUUID()});
      const info = lib.paperInfo(rec);
      store.set('customExams',[
        {id:'saved-scan',name:'내 첫 시험',paper:info},
        {id:'changed-scan',name:'내 둘째 시험',paper:info},
        {id:'absent',name:'내 셋째 시험',paper:info}
      ]);
      const question = {subject:'수학',prompt:'첫 문제',paper:{id,pages:2}};
      store.set('workbook',[question,{...question,prompt:'두 번째'}]);
    });
    await p.goto(base+'/?practice=math&omr=pdf#setup');
    await p.waitForSelector('.tp-saved');
    assert.equal(await p.locator('.tp-saved option').count(),5);
    for (const key of ['1','2']) {
      await p.selectOption('.tp-saved select',key);
      await p.click('[data-pdf-use]');
      await p.waitForFunction(()=>document.querySelector('.tp-status').textContent.includes('원본이 없거나'));
      assert.equal(await p.locator('[data-pdf-file]').isVisible(),false);
    }
    await p.selectOption('.tp-saved select','0');
    await p.click('[data-pdf-use]');
    await p.locator('[data-pdf-file]').waitFor();
    assert.match(await p.innerText('[data-pdf-file]'),/내 첫 시험/);
    await p.click('[data-pdf-clear]');
    await p.selectOption('.tp-saved select','3');
    await p.click('[data-pdf-use]');
    await p.locator('[data-pdf-file]').waitFor();
    assert.match(await p.innerText('[data-pdf-file]'),/내 문제집/);
    await p.click(start);
    await showPdf(p);
    const run = await snapshot(p);
    assert.deepEqual([run.queue[0].key,run.queue[0].spec.q,run.queue[0].spec.min],['math',30,100]);
    assert.ok(!/내 첫 시험|첫 문제|PRIVATE-/.test(JSON.stringify(run)));
    await p.context().close();
  }
  console.log('✓ 내 문제집·직접 만든 OMR에서 가져오기와 원본 일치 검사');
  {
    const p = await setup(360,'?practice=math&omr=pdf#setup');
    await p.click('[data-pdf-layout]');
    assert.equal(await p.evaluate(()=>document.activeElement.name),'mathLayout');
    await p.selectOption('[name=mathLayout]','practice');
    assert.match(await p.innerText('[data-pdf-layout]'),/16~22, 29~30번/);
    await choose(p);
    await p.uncheck('[data-pdf-keep]');
    await p.click(start);
    await showPdf(p);
    assert.equal((await snapshot(p)).queue[0].pdfInTab,true);
    assert.equal(await kept(p),undefined);
    await pane(p,'ans');
    await p.click(first);
    await p.reload();
    await p.locator('.tp-reconnect').waitFor({state:'attached'});
    await p.locator(first+'.on').waitFor();
    await pane(p,'paper');
    await p.locator('.tp-reconnect input').setInputFiles(original);
    await showPdf(p);
    assert.equal(await kept(p),undefined,'보관을 끈 원본이 새로고침 후 기기에 저장됨');
    await p.context().close();
  }
  console.log('✓ 수학 단답 배열 변경과 실전 PDF 사본 없이 이어 풀기');
  assert.deepEqual(uploads,[]);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
