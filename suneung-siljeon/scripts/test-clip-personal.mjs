// 잘라 둔 영역을 공유하되 배부 번호별로 출력되는 문항·쪽과 공통 재시험지를 분리한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline:true, serviceWorkers:'block', reducedMotion:'reduce' });
  const errors = [];
  page.setDefaultTimeout(6500);
  page.on('pageerror', e => errors.push(e.message));
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== 'GET') {
      errors.push('외부 요청'); return route.abort();
    }
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
      '<!doctype html><html lang="ko"><head><title>PRIVATE</title><meta charset="utf-8">'
      + ['styles.css', 'css/theme.css', 'css/academy.css', 'css/clip-sheet.css', 'css/clip-print.css']
        .map(s => '<link rel="stylesheet" href="' + s + '">').join('') + '</head>'
      + '<body class="clip-active"><div id="app">PRIVATE 가상 명단 / 정답 / 성적</div>'
      + '<dialog id="clip-sheet"><div class="clip-stack"><header class="clip-head"><h2>원문으로 재시험지 만들기</h2>'
      + '<button id="clip-close">닫기</button></header><section id="clip-output"><button id="clip-back">문제 다시 고르기</button>'
      + '<div id="clip-preview"></div></section></div></dialog></body></html>' });
    if (!/^\/(styles\.css|css\/[\w-]+\.css|js\/lib\/clip-[\w-]+\.js|vendor\/pdfjs\/[\w.-]+\.mjs)$/.test(url.pathname)) return route.abort();
    return route.fulfill({ path:path.join(pub, url.pathname) });
  });
  await page.goto(base);
  const rows = [1, 7, 13, 29, 48, 61, 72, 84, 92, 108, 123, 5000].map((seat, i) =>
    ({ seat, numbers:i === 0 ? [27, 8, 16] : i === 2 ? [32] : i % 2 ? [8] : [16] }));
  await page.evaluate(async () => {
    const { composeCuts } = await import('/js/lib/clip-print.js');
    document.querySelector('dialog').showModal();
    const host = document.querySelector('#clip-preview');
    window.calls = 0;
    window.print = () => { window.calls++; };
    window.active = true;
    const cuts = [];
    for (const [number, width, height] of [[27, 600, 396], [8, 600, 190], [8, 600, 190], [16, 600, 396], [32, 760, 2400]]) {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
      ctx.font = '22px sans-serif'; ctx.fillStyle = '#12151d';
      for (let y = 36; y < height; y += 40) ctx.fillText('다음 글을 읽고 물음에 답하시오.', 8, y);
      const data = canvas.toDataURL('image/jpeg').split(',')[1];
      const blob = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type:'image/jpeg' });
      cuts.push({ number, page:1, width, height, url:URL.createObjectURL(blob) });
    }
    window.mount = ({ personal, mode }) => {
      window.closePreview = composeCuts(host, cuts, { mode, personal, current:() => window.active });
    };
    window.end = () => { window.closePreview(); cuts.forEach(c => URL.revokeObjectURL(c.url)); };
  });
  const ready = () => page.waitForSelector('#clip-print:enabled');
  const mount = async (personal, mode = 'class') => {
    await page.evaluate(o => window.mount(o), { personal, mode });
    await ready();
  };
  const choose = async (id, value) => {
    await page.selectOption('#clip-' + id, String(value));
    await ready();
  };
  const stock = page.locator('#clip-kind'), range = page.locator('#clip-range');
  const print = page.locator('#clip-print'), summary = page.locator('.clip-print-status');
  const restored = async () => {
    assert.equal(await page.title(), 'PRIVATE');
    assert.equal(await page.locator('body.clip-printing,#clip-print-root').count(), 0);
    assert.equal(await print.isEnabled(), true);
  };
  const inspect = async () => {
    await print.click();
    const result = await page.locator('#clip-print-root .clip-print-page').evaluateAll(pages => pages.map(p => ({
      seat:p.querySelector('.clip-print-seat')?.firstChild.textContent,
      numbers:[...p.querySelectorAll('.clip-print-number b')].map(el => el.textContent),
      pictures:[...p.querySelectorAll('img')].map(img => img.alt),
      lines:p.querySelectorAll('.clip-print-answer').length,
    })));
    assert.ok(result.length);
    assert.equal(await stock.isDisabled(), true);
    return result;
  };
  const cancel = async () => {
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await restored();
  };
  const pdf = async () => {
    const bytes = await page.pdf({ preferCSSPageSize:true, printBackground:true });
    await restored();
    return page.evaluate(async raw => {
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const doc = lib.getDocument({ data:Uint8Array.from(atob(raw), c => c.charCodeAt(0)) });
      const book = await doc.promise, output = [];
      try {
        for (let i = 1; i <= book.numPages; i++) {
          const sheet = await book.getPage(i);
          const { width, height } = sheet.getViewport({ scale:1 });
          if (Math.abs(width - 595) > 2 || Math.abs(height - 842) > 2) throw Error('A4 크기');
          output.push((await sheet.getTextContent()).items.map(item => item.str).join('').replace(/\s+/g, ''));
        }
      } finally { await doc.destroy(); }
      return output;
    }, bytes.toString('base64'));
  };

  for (const bad of [null, [], [{}], [rows[0], rows[0]], [{...rows[0], name:'PRIVATE'}],
    ...[0, 1.25, 5001, '1'].map(seat => [{ seat, numbers:[8] }]),
    ...[[], [8, 27], [8, 8], [999], ['8'], [null]].map(numbers => [rows[0], { seat:3, numbers }])]) {
    await mount(bad);
    assert.equal(await stock.count(), 0, '잘못된 목록으로 개인 출력 금지');
  }
  await mount(rows, 'study');
  assert.equal(await stock.count(), 0);
  await mount(rows);
  assert.equal(await stock.inputValue(), 'common');
  assert.equal(await range.isVisible(), false);
  const original = await inspect();
  assert.equal(original.length, 4);
  assert.equal(original.some(p => p.seat), false);
  assert.deepEqual(original.flatMap(p => p.numbers), ['1번','2번','3번','4번','4번']);
  await cancel();
  await choose('kind', 'personal');
  assert.equal(await page.inputValue('#clip-scope'), 'one');
  assert.equal(await range.inputValue(), '1');
  assert.equal(await summary.textContent(), 'A4 · 1명 · 2쪽');
  await choose('margin', 'compact');
  assert.equal(await summary.textContent(), 'A4 · 1명 · 1쪽');
  assert.deepEqual(await inspect(), [{ seat:'배부 번호 1', numbers:['원문 27번','원문 8번','원문 16번'],
    pictures:['원문 27번','원문 8번','원문 8번','원문 16번'], lines:3 }]);
  assert.equal(await page.title(), '개인 복습지');
  assert.deepEqual(await pdf(), ['배부번호1원문27번답원문8번답원문16번답']);
  await choose('scope', 'batch');
  assert.equal(await summary.textContent(), 'A4 · 10명 · 11쪽');
  assert.match(await page.locator('.clip-print-note').textContent(), /단면 인쇄/);
  assert.equal(await page.locator('#clip-recipients strong').textContent(), '배부 번호 1, 7, 13, 29, 48, 61, 72, 84, 92, 108');
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height:800 });
    await page.emulateMedia({ colorScheme:width === 360 ? 'dark' : 'light' });
    const issues = await page.evaluate(() => [...document.querySelectorAll('html, #clip-sheet, #clip-preview, .clip-print-settings, .clip-print-seat, .clip-print-number')]
      .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.className));
    assert.deepEqual(issues, [], width + 'px 가로 넘침');
  }
  const first = await inspect();
  assert.deepEqual(first.map(p => +p.seat.split(' ').at(-1)), [1,7,13,13,29,48,61,72,84,92,108]);
  assert.deepEqual(await pdf(), [
    '배부번호1원문27번답원문8번답원문16번답', '배부번호7원문8번답',
    '배부번호131/2쪽원문32번', '배부번호132/2쪽원문32번·계속답',
    '배부번호29원문8번답', '배부번호48원문16번답', '배부번호61원문8번답', '배부번호72원문16번답',
    '배부번호84원문8번답', '배부번호92원문16번답', '배부번호108원문8번답'
  ]);
  await page.getByRole('button', { name:'다음 쪽' }).click();
  await choose('range', 2);
  assert.equal(await summary.textContent(), 'A4 · 2명 · 2쪽');
  assert.equal(await page.locator('#clip-preview .clip-print-seat').textContent(), '배부 번호 123');
  assert.equal(await page.locator('#clip-recipients strong').textContent(), '배부 번호 123, 5000');
  await inspect();
  assert.deepEqual(await pdf(), ['배부번호123원문16번답','배부번호5000원문8번답']);
  await choose('scope', 'one');
  assert.doesNotMatch(await page.locator('.clip-print-note').textContent(), /단면 인쇄/);

  // 첫 선택의 이미지가 뒤늦게 준비돼도 이전 학생을 출력하지 않는다.
  await page.evaluate(() => {
    let resume;
    const delayed = new Promise(resolve => { resume = resolve; });
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await original.call(this);
      await delayed;
    };
    window.release = resume;
    const select = document.querySelector('#clip-range');
    select.value = '13';
    select.dispatchEvent(new Event('change', { bubbles:true }));
    HTMLImageElement.prototype.decode = original;
    dispatchEvent(new Event('beforeprint'));
  });
  assert.equal(await print.isDisabled(), true);
  assert.equal(await page.locator('#clip-print-root,.clip-print-page').count(), 0);
  await choose('range', 5000);
  await page.evaluate(() => window.release());
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await inspect(), [{ seat:'배부 번호 5000', numbers:['원문 8번'],
    pictures:['원문 8번', '원문 8번'], lines:1 }]);
  await cancel();
  const before = await page.evaluate(() => window.calls);
  await page.evaluate(() => { document.querySelector('#clip-range').value = '1'; });
  await print.click();
  assert.equal(await page.evaluate(() => window.calls), before);
  await choose('range', 7);
  await page.evaluate(() => { window.active = false; });
  await print.click();
  assert.equal(await page.evaluate(() => window.calls), before);
  await page.evaluate(() => { window.active = true; });
  await choose('kind', 'common');
  assert.equal(await range.locator('option').count(), 0);
  assert.equal(await page.locator('#clip-recipients').textContent(), '');
  assert.equal(await page.locator('#clip-preview .clip-print-seat').count(), 0);
  const common = await inspect();
  assert.equal(common.length, 3);
  assert.deepEqual(common.flatMap(p => p.numbers), ['1번', '2번', '3번', '4번', '4번']);
  await cancel();
  // 최대 배부 번호에서도 선택된 묶음만 만든다.
  await mount(Array.from({ length:5000 }, (_, i) => ({ seat:i + 1, numbers:[8] })));
  await choose('kind', 'personal');
  await choose('scope', 'batch');
  await choose('range', 500);
  assert.deepEqual((await inspect()).map(p => p.seat), Array.from({ length:10 }, (_, i) => '배부 번호 ' + (4991 + i)));
  await page.evaluate(() => window.end());
  assert.equal(await page.locator('#clip-print-root, #clip-preview > *, body.clip-printing').count(), 0);
  assert.equal(await page.title(), 'PRIVATE');
  assert.deepEqual(errors, []);
  console.log('개인 복습지 · 공통 기본값, 배부 번호 검증, 한 명·10명씩, 쪽 분리와 실출력, 여백, 지연 중 전환, 320~1280px 통과');
} finally { await browser.close(); }
