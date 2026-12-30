// 가장 긴 배부·원문 번호로 구역 경계와 답칸을 검사한다. 배경을 뺀 실제 인쇄본도 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const page = await browser.newPage({ locale:'ko-KR', serviceWorkers:'block' });
const index = readFileSync(path.join(pub,'index.html'),'utf8');
const app = [...index.matchAll(/<link rel="stylesheet" href="([^":]+\.css)"/g)].map(m => m[1]);
const errors = [], styles = ['intro/page.css','intro/packets.css','css/clip-sheet.css','css/clip-print.css'];
const modules = ['js/lib/clip-layout.js','js/lib/clip-personal.js','vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs'];
page.setDefaultTimeout(5000);
page.on('pageerror', e => errors.push(e.message));

async function prepare(count, slots) {
  await page.evaluate(async ({count, slots}) => {
    const { stripLayout, layout } = await import('/js/lib/clip-layout.js');
    const { printSettings } = await import('/js/lib/clip-personal.js');
    const canvas = document.createElement('canvas');
    canvas.width = 1116;
    canvas.height = slots === 3 ? 432 : 729; // A4 구역에서 머리글과 여백을 뺀 최대 높이
    const ctx = canvas.getContext('2d');
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
    ctx.font = 'bold 27px sans-serif';
    ctx.fillText('9999.   2 + 4 = ?', 16, 46);
    ctx.fillText('① 4      ② 5      ③ 6      ④ 7      ⑤ 8', 16, canvas.height - 16);
    const image = new Image();
    image.src = canvas.toDataURL();
    await image.decode();
    const groups = new Map([[9999,[image]]]);
    const rows = Array.from({length:count}, (_, i) => ({ seat:5001 - count + i, numbers:[9999] }));
    const view = document.querySelector('.clip-print-view'), frame = document.createElement('div');
    frame.className = 'clip-print-frame';
    view.replaceChildren(frame);
    const root = document.querySelector('#clip-print-root');
    const settings = printSettings(view, groups, rows, options => {
      const pages = options.strips ? stripLayout(groups, options.selected) : layout(groups, 'class', options);
      frame.replaceChildren(pages.at(-1).cloneNode(true));
      root.replaceChildren(...pages);
    }, true);
    settings.apply();
  }, { count, slots });
}

async function press(enabled) {
  const button = page.locator('#clip-strips');
  assert.ok(await button.isVisible());
  const {height, width} = await button.boundingBox();
  assert.ok(height >= 44 && width > 0);
  assert.equal(await button.getAttribute('aria-pressed'), String(!enabled));
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), String(enabled));
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
}

// 자르는 점선은 내용 위에 그리지 않으며, 채워진 구역 사이에는 한 줄만 필요하다.
async function checkLayout(slots, count, print = false) {
  const result = await page.evaluate(({ slots, print }) => {
    const reports = [], root = document.querySelector(print ? '#clip-print-root' : '#clip-preview');
    const rect = node => node.getBoundingClientRect();
    function line(node, side) {
      const style = getComputedStyle(node, '::' + side);
      return style.content !== 'none' && style.borderTopStyle === 'dashed' && parseFloat(style.borderTopWidth) > 0;
    }
    for (const paper of root.querySelectorAll('.clip-print-page')) {
      const area = rect(paper), mm = area.width / 210;
      const strips = [...paper.querySelectorAll('.clip-strip')];
      for (const [i, strip] of strips.entries()) {
        const box = rect(strip), [header, crop] = strip.children, [seat, number, answer] = header.children;
        const underline = getComputedStyle(answer, '::after');
        const labels = [seat,number,answer].map(label => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getBoundingClientRect();
        });
        const checks = {
          size:Math.abs(area.height - mm * 297) < 1 && Math.abs(box.height * slots - area.height) < 1,
          cutAbove:line(strip, 'before') === (i > 0),
          cutBelow:line(strip, 'after') === (i === strips.length - 1 && strips.length < slots),
          labels:labels.every((r, j) => r.width > 0 && r.top > box.top && r.bottom <= rect(crop).top + .6 &&
            (!j || r.left > labels[j-1].right)) && labels[0].left > box.left && rect(answer).right < box.right,
          answer:rect(answer).width - labels[2].width > 35 * mm && underline.content !== 'none' &&
            underline.borderBottomStyle === 'solid' && parseFloat(underline.borderBottomWidth) > 0,
          margins:rect(crop).bottom <= box.bottom - 7 * mm && rect(crop).top >= box.top + 18 * mm,
          value:seat.textContent === '배부 번호 ' + strip.dataset.seat && number.textContent === '원문 9999번' && answer.textContent === '답'
        };
        for (const name of Object.keys(checks)) if (!checks[name]) reports.push([name,strip.dataset.seat,area.width]);
      }
    }
    if (!print) {
      for (const node of document.querySelectorAll('#clip-sheet,#clip-preview,.clip-print-settings,#clip-strips')) {
        if (node.scrollWidth > node.clientWidth + 1) reports.push(['overflow',node.id || node.className]);
      }
    }
    return { count:root.querySelectorAll('.clip-strip').length, reports };
  }, { slots, print });
  assert.equal(result.count, count);
  assert.deepEqual(result.reports, [], engine + ' ' + page.viewportSize().width + 'px ' + JSON.stringify(result.reports));
}

