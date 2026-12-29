// 별도 계정·카드·외부 연결 없이 첫 주문부터 취소와 복구까지.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { startLab } from '../payment/toss-lab/server.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
const folder=process.env.SUNEUNG_QA_OUTPUT;
try {
  for(const width of [320,390,1280]) {
    const ctx=await browser.newContext({viewport:{width,height:width===320?640:865},serviceWorkers:'block'});
    const page=await ctx.newPage(), errors=[];
    page.setDefaultTimeout(7500);
    const app=await startLab();
    try {
      const { origin }=app;
      assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
      await ctx.route('**/*',route=>{
        if(new URL(route.request().url()).origin!==origin) {
          errors.push('외부 요청');
          return route.abort();
        }
        return route.continue();
      });
      page.on('pageerror',()=>errors.push('브라우저 오류'));
      page.on('response',r=>{if(r.status()>=400)errors.push(r.status());});
      const click=name=>page.getByRole('button',{name,exact:true}).click();
      const check=async(title,file)=>{
        await page.getByRole('heading',{name:title,exact:true}).waitFor();
        assert.equal(await page.locator('#amount').innerText(),'1,000원');
        assert.equal(await page.locator('input,iframe,script[src^="http"]').count(),0);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
        assert.ok(await page.locator('button').evaluateAll(items=>items.every(b=>b.getBoundingClientRect().height>=44)));
        if(folder&&file)await page.screenshot({path:join(folder,'lab-'+file+'-'+width+'.png'),fullPage:true});
      };
      await page.goto(origin);
      await check('주문 내용을 확인하세요','start');
      await click('모의 인증하기');
      await check('인증이 끝났습니다','review');
      await click('여기서 그만두기');
      await check('주문을 닫았습니다');
      await click('다시 연습하기');
      await click('모의 인증하기');
      await click('모의 승인하기');
      await check('승인을 확인했습니다','done');
      await click('전액 취소하기');
      await click('돌아가기');
      await check('승인을 확인했습니다');
      await click('전액 취소하기');
      await click('전액 취소 요청');
      await check('전액 취소했습니다','cancel');
      await click('다시 연습하기');
      await click('모의 인증하기');
      await click('승인 직후 연결 끊김 연습');
      await check('승인을 확인하지 못했습니다','lost');
      await page.reload();
      await check('승인을 확인하지 못했습니다');
      await click('처리 결과 조회');
      await check('승인을 확인했습니다');
      assert.deepEqual(errors,[]);
      assert.equal(await page.evaluate(()=>document.cookie.length+localStorage.length+sessionStorage.length),0);
      console.log('OK 로컬 결제 연습',width);
    } finally {
      await ctx.close();
      await app.close();
    }
  }
} finally { await browser.close(); }
