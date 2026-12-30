// 실제 계정·파일 없이 선택 영역을 만들고 Chromium이 출력한 PDF를 앱의 PDF.js로 다시 읽는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const pub = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const index = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
const css = new Set([...index.matchAll(/<link rel="stylesheet" href="([^":]+\.css)"/g)].map(m => m[1]));
if (fs.existsSync(path.join(pub, 'css/clip-sheet.css'))) css.add('css/clip-sheet.css');
css.add('css/clip-print.css');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers:'block', offline:true, reducedMotion:'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== 'GET') {
      errors.push('예상하지 않은 요청 ' + url.pathname);
      return route.abort();
    }
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8',
      body:'<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>PRIVATE</title>'
      + [...css].map(href => '<link rel="stylesheet" href="' + href + '">').join('') + '</head>'
      + '<body class="clip-active"><div id="app"><strong>PRIVATE 성적표 97점 학생 정보</strong></div>'
      + '<dialog id="clip-sheet"><div class="clip-stack"><div>PRIVATE 이름-점수.pdf</div>'
      + '<section id="clip-output"><button id="clip-back">문제 다시 고르기</button><div id="clip-preview"></div></section>'
      + '</div></dialog></body></html>' });
    if (!/^\/(js\/lib\/clip-[\w-]+\.js|vendor\/pdfjs\/[\w.-]+\.mjs|styles\.css|(?:css|intro)\/[\w.-]+\.css)$/.test(url.pathname)) return route.abort();
    return route.fulfill({ path:path.join(pub, url.pathname) });
  });
  await page.goto(base);
  await page.evaluate(async () => {
    const { composeCuts } = await import('/js/lib/clip-print.js');
    const host = document.querySelector('#clip-preview');
    document.querySelector('dialog').showModal();
    window.active = true;
    window.prints = 0;
    window.print = () => { window.prints++; };
    window.draw = async specs => {
      const cuts = [], images = new Map();
      for (const [number, page, width, height] of specs) {
        const key = [width, height].join('/');
        if (images.has(key)) {
          cuts.push({ number, page, width, height, url:URL.createObjectURL(images.get(key)) });
          continue;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#111'; ctx.font = '26px sans-serif';
        for (let i = 0; i < Math.floor((height - 42) / 50); i++) {
          ctx.fillText((i + 1) + '. 다음 글을 읽고 문제를 풀어 보세요.', 18, 50 + 50 * i);
        }
        ctx.fillStyle = '#009444'; ctx.fillRect(0, 0, width, 12);
        ctx.fillStyle = '#dc2424'; ctx.fillRect(0, height - 12, width, 12);
        const data = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
        const blob = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type:'image/jpeg' });
        images.set(key, blob);
        cuts.push({ number, page, width, height, url:URL.createObjectURL(blob) });
        canvas.width = canvas.height = 0;
      }
      return cuts;
    };
    window.mount = (cuts, mode) => {
      window.dispose = composeCuts(host, cuts, { mode, current:() => window.active });
    };
    window.reset = () => {
      window.dispose?.();
      window.dispose?.();
      window.cuts.forEach(cut => URL.revokeObjectURL(cut.url));
    };
  });
  const show = async (specs, mode = 'class') => {
    await page.evaluate(async ({ specs, mode }) => {
      window.cuts = await window.draw(specs);
      window.mount(window.cuts, mode);
    }, { specs, mode });
    await page.waitForSelector('#clip-print:enabled');
  };
  const print = page.locator('#clip-print'), next = page.getByRole('button', { name:'다음 쪽' });
  const previous = page.getByRole('button', { name:'이전 쪽' });
  const restored = async () => {
    assert.equal(await page.title(), 'PRIVATE');
    assert.equal(await page.locator('body.clip-printing, #clip-print-root').count(), 0);
    assert.equal(await page.locator('#clip-sheet[open]').count(), 1);
    assert.equal(await print.isEnabled(), true);
  };
  const pdf = async () => {
    await page.emulateMedia({ media:'print' });
    assert.equal(await page.locator('#app').isVisible(), false);
    assert.equal(await page.locator('#clip-sheet').isVisible(), false);
    const count = await page.locator('body > #clip-print-root .clip-print-page').count();
    assert.ok(count > 0);
    const data = await page.pdf({ preferCSSPageSize:true, printBackground:true });
    await page.emulateMedia({ media:'screen' });
    const pages = await page.evaluate(async raw => {
      window.sourcePDF ||= raw;
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const task = lib.getDocument({ data:Uint8Array.from(atob(raw), c => c.charCodeAt(0)), useSystemFonts:true });
      const file = await task.promise;
      const result = [];
      try {
        for (let n = 1; n <= file.numPages; n++) {
          const page = await file.getPage(n), viewport = page.getViewport({ scale:1 });
          const text = (await page.getTextContent()).items.map(item => item.str).join('').replace(/\s+/g, '');
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext('2d');
          await page.render({ canvas, canvasContext:ctx, viewport }).promise;
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let red = 0, green = 0, ink = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const [r, g, b] = [pixels[i], pixels[i+1], pixels[i+2]];
            if (r < 130 && g < 130 && b < 130) ink++;
            if (r > 140 && g < 110 && b < 110) red++;
            if (g > 95 && r < 90 && b < 110) green++;
          }
          result.push({ text, width:viewport.width, height:viewport.height, red, green, ink });
          canvas.width = canvas.height = 0;
        }
      } finally { await task.destroy(); }
      return result;
    }, data.toString('base64'));
    assert.equal(pages.length, count);
    for (const p of pages) {
      assert.ok(Math.abs(p.width - 595) < 2 && Math.abs(p.height - 842) < 2, 'A4 세로');
      assert.doesNotMatch(p.text, /PRIVATE|성적표|97점|학생|이름|점수|pdf|인쇄|고르기/i);
      assert.ok(p.ink > 120, '빈 면 없음');
    }
    await restored();
    return pages;
  };
  await show([[27, 1, 1350, 290], [27, 2, 480, 240], [8, 3, 640, 420], [32, 4, 760, 2400], [1, 5, 1740, 2290]]);
  const fits = async () => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height:745 });
      await page.emulateMedia({ colorScheme:width === 360 ? 'dark' : 'light' });
      const issues = await page.evaluate(() => [...document.querySelectorAll('html,#clip-sheet,#clip-preview,#clip-preview .clip-print-page,.clip-print-number,.clip-print-tools,.clip-print-nav')]
        .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.className));
      assert.deepEqual(issues, [], width + 'px 가로 넘침');
    }
  };
  await fits();
  assert.equal(await page.locator('.clip-print-status').textContent(), 'A4 · 4문제 · 4쪽');
  assert.equal(await page.locator('#clip-kind, #clip-range').count(), 0);
  assert.equal(await page.inputValue('#clip-margin'), 'normal');
  const topMM = () => page.locator('#clip-preview .clip-print-number').first().evaluate(row =>
    Math.round(297 * parseFloat(row.style.top) / 100));
  assert.equal(await topMM(), 12);
  await page.selectOption('#clip-margin', 'compact');
  await page.waitForSelector('#clip-print:enabled');
  assert.equal(await topMM(), 8);
  await page.selectOption('#clip-margin', 'normal');
  await page.waitForSelector('#clip-print:enabled');
  assert.equal(await topMM(), 12);
  assert.equal(await previous.isDisabled(), true);
  await next.click();
  await next.click();
  assert.match(await page.locator('.clip-print-page').textContent(), /원문 32번 · 계속/);
  await next.click();
  assert.equal(await next.isDisabled(), true);
  await previous.click();
  await print.click();
  assert.equal(await page.title(), '재시험 문제지');
  assert.equal(await page.evaluate(() => window.prints), 1);
  const pages = await pdf();
  assert.deepEqual(pages.map(p => p.text), ['1번원문27번답2번원문8번답', '3번원문32번', '3번원문32번·계속답', '4번원문1번답']);
  assert.ok(pages[0].red && pages[0].green && pages[3].green && pages[3].red, '첫 쪽과 마지막 쪽의 위아래 영역');
  assert.ok(pages[1].green && !pages[1].red && pages[2].red && !pages[2].green, '긴 지문의 시작과 끝은 한 번씩만 출력');
  assert.match(await page.locator('.clip-print-page').textContent(), /원문 32번 · 계속/);

  // 인쇄 직전 이동, 브라우저 단축키, 취소, 중복 클릭, 예외 뒤 복원을 확인한다.
  await page.evaluate(() => { window.active = false; });
  await print.click();
  assert.equal(await page.evaluate(() => window.prints), 1);
  await restored();
  await page.evaluate(() => { window.active = true; dispatchEvent(new Event('beforeprint')); });
  assert.equal(await page.locator('#clip-print-root .clip-print-page').count(), 4);
  await page.evaluate(() => { dispatchEvent(new Event('afterprint')); });
  await restored();
  await print.click();
  await page.evaluate(() => document.querySelector('#clip-print').click());
  assert.equal(await page.evaluate(() => window.prints), 2);
  await page.evaluate(() => { dispatchEvent(new Event('afterprint')); window.print = () => { throw Error('TEST'); }; });
  await print.click();
  await restored();
  assert.match(await page.locator('.clip-print-status').textContent(), /다시 시도/);
  await page.evaluate(() => { window.print = () => { window.prints++; dispatchEvent(new Event('afterprint')); }; });
  await print.click();
  await restored();
  assert.equal(await page.locator('.clip-print-status').textContent(), 'A4 · 4문제 · 4쪽');
  await page.evaluate(() => { window.print = () => { window.prints++; }; window.reset(); });
  assert.equal(await page.locator('#clip-preview > *').count(), 0);

  await show(Array.from({length:40}, (_, i) => [9999 - Math.floor(i / 2), i + 1, 180, 64]), 'study');
  await fits();
  assert.equal(await page.locator('#clip-kind').count(), 0);
  assert.equal(await page.inputValue('#clip-margin'), 'normal');
  await print.click();
  assert.equal(await page.title(), '복습 문제지');
  assert.equal(await page.locator('#clip-print-root img').count(), 40);
  assert.equal(await page.locator('#clip-print-root .clip-print-number').count(), 20);
  assert.equal(await page.locator('#clip-print-root .clip-print-answer').count(), 20);
  assert.match(await page.locator('#clip-print-root .clip-print-number').last().textContent(), /^20번원문 9980번/);
  await page.evaluate(() => window.reset());
  assert.equal(await page.locator('body.clip-printing,#clip-print-root').count(), 0);
  assert.equal(await page.title(), 'PRIVATE');

  // 준비 중 닫아도 새 미리보기로 결과가 뒤늦게 들어가지 않는다.
  await page.evaluate(async () => {
    window.cuts = await window.draw([[12, 1, 300, 100]]);
    window.mount(window.cuts, 'class');
    const previous = window.dispose;
    window.mount([{...window.cuts[0], number:63}], 'study');
    previous();
  });
  await page.waitForSelector('#clip-print:enabled');
  assert.equal(await page.locator('#clip-preview .clip-print-number').textContent(), '1번원문 63번답');
  for (const kind of ['외부', '크기', '빈 목록', '범위 초과', 'URL 해제']) {
    await page.evaluate(kind => {
      const cut = window.cuts[0], cuts = [{...cut}];
      if (kind === '외부') cuts[0].url = 'https://fixture.invalid/missing.jpg';
      if (kind === '크기') cuts[0].width++;
      if (kind === '빈 목록') cuts.pop();
      if (kind === '범위 초과') cuts[0].number = 10000;
      if (kind === 'URL 해제') {
        cuts[0].url = URL.createObjectURL(new Blob());
        URL.revokeObjectURL(cuts[0].url);
      }
      window.mount(cuts, 'study');
    }, kind);
    await page.waitForFunction(() => document.querySelector('.clip-print-status').textContent.includes('다시'));
    assert.equal(await print.isDisabled(), true);
    assert.equal(await page.locator('#clip-print-root').count(), 0);
  }

  // 실제 편집기로 A4 원문 전체를 다시 선택한다. 닫기 취소와 편집 복귀 후에도 한 장이어야 한다.
  const introStyles = async styles => page.evaluate(async styles => {
    for (const sheet of document.querySelectorAll('link[rel=stylesheet]')) if (!sheet.href.includes('/css/clip-')) sheet.disabled = true;
    for (const href of styles) {
      const sheet = document.createElement('link');
      sheet.rel = 'stylesheet';
      sheet.href = href;
      await new Promise((resolve, reject) => {
        sheet.onload = resolve; sheet.onerror = reject;
        document.head.prepend(sheet);
      });
    }
  }, styles);
  await introStyles(['intro/worksheet.css', 'intro/page.css']);
  await page.evaluate(async () => {
    window.reset();
    document.querySelector('#clip-sheet').remove();
    const { openClipSheet } = await import('/js/lib/clip-sheet.js');
    const paper = { kind:'pdf', buf:Uint8Array.from(atob(window.sourcePDF), c => c.charCodeAt(0)).buffer };
    window.closeEditor = openClipSheet({ mode:'study', questions:[{number:14, page:1}], paper, current:() => true });
  });
  await page.click('#clip-whole');
  await page.click('#clip-add');
  await page.click('#clip-review');
  await page.waitForSelector('#clip-print:enabled');
  await fits();
  await page.setViewportSize({ width:320, height:720 });
  await page.click('#clip-close');
  await page.click('#clip-stay');
  await print.click();
  const study = await pdf();
  assert.deepEqual(study.map(p => p.text), ['1번원문14번답']);
  assert.ok(study[0].red && study[0].green);
  await page.click('#clip-back');
  assert.equal(await page.locator('#clip-preview > *').count(), 0);
  await page.click('#clip-review');
  await page.waitForSelector('#clip-print:enabled');
  assert.equal(await page.locator('.clip-print-status').textContent(), 'A4 · 1문제 · 1쪽');
  // 무료 체험의 복습표 전용 인쇄 규칙이 있어도 원문 시험지만 보인다.
  await introStyles(['intro/paper-trial.css']);
  await page.evaluate(() => {
    const review = document.createElement('section');
    review.id = 'review';
    review.textContent = 'PRIVATE 학생 복습표';
    document.body.prepend(review);
  });
  await print.click();
  assert.deepEqual((await pdf()).map(p => p.text), ['1번원문14번답']);
  await page.evaluate(() => window.closeEditor());
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('#clip-sheet,#clip-print-root,body.clip-active,body.clip-printing').count(), 0);
  assert.deepEqual(errors, []);
  console.log('원문 시험지 · 학원/개인 A4 출력 검증, 긴 지문·40개 영역·번호 순서·개인정보 분리·반복 인쇄·실제 편집기·320~1280px 통과');
} finally { await browser.close(); }
