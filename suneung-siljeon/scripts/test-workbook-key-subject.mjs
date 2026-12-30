// 합성 PDF에서 번호가 같은 통합사회·통합과학을 대조한다. 계정과 외부 서비스는 사용하지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { suggestKey, wrongKeySubject } from '../public/js/lib/workbook-key.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const questions=Array.from({length:25},(_,i)=>({n:i+1,choices:['가','나','다','라','마']}));
const rows=lines=>lines.map((str,i)=>({str,transform:[12,0,0,12,40,700-i*22],width:240,height:12}));
const heading='2028학년도 대학수학능력시험 제4교시 통합 과학 영역 정답표 (홀수형)';
const table=rows([heading,'문항 '+questions.map(q=>q.n).join(' '),'정답 '+'③ '.repeat(25)]);
const parsed=suggestKey(table,questions,{withHeading:true});
assert.equal(parsed.subject,'통합과학');
assert.equal(parsed.form,'홀수형');
assert.equal(parsed.text,questions.map(q=>q.n+':3').join(' '));
assert.ok(wrongKeySubject('통합 사회 영역',parsed.subject));
assert.ok(wrongKeySubject('국어','영어'));
for(const pair of [['수학','공통수학'],['통합 과학','통합과학'],['통합사회',''],['','영어'],['심화 독서','수학']]){
  assert.equal(wrongKeySubject(...pair),false);
}
assert.deepEqual(suggestKey(rows(['수학 영역','1:-2']),[{n:1,choices:[]}],{withHeading:true}),
  {subject:'수학',form:'',text:'1:-2',error:''});
assert.ok(suggestKey(rows(['통합사회','통합과학','1:3']),questions,{withHeading:true}).error);

