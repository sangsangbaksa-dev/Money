// node scripts/verify-student-portable.mjs 시연파일.html
// 생성기와 분리해 단일 배포 파일만 연다. 인터넷, 기기 저장소, 제출과 외부 앱은 쓰지 않는다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
if (process.argv.length !== 3 || path.extname(process.argv[2]).toLowerCase() !== '.html') {
  throw new Error('node scripts/verify-student-portable.mjs 시연파일.html');
}
const url = pathToFileURL(path.resolve(process.argv[2])).href;
const html = (await readFile(new URL(url), 'utf8')).replace(/\r\n?/g, '\n');
const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/i)?.[1];
assert.ok(csp, '단일 파일 CSP 누락');
const policies = csp.split(';').map(s => s.trim());
for (const key of ['default-src', 'base-uri', 'connect-src', 'form-action']) assert.ok(policies.includes(key + " 'none'"));
for (const tag of ['style', 'script']) {
  const parts = [...html.matchAll(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>', 'g'))];
  assert.equal(parts.length, 1, tag);
  const digest = createHash('sha256').update(parts[0][1]).digest('base64');
  assert.ok(policies.includes(tag + "-src 'sha256-" + digest + "'"), tag + ' 내용이 CSP와 다름');
}
assert.doesNotMatch(html, /https?:|mailto:|sms:|<form\b|type="submit"|<iframe\b|data-app|가입|로그인|PDF|결제|광고|저장|localStorage|sessionStorage|indexedDB|serviceWorker|XMLHttpRequest|FormData|navigator\./i);
assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);

// 문항의 값은 별도로 검산한 답 번호와 정수. 보기 표기는 1부터 시작한다.
const answers = { original: [4, 3, 2, 5, 17, 7], change: [3, 3, 5, 2, 9, 12] };
async function isolated(browser, width, colorScheme) {
  const mobile = width < 700, issues = [];
  const ctx = await browser.newContext({
    viewport: { width, height: mobile ? 740 : 870 }, isMobile: mobile, hasTouch: mobile,
    colorScheme, reducedMotion: 'reduce', offline: true, serviceWorkers: 'block', acceptDownloads: false
  });
  ctx.on('request', req => {
    if (req.url() !== url || req.method() !== 'GET' || req.resourceType() !== 'document') issues.push('다른 자료 요청');
  });
  await ctx.route('**/*', route => {
    const req = route.request();
    return req.url() === url && req.resourceType() === 'document' && req.method() === 'GET' ? route.continue() : route.abort();
  });
  await ctx.routeWebSocket('**/*', socket => { issues.push('웹소켓'); return socket.close(); });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  ctx.on('page', popup => { issues.push('새 창'); void popup.close(); });
  page.on('pageerror', e => issues.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') issues.push('브라우저 오류 ' + msg.text().slice(0, 120)); });
  page.on('download', file => { issues.push('다운로드'); void file.cancel(); });
  page.on('dialog', dialog => { issues.push('외부 대화창'); void dialog.dismiss(); });
  await page.addInitScript(() => {
    const reject = () => { console.error('기기 저장 또는 외부 호출 시도'); throw Error('오프라인 전용'); };
    for (const [api, methods] of [[Storage, ['getItem', 'setItem', 'removeItem', 'clear']],
      [IDBFactory, ['open', 'deleteDatabase']], [CacheStorage, ['open', 'delete']],
      [HTMLFormElement, ['submit', 'requestSubmit']], [XMLHttpRequest, ['open']]]) {
      for (const name of methods) api.prototype[name] = reject;
    }
    for (const key of ['open', 'fetch', 'print']) window[key] = reject;
    for (const key of ['share', 'sendBeacon']) Object.defineProperty(navigator, key, { value: reject });
    Object.defineProperty(navigator, 'clipboard', { value: { readText: reject, writeText: reject } });
    document.addEventListener('securitypolicyviolation', () => console.error('CSP 위반'));
  });
  await page.goto(url);
  const clean = async () => {
    assert.equal(page.url(), url);
    const state = await page.evaluate(() => [
      localStorage.length, sessionStorage.length, performance.getEntriesByType('resource').length,
      document.querySelectorAll('a:not([href="#main"]),[src],form,iframe,object,link,input[type=file]').length
    ]);
    assert.deepEqual(state, [0, 0, 0, 0]);
    assert.deepEqual(await ctx.cookies(), []);
    assert.deepEqual(issues, []);
  };
  await clean();
  return { ctx, page, clean };
}

async function layout(page) {
  const issues = await page.evaluate(() => {
    const clipped = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) clipped.push('화면 가로 스크롤');
    for (const el of document.querySelectorAll('h1,h2,h3,p,button,.brand,.offline,aside,label,summary,dd,dt,article,svg,[data-result],[data-summary]')) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (b.left < -1 || b.right > innerWidth + 1 || (el.clientWidth && el.scrollWidth > el.clientWidth + 2)) {
        clipped.push(el.localName + '.' + el.getAttribute('class'));
      }
    }
    if (/\uFFFD|\$\$|\\(?:sqrt|frac|begin)/.test(document.body.innerText)) clipped.push('수식 표시');
    return clipped;
  });
  assert.deepEqual(issues, [], page.viewportSize().width + 'px 잘림 ' + issues.join(', '));
}
async function initial(page) {
  assert.match(await page.locator('header').innerText(), /오프라인 체험/);
  assert.match(await page.locator('.intro').innerText(), /사설 예시/);
  assert.match(await page.locator('.return').innerText(), /새로고침.*사라집니다/);
  assert.equal(await page.locator('#steps li').count(), 6);
  assert.equal(await page.locator('#progress').innerText(), '0 / 6문제 정답');
  assert.equal(await page.locator('[data-n="1"][data-mode=original]').count(), 1);
  assert.equal(await page.locator('input:checked,[data-summary],[data-result]:visible').count(), 0);
  await layout(page);
}