async function checkPaper(count, slots) {
  const bytes = await page.pdf({preferCSSPageSize:true, printBackground:false});
  const result = await page.evaluate(async ({data,slots}) => {
    const lib = await import('/vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
    const task = lib.getDocument({ data:Uint8Array.from(atob(data), c => c.charCodeAt(0)) });
    const pages = [];
    try {
      const book = await task.promise;
      for (let n = 1; n <= book.numPages; n++) {
        const sheet = await book.getPage(n), viewport = sheet.getViewport({scale:1.5});
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently:true });
        await sheet.render({ canvasContext:ctx, viewport }).promise;
        const text = (await sheet.getTextContent()).items.map(item => item.str).join('').replace(/\s+/g,'');
        const cuts = [], answers = [];
        for (let i = 0; i < slots; i++) {
          const y = Math.round(canvas.height * (i / slots + 12 / 297));
          const x = Math.round(canvas.width * .85), w = Math.round(canvas.width * .09);
          const band = ctx.getImageData(x, y, w, Math.floor(canvas.height * 6 / 297)).data;
          answers.push(band.some((_, j) => j % (4*w) === 0 && band[j] < 220 && band[j+4*w-4] < 220));
        }
        for (let i = 1; i < slots; i++) {
          // 구역 사이에 흰 간격과 선이 반복되는지 확인한다. 빈 구역에는 선이 없어야 한다.
          const y = Math.round(canvas.height * i / slots);
          let ink = 0, runs = 0;
          for (let dy = -5; dy <= 5; dy++) {
            const row = ctx.getImageData(0, y + dy, canvas.width, 1).data;
            let length = 0, dashes = 0;
            for (let j = 0; j < row.length; j += 4) if (row[j] < 220) {
              length++;
              if (!j || row[j-4] >= 220) dashes++;
            }
            ink = Math.max(ink,length);
            runs = Math.max(runs,dashes);
          }
          cuts.push({ink,runs});
        }
        pages.push({ width:viewport.width / 1.5, height:viewport.height / 1.5, text, cuts, answers });
      }
      return pages;
    } finally { await task.destroy(); }
  }, { data:bytes.toString('base64'), slots });
  assert.equal(result.length, Math.ceil(count / slots));
  for (const [i, { width, height, text, cuts, answers }] of result.entries()) {
    assert.ok(Math.abs(width - 595) < 1 && Math.abs(height - 842) < 1);
    const taken = Math.min(slots, count - i * slots);
    const labels = Array.from({length:taken}, (_, j) => '배부번호' + (5001 - count + i * slots + j) + '원문9999번답');
    assert.equal(text,labels.join(''));
    assert.deepEqual(answers,Array.from({length:slots}, (_, j) => j < taken));
    for (const [j,{ink,runs}] of cuts.entries()) {
      if (j < taken) assert.ok(ink > 220 && ink < 740 && runs > 20, '재단선 ' + (j+1));
      else assert.equal(ink,0);
    }
  }
}

try {
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && route.request().method() === 'GET') {
      if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8',
        body:'<!doctype html><html lang="ko"><meta charset="utf-8">' +
          styles.map(name => '<link rel="stylesheet" href="/' + name + '">').join('') +
          '<body class="clip-active"><dialog id="clip-sheet"><section id="clip-output">' +
          '<div id="clip-preview"><div class="clip-print-view"></div></div></section></dialog>' +
          '<div id="clip-print-root"></div></body></html>' });
      const name = url.pathname.slice(1);
      if (styles.includes(name) || modules.includes(name)) return route.fulfill({
        path:path.join(pub,name), contentType:name.endsWith('.css') ? 'text/css' : 'text/javascript' });
    }
    return route.abort();
  });
  await page.goto(origin);
  await page.locator('#clip-sheet').evaluate(d => d.showModal());
  for (const [count, slots] of [[3,3],[4,3],[5,3],[3,2],[2,2]]) {
    if (slots === 2 && count === 3) {
      styles.splice(0,2,...app);
      await page.reload();
      await page.locator('#clip-sheet').evaluate(d => d.showModal());
    }
    await prepare(count,slots);
    const button = page.locator('#clip-strips');
    assert.equal(await button.textContent(), '잘라 쓰기 · ' + count + '쪽을 ' + Math.ceil(count/slots) + '쪽으로');
    for (const width of count === 3 ? [180,220,280,320,390,768,1280] : [280,1280]) {
      await page.setViewportSize({width, height:820});
      await press(true);
      await checkLayout(slots, count % slots || slots);
      if (width === 1280) {
        for (const w of [180,240,320]) {
          await page.locator('#clip-preview .clip-print-page').evaluate((node, size) => node.style.width = size + 'px',w);
          await checkLayout(slots, count % slots || slots);
        }
        break;
      }
      await press(false);
      assert.equal(await page.locator('#clip-preview .clip-print-seat').evaluate(node => getComputedStyle(node).position), 'absolute');
    }
    await page.locator('#clip-sheet').evaluate(d => d.close());
    await page.evaluate(() => document.body.className = 'clip-printing');
    await page.emulateMedia({ media:'print' });
    await checkLayout(slots, count, true);
    if (engine === 'chromium') await checkPaper(count,slots);
    await page.emulateMedia({ media:'screen' });
    await page.evaluate(() => document.body.className = 'clip-active');
    await page.locator('#clip-sheet').evaluate(d => d.showModal());
    await page.selectOption('#clip-scope','one');
    assert.ok(await button.isHidden());
  }
  assert.deepEqual(errors,[]);
  console.log('잘라 쓰기 미리보기·재단선·답칸 검사 통과',engine);
} finally {
  await browser.close();
}
