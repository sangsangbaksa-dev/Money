// 브라우저와 API 본문 형식 모두 합성 자료로만 검증합니다. 원래 시험 기록은 참조하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const first={prompt:'f(x) = 3x − 2일 때 f(4)는?',choices:['7','8','10','11','12'],answer:'3',concept:'일차함수',uncertain:true};
const second={prompt:'2 + 4의 값은?',choices:[],answer:'6',concept:'덧셈',uncertain:false};
const variant={prompt:'g(x) = 2x + 3일 때 g(5)의 값은?',choices:['8','9','11','13','15'],answer:'4',concept:'일차함수'};
const data={
  readset:{questions:[first,second],truncated:true},
  tutor:{explanation:'x에 4를 넣으면 3 × 4 − 2 = 10입니다.',concept:'일차함수'},
  variant:{question:variant,explanation:'2 × 5 + 3 = 13입니다.'},
};
const browser=await chromium.launch({args:['--mute-audio']});
try {
  for (const [width,colorScheme] of [[360,'light'],[1280,'dark']]) {
    const context=await browser.newContext({viewport:{width,height:795},colorScheme,reducedMotion:'reduce',serviceWorkers:'block'});
    const requests=[],errors=[];
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>errors.push(e.message));
    await context.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());
      if(u.origin!=='http://localhost')return r.abort();
      if(u.pathname==='/api/ai'){
        if(req.method()==='HEAD')return r.fulfill({status:204,headers:{'X-MD-AI':'openai-v1'}});
        const {kind,payload}=req.postDataJSON();
        requests.push([kind,payload,req.headers()['x-md-ai']]);
        return r.fulfill({json:data[kind]});
      }
      if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();
    });
    await page.addInitScript(()=>{
      localStorage.setItem('md.seenWelcome','true');
      localStorage.setItem('md.mig','1');
    });
    const $=s=>page.locator(s);
    const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')||'[]'));
    const snap=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name);
      if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'study-'+name+'-'+width+'.png')});
    };
    const approve=async()=>{
      await $('.ai-transfer input').check();
      await $('.ai-transfer [data-send]').click();
      await $('.ai-transfer').waitFor({state:'detached'});
    };
    const mark=async value=>{
      const opt=$('.wb-choices input[value="'+value+'"]');
      if(await opt.count())await opt.check();
      else await $('.wb-short input').fill(value);
      await $('.wb-problem form button[type=submit]').click();
      await $('.wb-feedback').waitFor();
    };
    const next=async()=>{await $('[data-next]').click();await $('.wb-prompt').waitFor();};
    await page.goto('http://localhost/#home');
    await $('.wb-entry').click();
    await $('[data-single]').click();
    await $('.wb-add').waitFor();
    await snap('new');
    const old=await page.evaluate(()=>[localStorage.getItem('md.notes'),localStorage.getItem('md.records')]);
    await $('input[name=subject]').fill('수학');
    const file={name:'synthetic.png',mimeType:'image/png',buffer:await page.screenshot({clip:{x:0,y:0,width:48,height:48}})};
    await $('.wb-file input').setInputFiles(file);
    await $('[data-read]').click();
    await $('.ai-transfer [data-cancel]').click();
    assert.equal(requests.length,0);
    assert.equal((await book()).length,0);
    assert.equal(await $('.wb-file input').evaluate(e=>e.files.length),1);
    await $('[data-read]').click();
    await approve();
    await $('.wb-fields').first().waitFor();
    assert.equal(await $('.wb-fields').count(),2);
    assert.equal(requests[0][1].files[0].mime,'image/jpeg');
    assert.ok(!JSON.stringify(requests[0]).includes('synthetic.png'));
    assert.equal(await $('.wb-caution').count(),2);
    await snap('review');
    await $('.wb-fields input[name=answer]').last().fill('');
    await $('.wb-save [type=submit]').click();
    assert.match(await $('.wb-error').textContent(),/정답/);
    await $('.wb-fields input[name=answer]').last().fill('6');
    await $('.wb-save [type=submit]').click();
    await $('.wb-prompt').waitFor();
    await snap('solve');
    assert.equal((await book()).length,2);
    assert.ok(!JSON.stringify(await book()).includes('JVBER'));
    assert.equal(await $('.wb-choices label').count(),5);
    await mark('1');
    await snap('wrong');
    assert.equal((await book())[0].misses,1);
    await $('[data-help]').click();
    await approve();
    await $('.wb-explanation').waitFor();
    assert.equal(await $('.wb-explanation').textContent(),data.tutor.explanation);
    await $('.wb-notes summary').click();
    await $('.wb-notes textarea').fill('식을 먼저 쓰자.');
    await $('[data-memo]').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.workbook'))[0].memo==='식을 먼저 쓰자.');
    await $('[data-variant]').click();
    await approve();
    await page.waitForFunction(()=>document.querySelector('.wb-prompt')?.textContent.includes('g(x)'));
    await mark('4');
    const after=await book();
    assert.equal(after.length,3);
    assert.equal(after[0].parentId,after[1].id);
    assert.equal(after[1].history.at(-1).ok,false);
    assert.equal(after[0].history.at(-1).ok,true);
    await next();
    assert.equal(await $('.wb-prompt').textContent(),second.prompt);
    await mark('6');
    await next();
    assert.equal(await $('.wb-prompt').textContent(),first.prompt);
    await mark('2');await next();await mark('1');
    assert.equal((await book())[1].misses,3);
    await page.reload();
    await $('[data-filter=wrong]').click();
    assert.equal(await $('.wb-list>li[data-id]').count(),1);
    await snap('retry');
    await $('.wb-open').click();
    await mark('3');
    const repaired=(await book())[1];
    assert.equal(repaired.stage,1);
    assert.equal(repaired.tries,4);
    assert.equal(repaired.misses,3);
    assert.equal(repaired.memo,'식을 먼저 쓰자.');
    assert.ok(repaired.due>repaired.history.at(-1).day);
    await $('[data-next]').click();
    await $('.wb-end [data-list]').click();
    await snap('summary');
    assert.equal(await $('[data-filter=wrong]').textContent(),'오답 0');
    assert.deepEqual(requests.map(([kind])=>kind),['readset','tutor','variant']);
    assert.ok(requests.every(([,,proof])=>proof==='openai-v1'));
    for(const [,p] of requests.slice(1))assert.ok(!p.files&&!p.image&&!JSON.stringify(p).includes('JVBER'));
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('md.notes'),localStorage.getItem('md.records')]),old);
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS 문제 읽기·동의·편집·오답 3회·풀이·변형·재개·채점·복습');
} finally { await browser.close(); }
