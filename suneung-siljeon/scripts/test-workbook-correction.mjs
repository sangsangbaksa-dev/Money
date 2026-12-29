// 학습 정답을 사용자가 수정하더라도 시험 점수와 과거 풀이를 덮지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { newQuestion, validBook, correctAnswer, recordTry } from '../public/js/lib/workbook.js';
import { answerKey } from '../public/js/lib/workbook-paper.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const day='2026-12-24', qid='wb-'+ '9a'.repeat(24), other='wb-'+ '1b'.repeat(24);
const make=(n,id=qid)=>({...newQuestion({
  prompt:'x + '+n+' = '+(n+5)+'에서 x의 값은?',choices:['4','5','6'],answer:'1',concept:'일차방정식',explanation:'이전 정답으로 만든 풀이',
},{id:'q'+n+id.slice(-2),subject:id===qid?'수학':'대수',day}),memo:'양변에 같은 수를 더함',
  paper:{n,page:1,pages:1,id,title:id===qid?'첫 시험':'두 번째 시험'}});
const old=recordTry(make(2),'2',day);
const fixed=correctAnswer(old,'②',day);
assert.equal(fixed.answer,'2');
assert.equal(fixed.explanation,'');
assert.deepEqual(fixed.history,old.history);
assert.equal(fixed.memo,old.memo);
assert.equal(fixed.stage,0);
assert.equal(fixed.misses,1);
assert.equal(old.answer,'1');
assert.equal(fixed.due,day);
assert.equal(fixed.corrections[0].tries,1);
assert.equal(correctAnswer(fixed,'4',day).error.includes('정답'),true);
assert.ok(correctAnswer(fixed,'2',day).error);
assert.ok(validBook([fixed]));
assert.ok(!validBook([{...fixed,corrections:[null]}]));
assert.ok(!validBook([{...fixed,paper:{...fixed.paper,page:2}}]));
assert.ok(!validBook([{...fixed,paper:{...fixed.paper,id:'unsafe'}}]));
assert.ok(!validBook([{...fixed,paper:{...fixed.paper,file:'파일 본문'}}]));
const rows=[1,2,3].map(n=>({...make(n),n}));
assert.deepEqual([...answerKey('② ③ ①',rows).result],[[1,'2'],[2,'3'],[3,'1']]);
assert.deepEqual([...answerKey('231',rows).result],[[1,'2'],[2,'3'],[3,'1']]);
assert.deepEqual([...answerKey('3:2 1:1',rows).result],[[3,'2'],[1,'1']]);
for (const text of ['','2 1','1:2 1:3','1:1 3','4:1','5 2 1','2:'])assert.ok(answerKey(text,rows).error);
assert.ok(answerKey('1 3',[rows[0],rows[2]]).error);
assert.ok(answerKey('1 3',[rows[0],rows[0]]).error);

const browser=await chromium.launch({args:['--mute-audio']});
try {
  for(const width of [320,768,1280]){
    const page=await browser.newPage({viewport:{width,height:810},colorScheme:width===768?'dark':'light',serviceWorkers:'block'});
    const issues=[];
    page.setDefaultTimeout(9500);
    page.on('pageerror',e=>issues.push(e.message));
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!=='http://localhost')return r.abort();
      if(u.pathname==='/api/ai'){issues.push('예상 밖의 AI 호출');return r.abort();}
      if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();
    });
    const variant={...make(3),parentId:old.id,id:'v1',prompt:'x − 1 = 9에서 x의 값은?',choices:[],answer:'10'};
    delete variant.paper;
    await page.addInitScript(items=>{
      localStorage.setItem('md.workbook',JSON.stringify(items));
      localStorage.setItem('md.seenWelcome','true');
      localStorage.setItem('md.mig','1');
    },[variant,old,make(1),make(1,other)]);
    const willRead=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')));
    const q=s=>page.locator(s);
    const snap=async tag=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'study-'+tag+'-'+width+'.png')});
    };
    await page.goto('http://localhost/#workbook');
    await q('[data-paper-filter]').selectOption(qid);
    assert.equal(await q('.wb-open').count(),3);
    assert.match(await q('.wb-today h2').innerText(),/3개/);
    assert.equal(await q('.wb-open small').first().innerText().then(s=>s.includes('1번')),true);
    assert.match(await q('[data-filter=variant]').innerText(),/1/);
    await q('[data-filter=wrong]').click();
    assert.equal(await q('.wb-open').count(),1);
    await snap('paper-filter');
    await q('.wb-open').click();
    const mark=async()=>{
      await q('[name=mine][value="2"]').check();
      await q('.wb-problem [type=submit]').click();
      await q('.wb-feedback').waitFor();
    };
    await mark();
    await q('.wb-correct-key summary').click();
    await q('[name=correction]').fill('5');
    await q('[data-correct-key]').click();
    await q('[data-correct-error]:not(:empty)').waitFor();
    assert.equal((await willRead())[1].answer,'1');
    await q('[name=correction]').fill('2');
    assert.equal(await q('[data-correct-error]').innerText(),'');
    await snap('change-key');
    await q('[data-correct-key]').click();
    await q('.wb-feedback').waitFor({state:'detached'});
    const before=(await willRead())[1];
    assert.equal(before.answer,'2');
    assert.equal(before.explanation,'');
    assert.equal(before.tries,2);
    assert.equal(before.misses,2);
    assert.equal(before.corrections[0].from,'1');
    await mark();
    const after=await willRead();
    assert.equal(after[1].tries,3);
    assert.equal(after[1].stage,1);
    assert.deepEqual(after[1].history.map(a=>a.ok),[false,false,true]);
    assert.equal(after[1].memo,old.memo);
    assert.deepEqual(after[0],variant);
    await q('[data-next]').click();
    await q('.wb-end [data-list]').click();
    assert.equal(await q('[data-paper-filter]').inputValue(),qid);
    assert.equal(await q('[data-filter=wrong]').getAttribute('aria-pressed'),'true');
    assert.equal(await q('.wb-open').count(),0);
    await q('[data-filter=all]').click();
    await q('[aria-label=과목]').selectOption('대수');
    assert.equal(await q('.wb-open').count(),0);
    await q('[data-paper-filter]').selectOption(other);
    assert.equal(await q('.wb-open').count(),1);
    assert.deepEqual(issues,[]);
    await page.close();
  }
  console.log('WORKBOOK CORRECTION OK · answer keys, unchanged history, siblings, filters, 320/768/1280');
} finally {await browser.close();}
