// 실제 전송 전 안내를 연다. 외부 연결은 차단하고 로컬 요청의 종류와 본문 유무만 대조한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/',import.meta.url));
const browser = await chromium.launch({args:['--mute-audio']});
try {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width:320,height:690},reducedMotion:'reduce'});
  let mode='off', refused=false;
  const posts=[], checks=[], errors=[];
  await ctx.route('**/*', r => {
    const req=r.request(), u=new URL(req.url());
    if (u.origin!=='http://localhost') return r.abort();
    if (u.pathname==='/api/ai') {
      if (req.method()==='HEAD') {
        checks.push([req.postData(),req.headers().authorization]);
        return r.fulfill({status:204,headers:{'X-MD-AI':mode}});
      }
      posts.push([req.headers()['x-md-ai'], req.postDataJSON().kind]);
      if (refused) return r.fulfill({status:428,json:{reason:'consent'}});
      return r.fulfill({json:{text:'가상 학습 내용'}});
    }
    if(u.pathname==='/js/config.js')return r.fulfill({ contentType:'text/javascript',body:'export const CONFIG={}' });
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.abort()):r.abort();
  });
  const p=await ctx.newPage();
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('md.seenWelcome','true'));
  await p.goto('http://localhost/#home');
  await p.waitForSelector('body[data-view] #app > *');
  const send = (question='가상 질문') => p.evaluate(async question=>{
    const {askAI} = await import('/js/services/ai.js');
    window.reply=askAI('ask',{question});
  }, question);
  const wait=()=>p.evaluate(()=>window.reply);
  await send();
  assert.equal(await wait(), null);
  mode='academy';
  await send();
  assert.equal(await wait(), null);
  mode='openai-v1';
  await send();
  const notice=p.locator('.ai-transfer');
  await notice.waitFor();
  assert.equal(posts.length,0);
  assert.equal(await notice.locator('[data-send]').isDisabled(),true);
  assert.equal(await p.evaluate(()=>document.activeElement.hasAttribute('data-cancel')),true);
  await p.keyboard.press('Escape');
  assert.equal(await wait(),null);
  await send();
  await notice.locator('[data-cancel]').click();
  assert.equal(await wait(),null);
  await send();
  await notice.waitFor();
  await p.evaluate(()=>dispatchEvent(new Event('md-user')));
  assert.equal(await wait(),null);
  assert.equal(posts.length,0);
  assert.equal(await notice.count(),0);
  await send();
  assert.equal(await notice.locator('details').evaluate(el=>el.open),true);
  for (const text of [/받는 곳: OpenAI OpCo, LLC/,/이용할 권한이 있는 자료만/]) assert.match(await notice.innerText(),text);
  for (const width of [320,360,768,1280]) for (const colorScheme of ['light','dark']) {
    await p.setViewportSize({width,height:width===768?380:740});
    await p.emulateMedia({colorScheme});
    assert.ok(await notice.locator('.dlgbox').evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().bottom<=innerHeight));
  }
  // 작은 휴대폰에서도 창 안을 밀어 취소와 보내기 단추까지 갈 수 있습니다.
  await p.setViewportSize({width:320,height:568});
  for (const button of ['[data-cancel]','[data-send]']) {
    await notice.locator(button).scrollIntoViewIfNeeded();
    assert.ok(await notice.locator(button).evaluate(el=>{const r=el.getBoundingClientRect(),b=el.closest('.dlgbox').getBoundingClientRect();return r.top>=b.top&&r.bottom<=b.bottom+1&&b.bottom<=innerHeight;}),button);
  }
  await notice.locator('input').check();
  await notice.locator('[data-send]').click();
  assert.equal((await wait()).text,'가상 학습 내용');
  assert.deepEqual(posts,[['openai-v1','ask']]);
  assert.ok(checks.every(([body,auth])=>body==null&&auth==null));
  await send();
  assert.equal((await wait()).text,'가상 학습 내용');
  assert.equal(posts.length,1);
  assert.equal(await notice.count(),0);
  refused=true;
  await send('동의 만료 확인');
  await notice.locator('input').check();
  await notice.locator('[data-send]').click();
  assert.equal(await wait(),null);
  assert.equal(await p.locator('.mkthink:not(.out)').count(),0);
  assert.equal(posts.length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS 실제 전송 안내, 미연결·취소·계정 전환·1회 동의·저장한 답·좁은 창');
} finally { await browser.close(); }
