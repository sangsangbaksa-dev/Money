// 예시 반의 개인 복습지 전용 진입과 인쇄를 외부 요청 없이 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const example = '/js/lib/clip-example.js', handout = '/handouts/english-review.pdf';
const seats = [[1, [18]], [2, [13, 18]], [3, [8]], [4, [8, 13, 18]], [6, [8, 13, 18]], [8, [13, 18]]];
const expected = seats.map(([seat, numbers]) => ({ seat, numbers }));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(7500);
  const requests = [], errors = [];
  let fake = false, failPdf = false, count = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (u.origin !== base || route.request().method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (u.pathname === example || u.pathname === handout) requests.push(u.pathname);
    if (u.pathname === handout && failPdf) return route.fulfill({ status: 404, body: '자료 없음' });
    if (u.pathname === example && fake) return route.fulfill({ contentType: 'text/javascript', body:
      'export async function openPacketExample(rows, current){window.calls.push(rows);window.valid=current;' +
      'if(window.calls.length===1 && window.failing)throw Error("표시금지");' +
      'await new Promise(done=>window.finish=done);return ()=>window.closedCount++}' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => {
    window.calls = []; window.closedCount = 0; window.printed = 0;
    window.print = () => { window.printed++; };
  });
  const panel = page.locator('#acdemo-packet'), button = page.locator('#acdemo-packet-open');
  const start = async (what = 'packet') => {
    requests.length = 0;
    await page.goto(base + '/?demo=' + what + '&visit=' + (++count) + '#acdemo');
    await page.waitForSelector('#acdemo');
    if (what === 'packet') await button.waitFor();
    assert.deepEqual(requests, []);
  };
  const status = panel.locator('[role=status]');
  const session = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  await start();
  const before = await session();
  assert.ok(await page.locator('#acdemo > #acdemo-packet:first-child').isVisible());
  assert.equal(await button.innerText(), '개인 복습지 미리보기');
  assert.match(await panel.innerText(), /7명 제출.*6명 배부/);
  assert.match(await panel.innerText(), /모두 정답 1명.*미제출 1명/);
  assert.deepEqual(await panel.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href'))),
    [handout, '/packets.html']);
  assert.equal(await panel.getByRole('link', { name:'우리 반 자료로 만들기' }).count(), 1);
  assert.equal(await page.locator('#acrd[open],#acdemo-key[open],#clip-sheet').count(), 0);
  const order = () => panel.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    [+row.cells[0].innerText, row.cells[2].innerText.match(/\d+/g).map(Number)]));
  assert.deepEqual(await order(), seats);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll(':not(.vh)')]
        .filter(x => x.clientWidth > 2 && (x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > innerWidth + 1))
        .map(x => x.id || x.tagName)), [], width + 'px');
      assert.ok(await button.evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
    }
  }
  assert.deepEqual(requests, [], '버튼을 누르기 전에는 원문과 편집기를 요청하지 않습니다.');
  failPdf = true;
  await button.click();
  await status.getByText(/다시 시도/).waitFor();
  assert.deepEqual(requests, [example, handout]);
  failPdf = false;
  await button.evaluate(el => { el.click(); el.click(); });
  await page.waitForSelector('#clip-kind');
  assert.deepEqual(requests, [example, handout, handout]);
  assert.equal(await page.inputValue('#clip-kind'), 'personal');
  assert.equal(await page.inputValue('#clip-scope'), 'batch');
  assert.equal(await page.evaluate(() => window.printed), 0);
  await page.click('#clip-print');
  await page.emulateMedia({ media: 'print' });
  assert.equal(await panel.isVisible(), false);
  const paper = page.locator('#clip-print-root');
  const lines = await paper.locator('.clip-print-page').evaluateAll(pages => pages.map(el => [
    Number(el.querySelector('.clip-print-seat').innerText.match(/\d+/)[0]),
    Array.from(el.querySelectorAll('.clip-print-number b'), b => Number(b.innerText.match(/\d+/)[0])),
  ]));
  assert.deepEqual(lines, seats);
  assert.doesNotMatch(await paper.innerText(), /김민준|박지호|최하은|이서연|강지민|한예린|점수|정답|성적/);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.click('#clip-close');
  await page.click('#clip-end');
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.ok(await button.evaluate(el => el === document.activeElement));
  assert.equal(await session(), before);
  await page.click('#acdemo-key summary');
  await page.check('#acdemo-key input[value="2"]');
  await page.click('#acdemo-apply');
  await page.waitForSelector('#acdemo-retake');
  assert.equal(await panel.count(), 0, '정답을 바꾼 뒤에는 이전 복습지를 보이지 않습니다.');
  await start('retake');
  assert.ok(await page.isVisible('#acrd[open]'));
  assert.equal(await panel.count(), 0);
  for (const screen of ['parent', 'book']) {
    await start();
    await page.click('[data-demotab=' + screen + ']');
    await page.click('[data-demotab=book]');
    assert.equal(await panel.count(), 0);
    assert.deepEqual(requests, []);
  }

  // 응답 지연, 화면/계정 전환, 오류 문구는 편집기 대역으로 재현합니다.
  fake = true;
  for (const change of ['닫기', '이동', '계정', '삭제', '뒤로', '교체']) {
    await start();
    await page.evaluate(() => { window.failing = true; });
    await button.click();
    await status.getByText(/다시 시도/).waitFor();
    assert.doesNotMatch(await status.innerText(), /표시금지/);
    await button.evaluate(el => { el.click(); el.click(); });
    await page.waitForFunction(() => !!window.finish);
    assert.deepEqual(await page.evaluate(() => window.calls), [expected, expected]);
    assert.equal(await button.getAttribute('aria-busy'), 'true');
    assert.ok(await page.evaluate(() => window.valid()));
    if (change === '닫기') {
      await page.evaluate(() => window.finish());
      await page.waitForFunction(() => !document.querySelector('#acdemo-packet-open').hasAttribute('aria-busy'));
    }
    if (change === '이동' || change === '닫기') await page.click('[data-demotab=parent]');
    if (change === '교체') await page.evaluate(() => document.getElementById('app').replaceChildren());
    if (change === '뒤로') await page.evaluate(() => window.dispatchEvent(new Event('popstate')));
    if (change === '계정' || change === '삭제')
      await page.evaluate(e => window.dispatchEvent(new Event(e)), change === '계정' ? 'md-user' : 'md-wipe');
    assert.equal(await page.evaluate(() => window.valid()), false, change);
    await page.evaluate(() => window.finish());
    await page.waitForFunction(() => window.closedCount === 1);
    assert.equal(await panel.count(), 0);
    assert.deepEqual(requests, [example]);
  }

  // 가상 반의 제출 수가 달라도 같은 계산을 사용합니다. 클릭 뒤 답이 변한 초안은 쓰지 않습니다.
  await start();
  await page.click('[data-demotab=book]');
  await page.evaluate(async () => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { mountDemoPacket } = await import('/js/views/academy-demo-packet.js');
    const demo = demoClass(), source = demo.data.exams[0];
    const set = demo.data.results[source.id];
    delete set[demo.roster[3].id];
    window.entry = set[demo.roster[0].id];
    mountDemoPacket(document.getElementById('acdemo'), demo, demo.data);
  });
  assert.match(await panel.innerText(), /6명 제출.*5명 배부/);
  assert.deepEqual(await order(), seats.filter(([seat]) => seat !== 4));
  await button.click();
  await page.waitForFunction(() => !!window.finish);
  assert.ok(await page.evaluate(() => window.valid()));
  await page.evaluate(() => { window.entry.answers[17] = 0; });
  assert.equal(await page.evaluate(() => window.valid()), false);
  await page.evaluate(() => window.finish());
  await page.waitForFunction(() => window.closedCount === 1);
  assert.equal(await panel.count(), 0);
  assert.deepEqual(errors, []);
  console.log('개인 복습지 체험 · 3주차 제출과 배부, 첫 진입 전용, 전환·중복·재시도, 320~1280px와 6명 인쇄 분리 통과');
} finally { await browser.close(); }
