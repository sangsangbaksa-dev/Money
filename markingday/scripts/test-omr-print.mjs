// 수학 단답형 하단의 작은 안내까지 A4 한 장에 인쇄되는지 실제 PDF로 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../public/', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
try {
  const p = await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}}), errors=[];
  p.on('pageerror', e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
    if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
  });
  await p.addInitScript(()=>{window.printCalls=0;window.print=()=>window.printCalls++;});
  await p.goto('http://localhost/#print');await p.waitForSelector('#print-year');
  // 비동기 인쇄 미리보기가 열린 동안 다른 과목을 눌러도 원본 양식을 바꾸지 않습니다.
  await p.click('[data-pk="mathSample"]');const before=await p.locator('#printsheet').innerHTML();
  await p.click('[data-pk="kor"]');assert.equal(await p.evaluate(()=>window.printCalls),1);
  assert.equal(await p.locator('#printsheet').innerHTML(),before);
  await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
  let count=0;
  for (const sys of ['y27','y28']) {
    await p.selectOption('#print-year',sys);
    assert.equal(await p.locator('[data-pk="mathSample"]').isVisible(),sys==='y28');
    for (const key of ['kor','math','eng','hist','tam1','tam2','lang2','n25','n30',...(sys==='y28'?['mathSample']:[])]) {
      await p.locator('[data-pk="'+key+'"]').click();
      await p.emulateMedia({media:'print'});
      const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});
      const pages=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
      assert.equal(pages,1,`${sys}/${key}: A4 한 장이 아닌 ${pages}장`);
      const info=await p.evaluate(async ({sys,key})=>{
        const {subjectSpec,naesinSpec}=await import('/js/domain/data.js');
        const spec=key[0]==='n'?naesinSpec({q:+key.slice(1),subject:'내신'}):subjectSpec(sys,key==='mathSample'?'math':key,key==='mathSample'?'sample28':'practice');
        const sheet=document.querySelector('#printsheet .sheet');
        return {q:spec.q, actual:[...sheet.querySelectorAll('.r>.n,.sqh>.n')].map(x=>+x.textContent).sort((a,b)=>a-b),ids:sheet.querySelectorAll('[data-id-text]').length};
      },{sys,key});
      assert.deepEqual(info.actual,Array.from({length:info.q},(_,i)=>i+1),`${sys}/${key}: 문항 빠짐`);
      if(key[0]!=='n')assert.equal(info.ids,8);
      await p.emulateMedia({media:'screen'});await p.evaluate(()=>dispatchEvent(new Event('afterprint')));count++;
    }
  }
  // 시간 배분 인쇄표 역시 미리보기가 닫힐 때까지 유지하고 다음 요청을 허용합니다.
  await p.evaluate(()=>location.hash='ex-pace');await p.waitForSelector('#exp-print');
  await p.click('#exp-print');await p.waitForTimeout(1650);
  assert.ok(await p.evaluate(()=>document.body.classList.contains('ex-printing')),'시간 배분 미리보기를 1.5초 만에 지움');
  const pace=await p.locator('#exp-print-area').innerHTML(),calls=await p.evaluate(()=>window.printCalls);
  await p.fill('#exp-name','새 계획 이름');await p.click('#exp-print');
  assert.equal(await p.locator('#exp-print-area').innerHTML(),pace);assert.equal(await p.evaluate(()=>window.printCalls),calls);
  await p.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await p.evaluate(()=>document.body.classList.contains('ex-printing')),false);
  await p.click('#exp-print');assert.equal(await p.evaluate(()=>window.printCalls),calls+1);
  await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
  assert.deepEqual(errors,[]);
  console.log(`OMR PRINT OK: ${count} actual one-page A4 PDFs`);
} finally {await browser.close();}
