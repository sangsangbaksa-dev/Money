// 가상 편집기에서 예상 범위의 직접 확인, 순서와 객체 보존, 확대 및 주소 수명을 검사한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
async function check(width, theme, app) {
  const touch = width <= 480, errors = [];
  const context = await browser.newContext({ viewport: { width, height:760 }, locale:'ko-KR', colorScheme:theme,
    reducedMotion:'reduce', hasTouch:touch, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    const styles = [...(app ? ['styles.css', 'css/theme.css', 'css/academy.css'] : ['intro/page.css','intro/worksheet.css']),
      'css/clip-sheet.css', 'css/clip-print.css'];
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.protocol === 'blob:' && request.resourceType() === 'image') return route.continue();
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body class="clip-active"><div id="app"></div><dialog id="clip-sheet">'
          + '<div class="clip-stack"><header class="clip-head"><h2>오답 시험지 만들기</h2><button id="clip-close" class="clip-link">닫기</button></header>'
          + '<section id="clip-proof"></section></div></dialog></body></html>' });
        if (url.pathname === '/js/lib/clip-proof.js' || styles.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('예상하지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { showProposals } = await import('/js/lib/clip-proof.js');
      const host = document.getElementById('clip-proof'), dialog = host.closest('dialog');
      dialog.showModal();
      const make = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      const live = new Set(), duplicate = [];
      let failAt = 0;
      URL.createObjectURL = value => {
        if (failAt && live.size === failAt) throw Error('URL test');
        const result = make(value);
        live.add(result);
        return result;
      };
      URL.revokeObjectURL = url => { if (!live.delete(url)) duplicate.push(true); revoke(url); };
      window.usage = () => [live.size, duplicate.length, localStorage.length, sessionStorage.length];
      const makePicture = (number, page, width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
        ctx.font = '29px sans-serif'; ctx.fillStyle = '#131923';
        ctx.fillText(number + '. 다음 문장에서 주어를 찾으시오.', 14, 43);
        ctx.fillText('The map on the desk is mine.', 17, 94);
        ctx.fillText('① map      ② desk      ③ mine', 18, 146);
        const data = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
        const blob = new Blob([Uint8Array.from(atob(data), ch => ch.charCodeAt(0))], { type:'image/jpeg' });
        return Object.freeze({ number, page, rect:{ left:0, top:0, right:1, bottom:1 }, image:{ width,height,blob },
          name:'PRIVATE', grade:'점수 99점', answer:'정답 1번', url:'https://fixture.invalid/test.png' });
      };
      const rows = [makePicture(5, 2, 690, 214), makePicture(2, 1, 810, 420), makePicture(4, 2, 480, 1290)];
      window.openProof = (type = 'normal') => {
        const batch = [...rows];
        if (type === 'broken') batch[0] = { ...rows[0], image:{ width:100, height:100, blob:new Blob(['test'], { type:'image/jpeg' }) } };
        if (type === 'duplicate') batch.push(rows[0]);
        if (type === 'many') {
          batch.length = 0;
          for (let n = 0; n < 25; n++) batch.push({ ...rows[0], number:9999 - n, page:12345 });
        }
        window.rows = batch;
        window.calls = [];
        window.retry = false;
        window.dispose = showProposals(host, { batch:Object.freeze(batch), skipped:type === 'normal' ? [88, 19] : [], limited:type === 'normal' }, {
          accept(selection) {
            window.calls.push(selection.map(item => batch.indexOf(item)));
            if (!window.retry) window.dispose();
          },
          back() { window.calls.push('back'); window.dispose(); }
        });
      };
      window.creationFailure = () => {
        failAt = 2;
        try { window.openProof(); }
        catch { return true; }
        finally { failAt = 0; }
        return false;
      };
    });
    const choose = n => page.locator('#clip-proof input[value="' + n + '"]');
    const zoom = page.locator('#clip-proof .cp-zoom').first();
    const region = page.locator('#clip-proof .cp-window').first();
    const add = page.locator('#clip-proof-add'), back = page.locator('#clip-proof-back');
    const action = el => touch ? el.tap() : el.click();
    const usage = () => page.evaluate(() => window.usage());
    const seen = () => page.evaluate(() => window.calls);
    const open = async type => {
      await page.evaluate(type => window.openProof(type), type);
      await page.waitForSelector('#clip-proof input:enabled');
    };
    const fits = async () => {
      const bad = await page.evaluate(() => [...document.querySelectorAll('html,#clip-proof,#clip-sheet,.cp-row,.cp-actions,.cp-check')]
        .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.className));
      assert.deepEqual(bad, [], width + 'px 가로 넘침');
    };
    await open();
    const proof = page.locator('#clip-proof');
    await fits();
    assert.deepEqual(await usage(), [3,0,0,0]);
    assert.deepEqual(await proof.locator('input').evaluateAll(list => list.map(el => el.value)), ['5','2','4']);
    assert.equal(await proof.locator('input:checked').count(), 0);
    assert.equal(await add.isDisabled(), true);
    assert.match(await proof.innerText(), /번호와 지문, 그림, 보기.*이름이나 정답.*잘린 문제.*직접 골라/);
    assert.match(await proof.innerText(), /현재 쪽.*\s+직접 선택할 문제.*88번, 19번/);
    assert.doesNotMatch(await proof.innerHTML(), /PRIVATE|점수|정답\s*1번|fixture\.invalid|https?:\/\/fixture/);
    assert.equal(await proof.locator('a, form, canvas, input:not([type=checkbox])').count(), 0);
    assert.equal(await proof.locator('img[src^="blob:"]').count(), 3);
    await add.evaluate(el => el.click());
    assert.deepEqual(await seen(), []);

    if (touch) {
      await action(zoom);
      await action(page.getByText('확인', { exact:true }).first());
    } else {
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H3');
      await page.keyboard.press('Tab');
      assert.equal(await zoom.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      assert.equal(await region.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector('.cp-window').scrollLeft > 0);
      await page.keyboard.press('Tab');
      assert.equal(await choose(5).evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Space');
    }
    assert.equal(await choose(5).isChecked(), true);
    assert.equal(await add.textContent(), '확인한 1문제 담기');
    assert.equal(await zoom.getAttribute('aria-expanded'), 'true');
    assert.equal(await region.evaluate(el => el.scrollWidth > el.clientWidth), true);
    await fits();
    await action(zoom);
    assert.equal(await region.evaluate(el => el.scrollLeft), 0);
    assert.equal(await zoom.getAttribute('aria-expanded'), 'false');
    assert.equal(await choose(5).isChecked(), true);
    await action(choose(4));
    await action(choose(2));
    await action(choose(5));
    assert.equal(await add.textContent(), '확인한 2문제 담기');
    await page.evaluate(() => {
      window.stale = [...document.querySelectorAll('#clip-proof button')];
      window.retry = true;
    });
    await action(add);
    assert.deepEqual(await seen(), [[1,2]], '클릭 순서와 무관하게 원래 배열 순서·동일 객체 전달');
    assert.deepEqual(await usage(), [3,0,0,0], '담지 못한 경우 다시 선택 가능');
    await page.evaluate(() => { window.retry = false; });
    await action(choose(4));
    await action(add);
    assert.deepEqual(await seen(), [[1,2],[1]]);
    assert.deepEqual(await usage(), [0,0,0,0]);
    assert.equal(await proof.locator('img').count(), 0);
    await page.evaluate(() => { window.stale.forEach(button => button.click()); window.dispose(); });
    assert.deepEqual(await seen(), [[1,2],[1]]);

    await open('broken');
    await proof.locator('.cp-error').waitFor();
    assert.equal(await choose(5).isDisabled(), true);
    assert.equal(await choose(5).isChecked(), false);
    assert.deepEqual(await usage(), [2,0,0,0]);
    await action(choose(2));
    await action(back);
    assert.deepEqual(await seen(), ['back']);
    assert.deepEqual(await usage(), [0,0,0,0]);
    assert.equal(await page.evaluate(() => window.creationFailure()), true);
    assert.deepEqual(await usage(), [0,0,0,0], '도중에 주소를 만들지 못해도 앞선 주소 해제');
    assert.equal(await page.evaluate(() => {
      try { window.openProof('duplicate'); return false; } catch { return true; }
    }), true);
    assert.deepEqual(await usage(), [0,0,0,0]);

    // 이전 검토가 닫히고 다음 검토가 바로 열려도 뒤늦은 정리는 새 화면을 지우지 않는다.
    await page.evaluate(() => {
      window.openProof('normal');
      const old = window.dispose;
      window.openProof('many');
      old();
      document.documentElement.style.fontSize = '28px';
    });
    await page.waitForSelector('#clip-proof input[value="9975"]:enabled');
    assert.deepEqual(await usage(), [25,0,0,0]);
    assert.doesNotMatch(await proof.innerText(), /직접 선택할 문제|현재 쪽/);
    await fits();
    await action(choose(9975));
    assert.equal(await add.textContent(), '확인한 1문제 담기');
    await action(back);
    assert.deepEqual(await seen(), ['back']);
    assert.deepEqual(await usage(), [0,0,0,0]);
    await page.evaluate(() => { window.openProof(); window.dispose(); window.dispose(); });
    assert.deepEqual(await usage(), [0,0,0,0]);
    assert.deepEqual(errors, []);
    console.log('예상 범위 검토 · 직접 확인, 확대, 부분 선택, 재시도, 정리 통과', engine, width, theme);
  } finally { await context.close(); }
}
try {
  for (const [width, theme, app] of [[320,'dark',false],[390,'light',true],[768,'dark',true],[1280,'light',false]]) {
    await check(width, theme, app);
  }
} finally { await browser.close(); }
