// 직접 지정한 번호와 연결된 원문을 따로 열어, 확인한 문제만 편집 목록에 남는지 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const sample = await readFile(path.join(pub, 'handouts/math-practice.pdf'));
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();

async function check(width, colorScheme) {
  const ctx = await browser.newContext({ locale:'ko-KR', serviceWorkers:'block', colorScheme,
    viewport: { width, height:794 }, hasTouch: width < 500 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(11000);
  const errors = [], base = 'http://localhost', at = id => page.locator('#clip-' + id);
  const choose = n => page.locator('#clip-proof input[type=checkbox][value="' + n + '"]');
  const form = () => page.waitForFunction(() => {
    const e = document.getElementById('clip-edit');
    return e && !e.hidden && !e.inert;
  });
  const open = () => page.locator('#ws-file').setInputFiles({ name:'가상반.pdf',mimeType:'application/pdf',buffer:sample });
  const saved = () => page.evaluate(() => [localStorage.length, sessionStorage.length, window.live.size]);
  const fit = async () => {
    const bad = await page.evaluate(() => [...document.querySelectorAll('html,#clip-sheet,#clip-proof,#clip-edit,.clip-work,#clip-batch,#clip-map,#clip-map button,#clip-zoom')]
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.tagName));
    assert.deepEqual(bad, []);
  };
  page.on('pageerror', err => errors.push(err.message));
  let releaseProof;
  const pause = new Promise(resolve => { releaseProof = resolve; });
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'blob:' && u.origin === base && req.resourceType() === 'image' && req.method() === 'GET') return route.continue();
    const allowed = /^\/(?:worksheet\.html|icons\/logo\.svg|intro\/[\w.-]+|css\/clip-[a-z]+\.css|js\/lib\/clip-[a-z-]+\.js|vendor\/pdfjs\/[\w./-]+|handouts\/math-practice\.pdf)$/;
    const target = path.resolve(pub, '.' + u.pathname);
    if (u.origin === base && allowed.test(u.pathname) && target.startsWith(pub) && !u.search &&
        req.method() === 'GET' && !req.postData()) {
      if (u.pathname.endsWith('/clip-proof.js')) await pause;
      return route.fulfill({ path: target, ...(target.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) });
    }
    errors.push('허용되지 않은 요청');
    return route.abort();
  });
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL), release = URL.revokeObjectURL.bind(URL);
    window.live = new Set();
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob.type === 'image/jpeg') window.live.add(url);
      return url;
    };
    URL.revokeObjectURL = url => { window.live.delete(url); release(url); };
  });
  try {
    await page.goto(base + '/worksheet.html'); await page.locator('#ws-example:enabled').waitFor();
    await open(); await form(); await at('whole').click(); await at('add').click();
    await page.locator('.clip-row').waitFor();
    assert.deepEqual(await saved(), [0, 0, 1]);
    const prior = await page.locator('.clip-row img').getAttribute('src');
    await page.locator('#clip-batch summary').click();
    if (width === 320) {
      await page.locator('#clip-map summary').click();
      for (const w of [180, 280, 768, 320]) {
        await page.setViewportSize({ width:w, height:794 });
        await fit();
      }
      await page.locator('#clip-map summary').click();
    }
    await at('numbers').fill('1,2'); await at('many').click(); await form();
    assert.match(await at('many-status').textContent(), /이미 담은/);
    await at('numbers').fill('5' + ' '.repeat(179) + '2');
    await at('many').click(); await form();
    assert.match(await at('many-status').textContent(), /180/);
    assert.equal((await at('numbers').inputValue()).at(-1), '2');
    const column = '5\n2\n4\n88';
    await at('numbers').fill(column);
    const pending = page.waitForRequest(r => r.url().endsWith('/clip-proof.js'));
    await at('many').click(); await pending;
    await at('stop').click(); await form();
    assert.equal(await at('numbers').inputValue(), column);
    assert.deepEqual(await saved(), [0, 0, 1]);
    releaseProof();
    await at('many').click();
    await choose(5).waitFor({ state:'attached' }); await fit();
    assert.equal(await at('proof-add').isDisabled(), true);
    assert.ok((await at('proof').innerText()).includes('88'));
    assert.equal(await choose(88).count(), 0);
    await page.keyboard.press('Escape'); await form();
    assert.equal(await page.locator('.clip-row img').getAttribute('src'), prior);
    assert.deepEqual(await saved(), [0, 0, 1]);
    await at('many').click(); await choose(5).waitFor({ state:'attached' });
    await choose(5).check(); await choose(2).check();
    await at('close').click(); await at('stay').click();
    assert.ok(await choose(5).isChecked());
    await at('proof-add').click(); await form();
    await fit();
    assert.deepEqual(await page.locator('.clip-row span').allTextContents(), ['1번 · 1쪽', '5번 · 2쪽', '2번 · 1쪽']);
    assert.equal(await page.locator('.clip-row img').first().getAttribute('src'), prior);
    assert.deepEqual(await saved(), [0, 0, 3]);
    assert.equal(await at('numbers').inputValue(), '4, 88');
    assert.match(await at('many-status').innerText(), /담지 않은 번호/);
    await at('close').click(); await at('end').click();
    assert.deepEqual(await saved(), [0, 0, 0]);

    await page.locator('#ws-example').click(); await form(); await at('many').click();
    await choose(5).waitFor({ state:'attached' });
    await choose(5).check(); await at('proof-add').click(); await form();
    assert.equal(await at('review').isDisabled(), true);
    assert.equal(await at('question').inputValue(), '2');
    await at('outline').waitFor(); await at('add').click(); await at('review:enabled').waitFor();
    assert.deepEqual(await page.locator('.clip-row span').allTextContents(), ['2번 · 1쪽', '5번 · 2쪽']);
    await at('review').click(); await at('print:enabled').waitFor();
    assert.equal(await page.locator('.clip-print-status').innerText(), 'A4 · 2문제 · 1쪽');
    await page.evaluate(() => dispatchEvent(new Event('md-user')));
    assert.deepEqual(await saved(), [0, 0, 0]);

    await page.locator('#ws-example').click(); await form(); await at('many').click();
    await choose(5).waitFor({ state:'attached' });
    await page.evaluate(() => dispatchEvent(new Event('md-wipe')));
    assert.deepEqual(await saved(), [0, 0, 0]);
    assert.equal(await at('sheet').count(), 0); assert.deepEqual(errors, []);
    console.log('여러 번호 찾기, 부분 선택, 앞선 문항과 순서 보존, 종료 정리', engine, width);
  } finally { releaseProof(); await ctx.close(); }
}
try {
  for (const [w, mode] of [[320,'dark'],[1280,'light']]) await check(w, mode);
} finally { await browser.close(); }
