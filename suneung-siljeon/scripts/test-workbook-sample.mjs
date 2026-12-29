// 가입 없는 체험의 원본을 내 문제집에서도 비용 없이 연습할 수 있어야 한다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { printedVariant, printedAnswer, samplePDF } from '../public/js/lib/workbook-sample.js';
import { practiceItems } from '../public/js/lib/practice-items.js';

const heightOfPreview=width=>width===320?730:800;
const root=fileURLToPath(new URL('../public/',import.meta.url));
const handout=await readFile(path.join(root,samplePDF));
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
  for (const width of [320,1280]) {
    const c=await browser.newContext({viewport:{width,height:800},colorScheme:width===320?'dark':'light',
      reducedMotion:'reduce',serviceWorkers:'block'});
    const page=await c.newPage(),errors=[],transfers=[];
    const q=selector=>page.locator(selector);
    const click=selector=>q(selector).click();
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')||'[]'));
    const check=async n=>{
      const title=await q('.wb-prompt').innerText();
      assert.ok(title.includes(practiceItems[n-1].prompt),title);
      assert.equal(await q('.ai-transfer').count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    };
    const respond=async (ans,right=true)=>{
      if(await q('.wb-short').count())await q('.wb-short input').fill(ans);
      else await q('.wb-choices input[value="'+ans+'"]').check();
      await click('.wb-problem form button[type=submit]');
      await q('.wb-feedback').waitFor();
      assert.equal(await q('.wb-feedback.wb-correct').count(),Number(right),ans);
    };
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>errors.push(e.name));
    await page.route('**/*',r=>{
      const req=r.request(),url=new URL(req.url());
      if(req.method()==='HEAD'&&url.origin==='http://localhost'&&url.pathname==='/api/ai')
        return r.fulfill({status:204,headers:{'X-MD-AI':'openai-v1'}});
      if(req.method()!=='GET'||url.pathname.startsWith('/api/')){
        transfers.push(req.method());
        return r.abort();
      }
      if(url.origin!=='http://localhost')return r.abort();
      if(url.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
      return file.startsWith(root)?r.fulfill({path:file}).catch(()=>r.abort()):r.abort();
    });
    await page.addInitScript(()=>{
      localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');
    });
    await page.goto('http://localhost/#workbook');
    const upload=async buffer=>q('[name=paper]').setInputFiles({name:'공통수학.pdf',mimeType:'application/pdf',buffer});
    // 파일명과 보이는 내용이 같아도 바이트가 다르면 일반 문제지로 취급한다.
    await upload(Buffer.concat([handout,Buffer.from('\n% second version\n')]));
    await q('[data-pdf-read]:visible').waitFor();
    assert.equal(await q('[data-print-start]').isVisible(),false);
    await click('[data-reset]');
    if(width===320)await upload(handout);
    else await click('[data-sample]');
    await q('[data-print-start]:visible').waitFor();
    assert.equal(await q('[data-pdf-read]').isVisible(),false);
    assert.match(await q('[data-budget]').textContent(),/파일을 전송하지/);
    assert.deepEqual(await state(),[]);
    const start=await q('[data-print-start]').boundingBox();
    assert.ok(start.y+start.height<=heightOfPreview(width),JSON.stringify(start));
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'sample-'+width+'.png')});
    await click('[data-print-start]');
    await check(1);
    const first=await state();
    assert.equal(first.length,6);
    assert.ok(first.every(x=>x.explanation&&x.paper.pages===2));
    assert.equal(printedVariant({...first[0],answer:'2'}),null);
    assert.equal(printedAnswer({...first[4],prompt:'코드'},null,'017'),'017');
    await respond('1',false);
    await click('[data-help]');
    assert.match(await q('.wb-explanation').innerText(),/나머지정리/);
    await click('.wb-notes summary');
    await q('[name=memo]').fill('나머지를 대입한다.');
    await click('[data-memo]');
    await click('[data-variant]');
    await respond('3');
    await click('[data-next]');
    for(const [i,a] of ['3','2','5','017','007'].entries()){
      await check(i+2);
      await respond(a);
      await click('[data-next]');
    }
    await check(1);
    await respond('1',false);
    await click('[data-variant]');
    await respond('3');
    await click('[data-next]');
    await check(1);
    await respond('4');
    await click('[data-next]');
    await q('.wb-end').waitFor();
    const finished=await state(),original=finished.find(x=>x.paper?.n===1);
    assert.equal(finished.length,7);
    assert.deepEqual(original.history.map(x=>x.ok),[false,false,true]);
    assert.equal(original.memo,'나머지를 대입한다.');
    assert.equal(finished.find(x=>x.paper?.n===5).history[0].mine,'017');
    assert.equal(finished.find(x=>x.parentId===original.id).tries,2);
    await page.reload();
    await click('[data-new]');
    await click('[data-sample]');
    await q('[data-print-start]:visible').waitFor();
    assert.match(await q('[data-print-start]').innerText(),/다시 풀기/);
    await click('[data-print-start]');
    await check(1);
    assert.deepEqual(await state(),finished);
    assert.deepEqual(transfers,[]);
    assert.deepEqual(errors,[]);
    await c.close();
  }
  console.log('WORKBOOK SAMPLE OK · 실제 원본 · 변형 재사용 · 선행 0 · 메모 유지 · API 요청 없음');
}finally{await browser.close();}
