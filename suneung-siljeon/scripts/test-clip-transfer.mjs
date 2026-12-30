// 서로 다른 시험과 겹치는 번호, 부분 실패, 중간 취소에서 작성하던 내용이 남는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost', pub = fileURLToPath(new URL('../public/', import.meta.url));
const pdf = await readFile(path.join(pub, 'handouts/math-practice.pdf'));
const browser = await chromium.launch();
const context = await browser.newContext({ locale: 'ko-KR', serviceWorkers: 'block' });
const page = await context.newPage();
page.setDefaultTimeout(12000);
const errors = [], click = s => page.locator(s).click();
page.on('pageerror', e => errors.push(e.message));
await context.route('**/*', route => {
  const req = route.request(), u = new URL(req.url());
  const local = /^\/(?:worksheet\.html|icons\/logo\.svg|intro\/[\w.-]+|css\/clip-[a-z]+\.css|js\/lib\/clip-[a-z-]+\.js|vendor\/pdfjs\/[\w./-]+|handouts\/math-practice\.pdf)$/;
  const target = path.resolve(pub, '.' + u.pathname);
  if (u.origin === base && local.test(u.pathname) && target.startsWith(pub) && !u.search && req.method() === 'GET' && !req.postData()) {
    return route.fulfill({ path: target });
  }
  errors.push('허용되지 않은 요청 ' + u.pathname);
  return route.abort();
});
const done = () => page.waitForFunction(() => {
  const edit = document.getElementById('clip-edit');
  return edit && !edit.hidden && !edit.inert;
});
const summary = () => page.locator('#clip-map-status').textContent();
const list = () => page.locator('.clip-row img').evaluateAll(els => els.map(e => e.src));
const open = async (buffer = pdf) => {
  await page.locator('#ws-file').setInputFiles({ name: '같은이름.pdf', mimeType: 'application/pdf', buffer });
  await done(); await click('#clip-map summary');
};
const close = async () => {
  await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
  assert.equal(await page.locator('#clip-sheet').count(), 0);
  assert.equal(await page.evaluate(() => window.live.size), 0);
};

try {
  await page.goto(base + '/worksheet.html');
  await page.locator('#ws-open:enabled').waitFor();
  await page.evaluate(async () => {
    const { makeClipMap } = await import('/js/lib/clip-map.js');
    const buf = await (await fetch('/handouts/math-practice.pdf')).arrayBuffer();
    const book = { numPages: 2, getData: () => new Uint8Array(buf) };
    const row = (number, page = 1, right = 0.44) => ({ number, page, rect: { left: 0.1, top: 0.16, right, bottom: 0.36 } });
    window.maps = {};
    for (const [key, rows] of Object.entries({
      all: [row(5, 2), row(5), row(3), row(2), row(2, 2)],
      partial: [row(8), row(5, 2)], failed: [row(6), row(7, 2, 0.101)],
      tooMany: Array.from({ length: 25 }, (_, i) => row(100 + i)),
      tooLong: Array.from({ length: 40 }, () => row(44))
    })) window.maps[key] = await makeClipMap(book, rows);
    window.maps.broken = new Blob(['가짜 파일']);
    window.live = new Set();
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      if (window.untilFail && !--window.untilFail) throw Error('합성 미리보기 오류');
      const url = create(blob);
      window.live.add(url);
      return url;
    };
    URL.revokeObjectURL = url => { window.live.delete(url); revoke(url); };
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(callback, ...options) {
      toBlob.call(this, blob => {
        if (window.hold) window.resume = () => { window.hold = false; callback(blob); };
        else callback(blob);
      }, ...options);
    };
  });
  const load = async (key, wait = true) => {
    await page.evaluate(key => {
      const file = document.getElementById('clip-map-file'), data = new DataTransfer();
      data.items.add(new File([window.maps[key]], '목록.json', { type: 'application/json' }));
      file.files = data.files;
      file.dispatchEvent(new Event('change'));
    }, key);
    if (wait) await done();
  };
  await open(Buffer.concat([pdf, Buffer.from('\n% different source\n')]));
  await load('all'); assert.match(await summary(), /다른 PDF/);
  assert.deepEqual(await list(), []);
  await close();

  // 직접 담은 번호와 최근에 뺀 번호는 실패하더라도 손실되지 않습니다.
  await open();
  for (const n of [2, 4]) {
    await page.locator('#clip-question').fill(String(n));
    await click('#clip-whole'); await click('#clip-add'); await done();
  }
  await page.locator('.clip-row button').last().click();
  const retained = await list();
  assert.equal(retained.length, 1);
  for (const key of ['broken', 'failed', 'tooMany', 'tooLong', 'partial']) {
    if (key === 'partial') await page.evaluate(() => { window.untilFail = 2; });
    await load(key);
    assert.ok(await page.locator('#clip-map-status[data-error]').count(), key);
    assert.deepEqual(await list(), retained, key);
    assert.equal(await page.evaluate(() => window.live.size), 2);
    assert.ok(await page.locator('#clip-restore').isVisible());
  }
  await page.evaluate(() => { window.hold = true; });
  await load('all', false);
  await page.waitForFunction(() => window.resume);
  await click('#clip-stop'); await done();
  await page.evaluate(() => window.resume());
  assert.deepEqual(await list(), retained);
  await click('#clip-restore'); assert.equal((await list()).length, 2);
  await load('all');
  assert.match(await summary(), /2문제를 담았/);
  assert.equal((await list())[0], retained[0]);
  assert.equal((await list()).length, 5);
  await load('all'); assert.match(await summary(), /모두 담겨/);
  await close();

  // 새 시험은 위치표와 순서가 달라도 현재 시험의 문항만 순서대로 가져옵니다.
  await click('#ws-example'); await done(); await click('#clip-map summary');
  await load('partial');
  assert.match(await summary(), /1문제를 담았/);
  assert.equal(await page.locator('#clip-question').inputValue(), '2');
  assert.ok(await page.locator('#clip-review').isDisabled());
  const kept = await list();
  await load('all');
  assert.match(await summary(), /1문제를 담았/);
  assert.equal((await list())[2], kept[0]);
  assert.deepEqual(await page.locator('.clip-row span').allTextContents(), ['2번 · 1쪽', '2번 · 2쪽 (2)', '5번 · 2쪽']);
  assert.ok(await page.locator('#clip-review').isEnabled());
  await close();

  await open();
  await page.evaluate(() => { window.hold = true; window.resume = null; });
  await load('all', false);
  await page.waitForFunction(() => window.resume);
  await close();
  await page.evaluate(() => window.resume());
  await open(); assert.deepEqual(await list(), []); await close();
  assert.deepEqual(await page.evaluate(() => [sessionStorage.length, localStorage.length]), [0, 0]);
  assert.deepEqual(errors, []);
  console.log('위치표 원본 확인, 범위와 순서, 부분 오류 복구, 취소, 계정 전환 통과');
} finally { await browser.close(); }
