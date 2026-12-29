// 서버와 브라우저 둘 다 가상 결제창만 사용한다. 외부 SDK·결제 API·설정값 접근 없음.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startLab } from '../payment/toss-lab/server.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const clientKey = ['test','ck','simulated'].join('_');
const stub = {
  calls:[],
  async confirm(row) {
    this.calls.push(['confirm',row.amount]);
    assert.ok(row.idempotencyKey);
    return {status:'DONE',amount:row.amount};
  },
  async cancel(row) {
    this.calls.push(['cancel',row.amount]);
    assert.ok(row.idempotencyKey);
    return {status:'CANCELED',amount:row.amount};
  },
  async lookup() { throw new Error('lookup must not be needed'); }
};
await assert.rejects(startLab({clientKey:'unsupported',provider:stub}));
await assert.rejects(startLab({clientKey}));
await assert.rejects(startLab({provider:stub}));
const lab=await startLab({clientKey,provider:stub});
const origin=lab.origin;
const browser=await chromium.launch();
try {
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const errors=[], referrers=[];
  let sdk=0, callback=0;
  page.setDefaultTimeout(10000);
  page.on('pageerror',()=>errors.push('page'));
  await context.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url());
    if (u.origin===origin) {
      if(req.headers().referer)referrers.push(true);
      if(u.pathname.startsWith('/back/ok/'))callback++;
      return route.continue();
    }
    if (req.url()==='https://js.tosspayments.com/v2/standard') {
      sdk++;
      return route.fulfill({contentType:'text/javascript',body:`
        window.TossPayments=key=>({
          payment:({customerKey})=>({
            requestPayment(o){
              if(!key.startsWith('test_'+'ck_')||customerKey.length!==36||o.method!=='CARD'||
                o.orderId.length!==36||o.orderId===customerKey||o.amount.value!==1000||
                o.amount.currency!=='KRW'||o.windowTarget!=='self'||!o.orderName||
                !o.failUrl.startsWith(location.origin+'/back/fail/')||
                !o.successUrl.startsWith(location.origin+'/back/ok/'))throw new Error();
              const next=new URL(o.successUrl);
              next.searchParams.set('paymentKey','fixture-receipt');
              next.searchParams.set('amount',String(o.amount.value));
              next.searchParams.set('orderId',o.orderId);
              location.assign(next.href);
            }
          })
        });`});
    }
    errors.push('external');
    return route.abort();
  });
  await page.goto(origin);
  const button=name=>page.getByRole('button',{name,exact:true});
  const heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
  await heading('주문 내용을 확인하세요');
  assert.equal(sdk,0);
  const session=(await context.cookies(origin))[0];
  assert.ok(session.httpOnly && session.sameSite==='Lax');
  const second=await browser.newContext();
  assert.equal((await second.request.get(origin+'/order')).status(),403);
  await second.close();
  const api=context.request;
  const state=async()=> (await api.get(origin+'/order')).json();
  const before=await state();
  assert.equal(before.store,true);
  assert.deepEqual(Object.keys(before).sort(),['amount','pending','state','store','version']);
  const headers={origin,'x-md-lab':'1','content-type':'application/json'};
  const send=(action,version,add={},h=headers)=>api.post(origin+'/act',{headers:h,data:{action,version,...add}});
  assert.equal((await send('create',before.version,{},{})).status(),403);
  assert.equal((await send('create',before.version,{amount:99})).status(),400);
  assert.equal((await send('cancel',before.version)).status(),409);
  assert.equal((await state()).state,'start');
  await button('테스트 결제창 열기').click();
  await heading('인증이 끝났습니다');
  assert.equal(page.url(),origin+'/');
  assert.equal(sdk,1);
  assert.equal(callback,1);
  assert.deepEqual(stub.calls,[]);
  const review=await state();
  assert.equal(review.state,'review');
  assert.ok(!JSON.stringify(review).includes('fixture'));
  assert.equal((await send('confirm',before.version)).status(),409);
  assert.equal((await send('interrupt',review.version)).status(),409);
  await button('테스트 승인 요청').click();
  await heading('승인을 확인했습니다');
  assert.deepEqual(stub.calls,[['confirm',1000]]);
  await page.reload();
  await heading('승인을 확인했습니다');
  assert.equal(sdk,1);
  assert.equal((await send('confirm',review.version)).status(),409);
  await button('전액 취소하기').click();
  await button('전액 취소 요청').click();
  await heading('전액 취소했습니다');
  assert.deepEqual(stub.calls,[['confirm',1000],['cancel',1000]]);
  assert.deepEqual(errors,[]);
  assert.deepEqual(referrers,[]);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length+document.cookie.length),0);
  console.log('OK 브라우저 모의 결제창 → 복귀 → 승인 → 새로고침·중복 확인 → 전액 취소');
} finally {
  await browser.close();
  await lab.close();
}
