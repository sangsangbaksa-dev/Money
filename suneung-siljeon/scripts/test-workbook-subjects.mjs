// 같은 파일의 두 과목을 별도 등록하고 원본·오답·복원을 확인한다. 합성 PDF만 사용한다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {differentSubjects,validBook} from '../public/js/lib/workbook.js';
import {validBackupEntry} from '../public/js/lib/backup-data.js';
import {merge3,shape,SPEC} from '../public/js/lib/merge-kv.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
assert.ok(differentSubjects('통합 사회 영역','통합과학'));
for(const a of ['수학','공통 수학','수학 영역','기타','보충반',''])assert.equal(differentSubjects(a,'수학'),false);
const browser=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  const doc=await browser.newPage({offline:true});
  await doc.setContent('<meta charset="UTF-8"><style>section+section{break-before:page}</style>'+
    '<section>통합사회 영역 1번</section><section><h3>통합사회 영역 정답표</h3><p>1:2</p></section>'+
    '<section>통합과학 영역 1번</section><section><h3>통합과학 영역 정답표</h3><p>1:3</p></section>');
  const file={name:'never-share-this-title.pdf',mimeType:'application/pdf',buffer:await doc.pdf({format:'A4'})};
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
    const subject=el('[name=subject]'), choices=el('[data-include]');
    const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')));
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px 안에 표시');
    const open=async n=>{
      await el('[name=paper]').setInputFiles(file);
      await el('[data-size]').filter({hasText:'4쪽'}).waitFor();
      await el('[name=first]').fill(n);
      await el('[name=last]').fill(n);
      await el('.wp-scroll canvas[aria-label="문제지 원본 '+n+'쪽"]').waitFor();
    };
    const fill=async text=>{
      await click('[data-direct]');
      await el('.wp-row [name=prompt]').fill(text);
      await el('.wp-row [name=choices]').fill('가\n나\n다\n라\n마');
      await el('.wp-row [name=key]').fill('1');
      await click('.wp-row summary');
    };
    const commit=async(n,answer)=>{
      await click('.wp-key-file summary');
      await click('[data-key-original]');
      await el('[name=keypage]').fill(n);
      await click('[data-key-read]');
      await el('[data-key-table]').waitFor();
      await click('[data-apply-keys]');
      assert.equal(await el('[name=key]').first().inputValue(),answer);
      await el('[data-verified]').check();
      await click('[data-pdf-save]');
      await el('.wb-prompt').waitFor();
      await click('[data-list]');
      await el('[data-new]').waitFor();
    };
    await open('1');
    await subject.fill('통합사회');
    await fill('통합사회 첫 문항입니다.');
    await commit('2','2');
    const [original]=await book();
    assert.equal(original.paper.page,1);
    assert.equal(original.paper.n,1);
    await click('[data-new]');
    await open('3');
    await fill('통합과학 첫 문항입니다.');
    assert.equal(await subject.inputValue(),'통합사회');
    assert.ok(await choices.isDisabled());
    assert.match(await el('[data-existing]').innerText(),/이미 저장한 번호 1개/);
    await subject.fill('통합과학');
    assert.ok(await choices.isChecked());
    await click('[data-more]');
    await choices.last().uncheck();
    await subject.fill('통합 사회 영역');
    assert.ok(await choices.first().isDisabled());
    await subject.fill('보충반');
    assert.ok(await choices.first().isDisabled());
    await subject.fill('통합과학');
    assert.ok(await choices.first().isChecked());
    assert.equal(await choices.last().isChecked(),false);
    assert.equal(await el('[name=key]').first().inputValue(),'1');
    assert.equal(await el('[name=title]').inputValue(),'');
    await commit('4','3');
    const both=await book();
    assert.equal(both.length,2);
    const [science,society]=both;
    assert.deepEqual(society,original);
    assert.notEqual(science.id,society.id);
    assert.equal(science.paper.id,society.paper.id);
    assert.equal(science.paper.page,3);
    assert.equal(science.paper.n,1);
    assert.equal(science.subject,'통합과학');
    assert.equal(science.answer,'3');
    assert.deepEqual(Object.keys(science.paper).sort(),['id','n','page','pages','title']);
    assert.ok(validBackupEntry('md.workbook',JSON.parse(JSON.stringify(both))));
    const merged=merge3(SPEC.workbook,[science],[society],shape(SPEC.workbook,[]),true);
    assert.deepEqual(new Set(merged.map(q=>q.id)),new Set(both.map(q=>q.id)));
    assert.ok(validBook([society,{...society,id:'priorCopy'}]),'기존 동기화 중복이 있어도 문제집을 열 수 있음');
    assert.doesNotMatch(JSON.stringify(both),/never-share/);

    const checks=await page.evaluate(async()=>{
      const {workbookData,gradeRetest,saveQuestions}=await import('/js/domain/workbook.js');
      const {availablePdfs}=await import('/js/lib/timed-paper.js');
      const {store}=await import('/js/core/store.js');
      const before=workbookData().items;
      const row={n:1,page:4,prompt:'같은 과목 같은 번호',answer:'3'};
      const blocked=[];
      for(const s of ['통합 사회 영역','통합과학','기타','임의 반 이름']){
        const result=await saveQuestions([row],s,null,before[0].paper);
        blocked.push(!!result.error&&JSON.stringify(workbookData().items)===JSON.stringify(before));
      }
      const scored=await gradeRetest(before,['2','2']);
      return {blocked,files:availablePdfs(store),misses:scored.results.map(q=>q.misses)};
    });
    assert.ok(checks.blocked.every(Boolean));
    assert.equal(checks.files.length,1);
    assert.match(checks.files[0].label,/통합사회/);
    assert.match(checks.files[0].label,/통합과학/);
    assert.deepEqual(checks.misses,[1,0]);
    await page.reload();
    await el('[data-paper-filter]').selectOption(science.paper.id);
    assert.equal(await el('[data-paper-filter] option').count(),2);
    const labels=await el('.wb-open small').allTextContents();
    assert.match(labels[0],/통합사회 1번 · 원본 1쪽/);
    assert.match(labels[1],/통합과학 1번 · 원본 3쪽/);
    await fit();
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'paper-list-'+width+'.png')});
    await click('[data-new]');
    await open('1');
    assert.equal(await subject.inputValue(),'');
    assert.match(await el('[data-subject-guide]').textContent(),/통합사회/);
    assert.match(await el('[data-subject-guide]').textContent(),/통합과학/);
    await fit();
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'paper-add-'+width+'.png')});
    await click('[data-close]');
    await el('select[aria-label="과목"]').selectOption('통합사회');
    assert.equal(await el('.wb-open').count(),1);
    await click('.wb-history summary');
    await click('.wb-history [data-delete]');
    await click('.dlg [data-a="1"]');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.workbook')).length===1);
    assert.ok(await page.evaluate(async id=>!!await (await import('/js/lib/paper.js')).loadPaper(id),science.paper.id));
    const [kept]=await book();
    assert.equal(kept.id,science.id);
    assert.equal(kept.misses,1);
    assert.equal(kept.history[0].mine,'2');
    await click('.wb-open');
    await el('.wp-scroll canvas[aria-label="문제지 원본 3쪽"]').waitFor();
    // 첫 범위를 고친 뒤 다른 범위에서 같은 번호가 들어와도 어느 한쪽을 임의로 버리지 않는다.
    const picked=await page.evaluate(async()=>{
      const {verifyPages}=await import('/js/views/workbook-verify.js');
      const subject=document.createElement('input'),host=document.createElement('div'),ctrl=new AbortController();
      document.body.append(host);
      subject.value='통합과학';
      const append=verifyPages(host,{subject,viewer:{signal:ctrl.signal},pages:4,existing:[],save:()=>{}});
      const q={n:1,page:1,answer:'2',choices:['가','나','다'],concept:'',prompt:'앞에서 입력한 문항'};
      append([q]);
      append([{...q,page:3,prompt:'다음 범위 문항'}]);
      const keys=host.querySelector('[name=keys]'),apply=host.querySelector('[data-apply-keys]');
      const values=()=>[...host.querySelectorAll('[name=key]')].map(input=>input.value);
      keys.value='1:3';
      keys.dispatchEvent(new Event('input',{bubbles:true}));
      apply.click();
      const before=values(),warning=host.querySelector('[data-partial]').textContent;
      host.querySelector('[data-include]').click();
      apply.click();
      const after=values();
      ctrl.abort();
      host.remove();
      return {before,after,warning};
    });
    assert.deepEqual(picked.before,['2','2']);
    assert.deepEqual(picked.after,['2','3']);
    assert.match(picked.warning,/앞서 읽은 범위/);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log('통과 · '+width+'px 같은 PDF의 두 과목 등록·번호·정답표·채점·백업·하나만 삭제 후 원본 유지');
  }
} finally {await browser.close();}