async function run(browser, width, colorScheme) {
  const { page, clean, ctx } = await isolated(browser, width, colorScheme);
  const keyboard = width >= 700;
  const use = async selector => {
    const target = page.locator(selector);
    if (keyboard) await target.press('Enter');
    else await target.tap();
  };
  let tries = 0, variants = 0, solved = 0;
  const retried = new Set();
  async function solve(n, right, mode = 'original') {
    const problem = page.locator('[data-problem]');
    assert.equal(await problem.getAttribute('data-n'), String(n));
    assert.equal(await problem.getAttribute('data-mode'), mode);
    const plot = problem.locator('svg[role=img]');
    assert.equal(await plot.isVisible(), n === 3 && mode === 'original');
    if (await plot.isVisible()) {
      assert.match(await plot.getAttribute('aria-label'), /−1.*5.*5/);
      // 3번의 실제 곡선이 두 근, y절편과 계산한 (3, 8)을 지나는지 좌표를 대조한다.
      const deviation = await plot.evaluate(svg => {
        const path = svg.querySelector('.curve');
        const points = [...svg.querySelectorAll('circle')].map(p => [p.cx.baseVal.value, p.cy.baseVal.value]);
        const [[left, axis], [origin, five], [right]] = points.sort((a, b) => a[0] - b[0]);
        points.push([origin + (right - left) / 2, axis - (axis - five) * 8 / 5]);
        return Math.max(...points.map(([x, y]) => {
          let lo = 0, hi = path.getTotalLength();
          for (let i = 0; i < 18; i++) {
            const mid = (lo + hi) / 2;
            if (path.getPointAtLength(mid).x < x) lo = mid; else hi = mid;
          }
          return Math.abs(path.getPointAtLength(hi).y - y);
        }));
      });
      assert.ok(deviation < 0.5, '3번 그래프와 문제의 좌표 불일치');
    }
    assert.equal(await page.locator('input[name=mine]').count(), n <= 4 ? 5 : 1);
    assert.equal(await page.locator('input:checked,[data-result]:visible,[data-change]').count(), 0);
    await layout(page);
    const correct = answers[mode][n - 1], pick = right ? correct : 1;
    if (n <= 4) {
      const option = page.locator('input[value="' + pick + '"]');
      if (keyboard) await option.press('Space');
      else await option.tap();
      assert.ok(await option.isChecked());
      await use('[data-mark]');
    } else {
      const input = page.locator('.short input');
      assert.equal(await input.inputValue(), '');
      if (n === 5) {
        await input.fill('1.5');
        await input.press('Enter');
        assert.ok(await page.locator('.notice').isVisible());
        assert.ok(await page.locator('[data-result]').isHidden());
      }
      await input.fill(right ? String(pick).padStart(3, '0') : '000');
      if (keyboard) await input.press('Enter');
      else await use('[data-mark]');
    }
    const result = page.locator('[data-result]');
    assert.equal(await result.locator('h3').innerText(), right ? '정답입니다.' : '오답입니다.');
    if (mode === 'change') variants++;
    else {
      tries++;
      if (right) solved++;
      else retried.add(n);
    }
    assert.equal(await page.locator('#steps li.done').count(), solved);
    assert.equal(await page.locator('#progress').innerText(), solved + ' / 6문제 정답');
    assert.equal(await page.locator('[data-change]').isVisible(), !right && mode === 'original');
    await use('details summary');
    const answer = n <= 4 ? '①②③④⑤'[correct - 1] : String(correct);
    assert.ok((await result.locator('strong').innerText()).startsWith('정답 ' + answer));
    assert.ok((await result.locator('p').last().innerText()).length > 6);
    await layout(page);
    await clean();
  }

  await initial(page);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), colorScheme);
  await use('[data-mark]');
  assert.ok(await page.locator('.notice').isVisible());
  await solve(1, width !== 320);
  if (width === 320) {
    await use('[data-change]');
    await solve(1, true, 'change');
    await use('[data-next]');
    await solve(1, false);
    await use('[data-next]');
    assert.equal(await page.locator('[data-problem]').getAttribute('data-n'), '2');
    assert.equal(await page.locator('#steps li.retry').count(), 1);
  }
  await page.reload();
  await initial(page);
  tries = variants = solved = 0;
  retried.clear();

  if (width === 320) {
    // 틀린 두 문항이 뒤로 돌아가고, 마지막 한 문항도 맞힐 때까지 계속 남는다.
    for (const [n, ok] of [[1,false],[2,true],[3,true],[4,true],[5,false],[6,true],[1,false],[5,true],[1,false],[1,true]]) {
      await solve(n, ok);
      await use('[data-next]');
    }
  } else {
    for (let n = 1; n <= 6; n++) {
      if (width === 390) {
        // 변형에서 틀려도 맞혀도 원문을 다시 맞히기 전에는 점수가 오르지 않는다.
        for (const ok of [false, true]) {
          await solve(n, false);
          await use('[data-change]');
          await solve(n, ok, 'change');
          await use('[data-next]');
        }
      }
      await solve(n, true);
      await use('[data-next]');
    }
  }
  const summary = page.locator('[data-summary]');
  assert.equal(solved, 6);
  assert.match(await summary.innerText(), /여섯 문제를 모두 맞혔습니다/);
  assert.ok((await summary.innerText()).includes('처음에 ' + (6 - retried.size) + '문제'));
  assert.deepEqual(await summary.locator('dd').allTextContents(), [tries + '회', variants + '회']);
  assert.equal(await summary.locator('li').count(), retried.size);
  assert.equal(await summary.locator('a,button').count(), 1);
  await layout(page);
  await clean();
  await use('[data-restart]');
  await initial(page);
  // 아직 채점하지 않은 선택도 브라우저가 새로고침 후 복원하지 않는다.
  await page.locator('input[name=mine]').first().check();
  assert.equal(await page.locator('input:checked').count(), 1);
  await page.reload();
  await initial(page);
  await clean();
  await ctx.close();
  console.log(width + 'px ' + colorScheme + ' · 원문 ' + tries + '회, 변형 ' + variants + '회, 결과·초기화 통과');
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  await run(browser, 320, 'light');
  await run(browser, 390, 'dark');
  await run(browser, 1280, 'light');
  console.log('공통수학 단일 파일 · CSP, 외부 요청 0건, 추가 파일 0건, 기기 저장 0건 통과');
} finally { await browser.close(); }
