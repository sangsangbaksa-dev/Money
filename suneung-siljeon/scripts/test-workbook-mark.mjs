// 각 화면 크기마다 새 프로필의 합성 자료만 씁니다. 저장 대기는 실제 Web Locks로 재현합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const output=process.env.SUNEUNG_QA_OUTPUT;
try {
  for (const [width,colorScheme] of [[360,'light'],[768,'dark'],[1280,'light']]) {
    const context=await browser.newContext({viewport:{width,height:820},colorScheme,reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await context.newPage(), errors=[], requests=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>errors.push(e.message));
    await context.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if (req.method()==='POST') requests.push(u.pathname);
      if (u.origin!=='http://localhost'||req.method()!=='GET') return r.abort();
      if (u.pathname==='/js/config.js') return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();
    });
    await page.addInitScript(()=>{
      const sw = new EventTarget(), registration = { update: async () => {} };
      sw.controller = {};
      sw.register = async () => registration;
      Object.defineProperty(navigator, 'serviceWorker', { value: sw });
      window.canUpdate = () => new Promise(resolve => {
        const ports = new MessageChannel();
        ports.port1.onmessage = event => { ports.port1.close(); resolve(event.data); };
        sw.dispatchEvent(new MessageEvent('message', { data: { type: 'md-update-ready' }, ports: [ports.port2] }));
      });
      localStorage.setItem('md.seenWelcome','true');
      localStorage.setItem('md.mig','1');
      window.print=()=>{
        window.lastSheet=document.querySelector('.wb-retest-sheet').textContent;
        window.dispatchEvent(new Event('afterprint'));
      };
    });
    const $=s=>page.locator(s);
    const snapshot=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name);
      if (output) await page.screenshot({path:path.join(output,`mark-${name}-${width}.png`),fullPage:true});
    };
    await page.goto('http://localhost/#home');
    await $('.wb-entry').waitFor();
    const original=await page.evaluate(async()=>{
      const {newQuestion,recordTry}=await import('/js/lib/workbook.js');
      const {today}=await import('/js/core/util.js');
      const day=today();
      const make=(id,prompt,answer,choices=[])=>{
        const q=newQuestion({prompt,answer,choices,explanation:'풀이비공개'},{id,subject:'수학',day});
        return recordTry(recordTry(q,'1',day),'1',day);
      };
      const items=[
        make('a','2 + 2의 값은?','4',['1','2','3','4','5']),
        make('b','두 수 사이의 관계를 기호로 나타내시오.','숨긴정답'),
        make('c','아래 식을 만족하는 자연수를 구하시오.','공란정답'),
        newQuestion({prompt:'두 보기 중 하나를 고르시오.',answer:'2',choices:['가','나']},{id:'d',subject:'국어',day})
      ];
      localStorage.setItem('md.workbook',JSON.stringify(items));
      return items;
    });
    const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')));
    const retest=async()=>{
      await $('.wb-entry').click();
      await $('[data-retest]').click();
    };
    const switchPage=async allowed=>{
      await page.evaluate(()=>{location.hash='home';});
      await $('.wb-entry').waitFor();
      if (allowed !== undefined) assert.equal(await page.evaluate(()=>window.canUpdate()),allowed,'다른 메뉴에서 답안 보호');
      await retest();
    };
    const hold=()=>page.evaluate(()=>new Promise(resolve=>{
      navigator.locks.request('md-workbook',()=>new Promise(release=>{
        window.releaseMark=release;
        resolve(true);
      }));
    }));
    const release=()=>page.evaluate(()=>window.releaseMark());
    const submit=$('.wb-mark [type=submit]'), yes=$('.dlg [data-a="1"]'), no=$('.dlg [data-a="0"]');
    const open=$('[data-mark-open]'), resume=$('[data-mark-resume]'), field=$('.wb-mark input').first();
    const pick=$('[data-index="0"] [data-pick-answer="4"]');
    const typed='임시답7316 <값> & "기호"';
    await retest();
    const code=await $('[data-print-code]').textContent();
    assert.match(code,/^시험지 \d{4}$/);
    await $('[data-print-test]').click();
    assert.ok((await page.evaluate(()=>window.lastSheet)).includes(code.slice(-4)));
    await snapshot('print');
    if (width===360) {
      assert.ok(await open.evaluate(button=>button.getBoundingClientRect().bottom<=document.querySelector('#tabs').getBoundingClientRect().top));
      await page.setViewportSize({width:320,height:720});
      await snapshot('print-small');
      assert.ok(await open.evaluate(button=>button.getBoundingClientRect().bottom<=document.querySelector('#tabs').getBoundingClientRect().top));
      await page.setViewportSize({width,height:820});
    }
    await open.click();
    assert.ok((await $('.wb-mark').textContent()).includes(code));
    assert.equal(await $('.wb-mark-rows li').count(),3);
    assert.equal(await $('.wb-mark-picks button').count(),5);
    assert.ok(await submit.isDisabled());
    await field.fill('  ');
    assert.ok(await submit.isDisabled());
    await pick.click();
    await pick.click();
    assert.ok(await submit.isDisabled());
    await pick.click();
    await field.fill(typed);
    await $('.wb-mark input').last().fill('  ');
    assert.equal(await $('[data-progress]').textContent(),'2문제 입력 · 빈칸 1개');
    assert.doesNotMatch(await $('.wb-shell').innerHTML(),/숨긴정답|풀이비공개|공란정답/);
    await snapshot('input');
    await submit.click();
    assert.match(await $('.dlg').textContent(),/빈칸 1개/);
    await no.click();
    assert.equal(await field.inputValue(),typed);
    assert.deepEqual(await book(),original);
    await $('[data-mark-back]').click();
    assert.ok(await $('[data-print-key]').isDisabled());
    await $('[data-pick]').first().uncheck();
    await open.click();
    assert.match(await $('.dlg').textContent(),/지우고/);
    await no.click();
    await resume.click();
    assert.equal(await field.inputValue(),typed);
    assert.equal(await pick.getAttribute('aria-pressed'),'true');
    assert.ok((await $('.wb-mark').textContent()).includes(code));
    await switchPage(false);
    assert.equal(await $('[data-print-code]').textContent(),code);
    await open.click();
    assert.equal(await field.inputValue(),typed);
    assert.equal(await pick.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(store=>Object.values(store).some(v=>v.includes('임시답7316')))),false);
    await hold();
    await submit.click();
    await page.evaluate(()=>document.querySelector('.wb-mark form').requestSubmit());
    assert.equal(await $('.dlg').count(),1);
    await yes.click();
    assert.ok(await field.isDisabled());
    await page.evaluate(()=>document.querySelector('.wb-mark form').requestSubmit());
    assert.equal(await $('.dlg').count(),0);
    assert.deepEqual(await book(),original);
    if (width===768) {
      await switchPage(false);
      assert.ok(await open.isDisabled());
    }
    await release();
    if (width===768) await resume.click();
    await $('.wb-mark-results').waitFor();
    assert.match(await $('.wb-mark').textContent(),/2문제 중 1문제 정답/);
    assert.match(await $('.wb-mark-results').textContent(),/미채점/);
    assert.doesNotMatch(await $('.wb-mark-results').innerHTML(),/공란정답|<값>/);
    assert.ok((await $('.wb-mark-results').textContent()).includes(typed));
    await snapshot('result');
    const saved=await book();
    assert.equal(saved[0].version,original[0].version+1);
    assert.equal(saved[0].history.at(-1).mine,'4');
    assert.equal(saved[1].version,original[1].version+1);
    assert.equal(saved[1].history.at(-1).mine,typed);
    assert.deepEqual(saved.slice(2),original.slice(2));
    await $('[data-mark-retry]').click();
    assert.match(await $('.wb-problem').textContent(),/두 수 사이/);
    assert.match(await $('.wb-section-title').textContent(),/남은 문제 1개/);
    await switchPage();
    await $('[data-scope]').selectOption('list');
    await open.click();
    assert.equal(await $('.wb-mark-picks').last().locator('button').count(),2);
    await field.fill('수정 보존');
    await page.evaluate(()=>{
      const items=JSON.parse(localStorage.getItem('md.workbook'));
      items[0].memo='다른 창의 기록';
      localStorage.setItem('md.workbook',JSON.stringify(items));
    });
    await submit.click();
    await yes.click();
    await $('.wb-mark .wb-error').waitFor();
    assert.match(await $('.wb-mark .wb-error').textContent(),/다른 창/);
    assert.equal(await field.inputValue(),'수정 보존');
    assert.equal((await book())[0].memo,'다른 창의 기록');
    await $('[data-mark-clear]').click();
    await no.click();
    assert.equal(await field.inputValue(),'수정 보존');
    await $('[data-mark-clear]').click();
    await yes.click();
    assert.equal(await field.inputValue(),'');
    assert.ok(await submit.isDisabled());
    await switchPage(true);
    await open.click();
    await field.fill('계정 바뀌기 전');
    const prior=await book();
    await hold();
    await submit.click();
    await yes.click();
    await page.evaluate(()=>{
      localStorage.setItem('md.owner','new-owner');
      window.dispatchEvent(new StorageEvent('storage',{key:'md.owner',oldValue:null,newValue:'new-owner'}));
    });
    await release();
    await page.evaluate(()=>navigator.locks.request('md-workbook',()=>true));
    assert.equal(await $('.wb-mark').count(),0);
    assert.deepEqual(await book(),prior);
    await switchPage();
    await open.click();
    assert.equal(await field.inputValue(),'');
    await field.fill('숨긴정답');
    await page.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if (key!=='md.workbook') return write.call(this,key,value);
        Storage.prototype.setItem=write;
        throw new DOMException('Storage full','QuotaExceededError');
      };
    });
    await submit.click();
    await yes.click();
    await $('.wb-mark .wb-error').waitFor();
    assert.match(await $('.wb-mark .wb-error').textContent(),/저장 공간/);
    assert.equal(await field.inputValue(),'숨긴정답');
    assert.deepEqual(await book(),prior);
    await submit.click();
    await yes.click();
    await $('.wb-mark-results').waitFor();
    assert.match(await $('.wb-mark').textContent(),/1문제 중 1문제 정답/);
    assert.equal(await $('[data-mark-retry]').count(),0);
    await $('[data-mark-list]').click();
    await $('[data-retest]').click();
    await open.click();
    await field.fill('초기화');
    await page.evaluate(()=>window.dispatchEvent(new Event('md-wipe')));
    assert.equal(await $('.wb-mark').count(),0);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log('종이 재시험 입력·저장·오답 재시도·계정 보호 통과',width,colorScheme);
  }
} finally { await browser.close(); }