const browser=await chromium.launch({args:['--disable-background-networking']});
try {
  const doc=await browser.newPage({offline:true});
  await doc.setContent('<meta charset="UTF-8"><style>section+section{break-before:page}</style>'+
    '<section><h3>통합과학 영역 정답표</h3><p>1:3 2:4</p></section>'+
    '<section><h3>통합사회 영역 정답표 (홀수형)</h3><p>1:2 2:5</p></section>'+
    '<section><p>1:2</p></section>');
  const file={name:'do-not-store-1231.pdf',mimeType:'application/pdf',buffer:await doc.pdf({format:'A4'})};
  await doc.close();
  for(const width of [320,1280]){
    const ctx=await browser.newContext({viewport:{width,height:width===320?640:800},offline:true,
      serviceWorkers:'block',colorScheme:width===320?'dark':'light',reducedMotion:'reduce'});
    const errors=[];
    await ctx.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if(u.origin==='http://localhost'&&u.pathname==='/api/ai'&&req.method()==='HEAD')return r.fulfill({status:204});
      if(req.method()!=='GET'||u.pathname.startsWith('/api/')){errors.push(req.method());return r.abort();}
      if(u.origin!=='http://localhost')return r.abort();
      if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();
    });
    const page=await ctx.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
    await page.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
    await page.goto('http://localhost/#workbook');
    const el=s=>page.locator(s),click=s=>el(s).click();
    const subject=el('[name=subject]'),answers=el('.wp-line [name=key]');
    const values=()=>answers.evaluateAll(xs=>xs.map(x=>x.value));
    const source=el('[data-key-source]'),draft=el('[name=keys]'),apply=el('[data-apply-keys]');
    const save=el('[data-pdf-save]'),verified=el('[data-verified]');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px 폭');
    const read=async n=>{
      await el('[name=keypage]').fill(String(n));
      await click('[data-key-read]');
      await page.waitForFunction(()=>!!document.querySelector('[name=keys]').value||!!document.querySelector('[data-key-warn]').textContent);
    };
    await el('[name=paper]').setInputFiles(file);
    await subject.fill('통합사회');
    assert.equal(await el('#wp-subjects option[value^=통합]').count(),2);
    await click('[data-direct]');
    await click('[data-more]');
    await el('.wp-row').evaluateAll(rs=>rs.forEach((row,i)=>{
      row.querySelector('[name=prompt]').value=(i+1)+'번 합성 문제입니다.';
      row.querySelector('[name=choices]').value='가\n나\n다\n라\n마';
      const input=row.querySelector('[name=key]');
      input.value='1';
      input.dispatchEvent(new Event('input',{bubbles:true}));
      row.querySelector('details').open=false;
    }));
    await click('.wp-key-file summary');
    await click('[data-key-original]');
    await read(1);
    assert.match(await el('[data-key-warn]').textContent(),/문제지 1쪽.*통합과학.*통합사회/);
    assert.equal(await draft.inputValue(),'');
    assert.deepEqual(await values(),['1','1']);
    await fit();
    await read(2);
    assert.match(await source.textContent(),/통합사회\s*문제지 2쪽.*통합사회 홀수형/);
    await el('.wp-scroll canvas[aria-label="문제지 원본 2쪽"]').waitFor();
    assert.deepEqual(await values(),['1','1']);
    await fit();
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'subjects-'+width+'.png')});
    // 문항을 수정하는 동안 표가 잠시 무효가 되어도 수동 입력으로 바뀌면 안 된다.
    const number=el('.wp-row [name=n]').last();
    await number.evaluate(n=>{n.value='1';n.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.ok(await apply.isDisabled());
    assert.ok(await draft.isHidden());
    await number.evaluate(n=>{n.value='2';n.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.ok(await apply.isEnabled());
    // 입력 이벤트가 늦어도 클릭 순간의 과목을 확인한다.
    await subject.evaluate(n=>{n.value='영어';});
    await apply.click();
    assert.ok(await apply.isDisabled());
    assert.deepEqual(await values(),['1','1']);
    await subject.fill('통합과학');
    assert.ok(await apply.isDisabled());
    assert.match(await source.innerText(),/통합사회.*통합과학/);
    assert.deepEqual(await values(),['1','1']);
    await subject.fill('통합 사회 영역');
    await apply.click();
    await el('.wp-scroll canvas[aria-label="문제지 원본 1쪽"]').waitFor();
    assert.deepEqual(await values(),['2','5']);
    await verified.check();
    assert.ok(await save.isEnabled());
    await subject.evaluate(n=>{n.value='영어';});
    await save.click();
    assert.ok(await save.isDisabled());
    assert.equal(await page.evaluate(()=>localStorage.getItem('md.workbook')),null);
    await subject.fill('통합과학');
    assert.equal(await verified.isChecked(),false);
    await verified.check();
    assert.ok(await save.isDisabled());
    assert.match(await el('[data-wrong-subject]').textContent(),/1번.*2쪽.*통합사회/);
    await click('[data-undo-keys]');
    assert.deepEqual(await values(),['1','1']);
    assert.equal(await el('[data-wrong-subject]').textContent(),'');

    await click('.wp-key-file summary');
    await el('[name=keypdf]').setInputFiles(file);
    await el('[data-key-pages]').filter({hasText:'별도 정답표'}).waitFor();
    await read(1);
    assert.match(await source.textContent(),/통합과학\s*별도 PDF 1쪽.*통합과학/);
    await click('[data-cancel-keys]');
    assert.equal(await source.textContent(),'');
    await subject.fill('심화 독서');
    await click('.wp-key-file summary');
    await click('[data-key-original]');
    await read(3);
    assert.match(await source.textContent(),/심화 독서\s*문제지 3쪽.*과목 미표기/);
    await click('[data-page-prev]');
    await apply.click();
    assert.match(await el('[data-page-count]').textContent(),/^2 /);
    assert.deepEqual(await values(),['2','1']);
    await subject.fill('통합과학');
    await click('.wp-key-file summary');
    await click('[data-key-original]');
    await read(1);
    await apply.click();
    await subject.fill('통합사회');
    await draft.fill('1:2');
    await apply.click();
    assert.match(await el('[data-wrong-subject]').textContent(),/2번.*통합과학/);
    await click('[data-undo-keys]');
    assert.match(await el('[data-wrong-subject]').textContent(),/1번.*통합과학/);
    await answers.first().fill('2');
    await verified.check();
    assert.ok(await save.isDisabled());
    await el('[data-include]').last().uncheck();
    await verified.check();
    assert.ok(await save.isEnabled());
    await el('[data-include]').last().check();
    await answers.last().fill('5');
    await verified.check();
    await save.click();
    await el('.wb-prompt').waitFor();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')));
    assert.deepEqual(saved.map(q=>[q.subject,q.answer]),[['통합사회','2'],['통합사회','5']]);
    assert.doesNotMatch(JSON.stringify(saved),/do-not-store|홀수형|통합과학|별도 PDF/);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log('통과 · '+width+'px 과목·쪽 대조, 적용 및 저장 차단, 부분 수정, 원래 답 복원');
  }
} finally {await browser.close();}
