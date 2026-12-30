// node suneung-siljeon/scripts/test-paper-trial-example.mjs
// 가입 전 PDF 연습. 앱에 포함된 수학 예시만 열고 외부 요청은 차단합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost', entry = origin + '/paper-trial.html';
const shots = process.env.SS_SHOT_PATH;
if (shots) await mkdir(shots, { recursive: true });

const browser = await chromium.launch();
const errors = [];
try {
  for (const [width,colorScheme] of [[320,'light'],[360,'dark'],[768,'dark'],[1280,'light']]) {
    const p = await browser.newPage({ colorScheme, viewport:{width,height:800}, serviceWorkers:'block', offline:true });
    p.setDefaultTimeout(9000);
    const $ = s => p.locator(s);
    const bubble = (i,n) => $('fieldset').nth(i).locator('label').nth(n-1).click();
    const go = () => $('#answers .primary').click();
    const shot = async tag => {
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),true);
      if (shots) await p.screenshot({path:path.join(shots,'example-' + tag + '-' + width + '.png'),fullPage:true});
    };
    const requests = [];
    let respond = 'ok';
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(() => {
      window.access = [];
      for (const key of ['localStorage','sessionStorage','indexedDB','caches'])
        Object.defineProperty(window, key, { get() { window.access.push(key); throw Error(key); } });
    });
    await p.route('**/*', r => {
      const req = r.request(), u = new URL(req.url()), file = path.resolve(dir,'.' + u.pathname);
      if (u.origin !== origin || req.method() !== 'GET' || req.postData() || u.search ||
          !file.startsWith(dir) || !/^\/(paper-trial\.html|intro\/(?:paper-trial[\w.-]*|practice-items\.js)|js\/(?:domain\/data|lib\/practice-items)\.js|icons\/logo\.svg|vendor\/pdfjs\/[\w./-]+|handouts\/math-practice\.pdf)$/.test(u.pathname)) {
        errors.push('허용하지 않은 요청 ' + u.pathname);
        return r.abort();
      }
      requests.push(u.pathname);
      if (u.pathname.endsWith('.pdf')) {
        if (respond === 'bad') return r.fulfill({contentType:'application/pdf',body:'%PDF-corrupt'});
        if (respond === 'cancel') return;
      }
      return r.fulfill({path:file});
    });
    await p.goto(entry);
    assert.ok(!requests.some(s => /vendor|\.pdf$|practice-items/.test(s)));
    await $('.source summary').click();
    const help = $('.source a');
    assert.equal(new URL(await help.getAttribute('href')).hostname,'jinhak.jje.go.kr');
    assert.equal(await help.getAttribute('rel'),'noopener noreferrer');
    await shot('start');
    await $('.source summary').click();
    if (width === 320) {
      respond = 'cancel';
      await $('#example').click();
      await $('#cancel').click();
      assert.ok(await $('#start').isVisible());
      respond = 'bad';
      await $('#example').click();
      await p.waitForSelector('#notice:not([hidden]) #cancel[hidden]',{state:'attached'});
      assert.match(await $('#message').innerText(), /예시/);
      assert.ok(await $('#choose').isEnabled());
      respond = 'ok';
    }
    await $('#example').click();
    await $('#answers fieldset').first().waitFor();
    assert.deepEqual(await $('legend').allTextContents(),['1번','2번','3번']);
    assert.equal(await $('.solutions,.option,.short,.back').count(),0);
    assert.ok(await $('#jump').isHidden());
    assert.equal(await $('p.prompt').first().isVisible(),width < 836);
    await shot('paper');
    await bubble(0,1);
    await $('.read-along').click();
    assert.equal(await $('p.prompt').first().isVisible(),width >= 836);
    assert.equal(await $('input:checked').inputValue(),'1');
    await $('.read-along').click();
    assert.deepEqual(await $('fieldset').first().locator('small').allTextContents(),['2','3','4','5','6']);
    await bubble(1,3); await bubble(2,2);
    await go();
    assert.equal(await $('.miss').count(),1);
    assert.equal(await $('[data-edit]').count(),0);
    assert.equal(await $('#practice-subject').inputValue(),'math');
    assert.equal(await $('.practice a').getAttribute('href'),'./?practice=math&omr=pdf#setup');
    await $('.solutions summary').click();
    assert.match(await $('.solutions').innerText(), /나머지정리/);
    await shot('key');
    await $('[data-retry]').click();
    assert.deepEqual(await $('legend').allTextContents(),['1번']);
    assert.equal(await $('input:checked,.solutions').count(),0);
    await bubble(0,4); await go();
    assert.equal(await $('.ok').count(),3);
    assert.equal(await $('#review li').innerText(),'1번');
    p.once('dialog', d => d.accept());
    await $('[data-again]').click();
    await $('.short').first().waitFor();
    assert.deepEqual(await $('legend').allTextContents(),['4번','5번','6번']);
    await bubble(0,5);
    await $('.short').nth(0).fill('17');
    await $('.short').nth(1).fill('7');
    await go();
    assert.equal(await $('.ok').count(),3);
    await shot('last');
    p.once('dialog',d => d.accept());
    await p.setInputFiles('#file',path.join(dir,'handouts','math-practice.pdf'));
    await $('.numbers').waitFor();
    assert.equal(await $('#step').innerText(),'문항 번호 선택');
    assert.equal(await $('.solutions,.miss,.ok').count(),0);
    assert.ok(await $('#jump').isVisible());
    await $('.numbers input').first().fill('1');
    await go();
    await bubble(0,4);
    await go();
    assert.equal(await $('#step').innerText(),'정답 입력');
    assert.deepEqual(await p.evaluate(() => window.access),[]);
    await p.context().close();
  }
  assert.deepEqual(errors,[]);
  console.log('OK 자체 예시 6문항·풀이·오답 재시험·취소·오류·같은 개인 파일 수동 채점');
} finally {
  await browser.close();
}
