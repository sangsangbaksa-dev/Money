// 가입 없는 시험지 만들기. 번들 예제와 합성 자료만 열며 실제 네트워크를 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
assert.ok(['chromium', 'firefox', 'webkit'].includes(engine));
const driver = createRequire(import.meta.url)('playwright')[engine];
const base = 'http://localhost', pub = fileURLToPath(new URL('../public/', import.meta.url));
const math = await readFile(path.join(pub, 'handouts/math-practice.pdf'));
const browser = await driver.launch();
const name = '수업용-비공개.pdf';

async function worksheet(width, colorScheme) {
  const mobile = width < 900;
  const ctx = await browser.newContext({ viewport: { width, height: width === 320 ? 677 : 852 },
    locale: 'ko-KR', hasTouch: mobile, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(14500);
  const errors = [], requests = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await ctx.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    // WebKit은 원격 통신 없이 이 탭이 만든 임시 그림도 route에 전달합니다.
    if (u.protocol === 'blob:' && u.origin === base && req.resourceType() === 'image' && req.method() === 'GET') return route.continue();
    const allowed = /^\/(?:worksheet\.html|icons\/logo\.svg|intro\/(?:worksheet\.(?:js|css)|public-page\.js|page\.css)|css\/clip-(?:sheet|print)\.css|js\/lib\/clip-[a-z-]+\.js|vendor\/pdfjs\/[\w./-]+|handouts\/math-practice\.pdf)$/;
    const file = path.resolve(pub, '.' + u.pathname);
    if (u.origin !== base || !allowed.test(u.pathname) || !file.startsWith(pub) || req.method() !== 'GET' || req.postData() || u.search) {
      errors.push('허용되지 않은 요청 ' + u.pathname);
      return route.abort();
    }
    requests.push(u.pathname);
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    window.images = new Set();
    const make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      const url = make(blob);
      if (blob.type === 'image/jpeg') window.images.add(url);
      return url;
    };
    URL.revokeObjectURL = url => { window.images.delete(url); drop(url); };
    window.print = () => {
      const root = document.getElementById('clip-print-root');
      window.preview = { title: document.title, content: root?.textContent,
        labels: [...root.querySelectorAll('.clip-print-number')].map(item => item.textContent) };
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  const $ = selector => page.locator(selector), click = s => $(s).click();
  const fits = async () => {
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll('html,#main,#clip-sheet,#clip-edit,.clip-work,#clip-output')].filter(el =>
        el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.tagName));
    assert.deepEqual(overflow, [], width + 'px 가로 넘침');
  };
  const stored = () => page.evaluate(() => [localStorage.length, sessionStorage.length, window.images.size]);
  const compactDialog = async () => {
    const size = await $('#clip-sheet').evaluate(el => [
      el.getBoundingClientRect().height, el.querySelector('.clip-stack').getBoundingClientRect().height
    ]);
    assert.ok(size[0] <= size[1] + 4, '선택·닫기 창의 빈 공간 ' + width + 'px · ' + size);
    await fits();
  };
  const close = async () => {
    await click('#clip-close'); await compactDialog(); await click('#clip-stay');
    await page.keyboard.press('Escape'); await click('#clip-end');
    await $('#clip-sheet').waitFor({ state: 'detached' });
    assert.deepEqual(await stored(), [0, 0, 0]);
  };
  const upload = buffer => $('#ws-file').setInputFiles({ buffer, mimeType: 'application/pdf', name });
  const clips = n => page.waitForFunction(n => document.querySelectorAll('.clip-row').length === n, n);
  const sheet = n => page.waitForFunction(n => document.getElementById('clip-edit') && !document.getElementById('clip-edit').inert &&
    document.getElementById('clip-page-no').value === String(n), n);
  try {
    await page.goto(base + '/worksheet.html');
    await $('#ws-open:enabled').waitFor();
    await fits();
    assert.ok(!requests.some(p => /vendor|handouts|clip-locate|clip-print\.js/.test(p)));

    await page.evaluate(async () => {
      const { openClipSheet } = await import('/js/lib/clip-sheet.js');
      openClipSheet({ questions: [{ number: 2 }, { number: 5 }] });
    });
    await $('#clip-open').waitFor(); await compactDialog();
    await click('#clip-close'); await $('#clip-sheet').waitFor({ state: 'detached' });

    // 예시를 고르기 전에는 PDF 파일이나 판독기를 받지 않습니다.
    await click('#ws-example');
    await sheet(1);
    await $('#clip-outline').waitFor();
    assert.equal(await $('#clip-question').inputValue(), '2');
    assert.equal(await $('#clip-review').isDisabled(), true);
    await fits();
    await click('#clip-add'); await sheet(2);
    assert.equal(await $('#clip-question').inputValue(), '5');
    await $('#clip-outline').waitFor();
    await click('#clip-add'); await clips(2);
    await $('.clip-row button').first().click();
    assert.equal(await $('#clip-review').isDisabled(), true);
    await click('#clip-restore'); await fits();
    const verifyFile = width === 1280 || width === 320;
    let saved;
    if (verifyFile) {
      await click('#clip-map summary');
      await fits();
      const [file] = await Promise.all([page.waitForEvent('download'), click('#clip-map-save')]);
      assert.equal(file.suggestedFilename(), '수능실전-문제위치표.json');
      saved = await readFile(await file.path());
      const text = saved.toString('utf8');
      assert.doesNotMatch(text, /비공개|페이지|수능|\.pdf|data:|blob:|@/);
      assert.deepEqual(JSON.parse(text).rows.map(r => [r.number, r.page]), [[2, 1], [5, 2]]);
      await fits();
    }
    await click('#clip-review');
    await $('#clip-print:enabled').waitFor();
    await fits();
    await click('#clip-print');
    const preview = await page.evaluate(() => window.preview);
    assert.deepEqual(preview.labels, ['1번원문 2번답', '2번원문 5번답']);
    assert.doesNotMatch(preview.content, /정답|점수|비공개|성명/);
    await click('#clip-back'); await close();
    assert.equal(requests.filter(p => p.startsWith('/handouts/')).length, 1);

    if (verifyFile) {
      await upload(math); await sheet(1);
      await click('#clip-map summary');
      assert.ok(await $('#clip-map-save').isDisabled());
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('#clip-map-load')]);
      await chooser.setFiles({ buffer: saved, name: '내-위치표.json', mimeType: 'application/json' });
      await clips(2);
      assert.match(await $('#clip-map-status').textContent(), /2문제를 담았/);
      await fits();
      await click('#clip-review'); await $('#clip-print:enabled').waitFor();
      await click('#clip-print');
      assert.deepEqual(await page.evaluate(() => window.preview.labels), preview.labels);
      await close();
    }

    // 같은 PDF를 직접 선택했을 때에는 예시 답이나 번호가 따라오지 않습니다.
    await upload(math); await sheet(1);
    assert.equal(await $('#clip-question').inputValue(), '1');
    assert.equal(await $('#clip-outline').isVisible(), false);
    await $('#clip-question').fill('5'); await click('#clip-find'); await sheet(2);
    await $('#clip-outline').waitFor();
    await $('#clip-question').fill('8');
    assert.equal(await $('#clip-add').isDisabled(), true);
    await click('#clip-find'); await $('#clip-note').waitFor();
    assert.match(await $('#clip-note').textContent(), /직접|대각선/);
    await $('#clip-scroll').scrollIntoViewIfNeeded();
    await $('#clip-scroll').evaluate(el => { el.scrollTop = el.scrollLeft = 0; });
    const box = await $('#clip-zone').boundingBox();
    const end = Math.min(box.height * .29, 170);
    if (mobile) {
      for (const [x, y] of [[27, 28], [box.width - 34, end]]) await $('#clip-zone').tap({ position: { x, y } });
    } else {
      await page.mouse.move(box.x + 27, box.y + 28);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width - 34, box.y + end, { steps: 4 });
      await page.mouse.up();
    }
    await $('#clip-add:enabled').waitFor();
    await click('#clip-zoom');
    await click('#clip-add'); await clips(1);
    assert.match(await $('.clip-row').first().textContent(), /8번 · 2쪽/);
    await $('#clip-question').fill('8');
    await $('#clip-zone').focus();
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
    await click('#clip-add'); await clips(2);
    assert.equal(await $('#clip-count').textContent(), '담은 문제 1개');
    await click('#clip-review'); await $('#clip-print:enabled').waitFor();
    await click('#clip-print');
    assert.doesNotMatch(JSON.stringify(await page.evaluate(() => window.preview)), /비공개|수업용|성적표|정답/);
    await close();
    assert.equal(requests.filter(p => p.startsWith('/handouts/')).length, 1);
    assert.equal(page.url(), base + '/worksheet.html');

    if (!mobile) {
      await upload(Buffer.from('not a PDF'));
      await $('#clip-note').waitFor();
      assert.match(await $('#clip-note').textContent(), /PDF/);
      await $('#clip-file').setInputFiles({ name, mimeType: 'application/pdf', buffer: math });
      await sheet(1);
      await $('#clip-page-no').fill('88'); await click('#clip-go');
      assert.equal(await $('#clip-page-no').inputValue(), '1');
      await click('#clip-whole'); await click('#clip-add'); await clips(1);
      await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
      assert.equal(await $('#clip-sheet').count(), 0);
      assert.deepEqual(await stored(), [0, 0, 0]);
      const blocked = await page.evaluate(async () => {
        const { openClipSheet } = await import('/js/lib/clip-sheet.js');
        return [[], [0], [1, 1], ['2'], [-1], [10000], Array.from({ length: 26 }, (_, i) => i + 1)].map(group => {
          try { openClipSheet({ mode: 'class', questions: group.map(number => ({ number })) })(); return false; }
          catch { return true; }
        });
      });
      assert.ok(blocked.every(Boolean));
    }
    if (!mobile && engine === 'chromium') {
      // 번호를 찾는 중 수동 선택·닫기가 겹쳐도 PDF.js 스트림을 먼저 파괴하지 않습니다.
      await page.evaluate(async () => {
        const { openClipSheet } = await import('/js/lib/clip-sheet.js');
        const buf = await (await fetch('handouts/math-practice.pdf')).arrayBuffer();
        const wait = t => new Promise(r => setTimeout(r, t));
        for (let i = 0; i < 10; i++) {
          const closeEditor = openClipSheet({ paper: { kind: 'pdf', buf }, questions: [{ number: 2, page: 1 }] });
          for (let j = 0; j < 400 && document.getElementById('clip-edit').hidden; j++) await wait(5);
          if (document.getElementById('clip-edit').hidden) throw Error('예시 문제지가 열리지 않았습니다');
          if (!(i % 2)) document.getElementById('clip-whole').click();
          if (!(i % 3)) document.getElementById('clip-find').click();
          await wait(i);
          closeEditor(); closeEditor();
        }
        await wait(120);
      });
      assert.equal(await $('#clip-sheet').count(), 0);
      assert.deepEqual(await stored(), [0, 0, 0]);
    }
    assert.deepEqual(errors, []);
    console.log('오답 시험지', width, colorScheme, '원문 범위, 미리보기, 메모리 정리, 외부 요청 없음');
  } finally { await ctx.close(); }
}
try {
  for (const [w, mode] of [[360, 'light'], [1280, 'light'], [320, 'dark'], [768, 'dark']]) await worksheet(w, mode);
} finally { await browser.close(); }
console.log('WORKSHEET OK', engine);
