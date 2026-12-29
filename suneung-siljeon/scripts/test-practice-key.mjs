// node scripts/test-practice-key.mjs [--build]
// --build 플래그는 검증한 PDF만 새로 생성한다. 기존 파일을 덮어쓰지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const source = new URL('../docs/math-key.html', import.meta.url);
const target = new URL('../public/handouts/math-key.pdf', import.meta.url);
const vendor = new URL('../public/vendor/pdfjs/', import.meta.url);
const build = process.argv.includes('--build');
const rows = [['문항 번호','1','2','3','4','5','6'], ['정답','④','③','②','⑤','17','7']];
const compact = s => s.replace(/\s+/g,'');

async function proof(page) {
  await page.goto(source.href);
  assert.equal(await page.locator('script,input,button,iframe,a,form').count(), 0);
  assert.deepEqual(await page.locator('tr').evaluateAll(list => list.map(row =>
    [...row.cells].map(cell => cell.textContent.trim()))), rows);
  const items = await page.locator('article').allTextContents();
  assert.equal(items.length, 6);
  const values = ['2a=10', '30가지', 'f(3)=−4×(−2)=8', 'k=4', '17개', '2²−2×(−3/2)=7'];
  items.forEach((item,i) => {
    assert.ok(compact(item).startsWith((i+1)+'번'));
    assert.ok(compact(item).includes(values[i]),item);
  });
  for (const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:780});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.emulateMedia({media:'print'});
  await page.setViewportSize({width:665,height:1020});
  assert.ok(await page.evaluate(() => document.querySelector('footer').getBoundingClientRect().bottom <= innerHeight));
  const generated = await page.pdf({format:'A4',preferCSSPageSize:true,tagged:true});
  return {items,generated};
}

// 실제 통신 없이 앱의 종이 시험지 뷰어와 같은 pdf.js 및 워커 파일을 불러온다.
async function openViewer(browser) {
  const origin = 'http://127.0.0.1';
  const viewer = await browser.newPage({ offline: true, serviceWorkers: 'block' });
  const seen = new Set();
  await viewer.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>PDF</title>' });
    if (!/^\/vendor\/pdfjs\/(pdf(\.worker)?\.min\.mjs|(?:cmaps|iccs|standard_fonts|wasm)\/[\w.-]+)$/.test(url.pathname))
      return route.abort();
    const file = url.pathname.slice('/vendor/pdfjs/'.length);
    seen.add(file);
    const type = file.endsWith('.mjs') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
    return route.fulfill({ body: readFileSync(new URL(file, vendor)), contentType: type });
  });
  await viewer.goto(origin);
  return { viewer, seen };
}

async function render(viewer, file, items) {
  assert.ok(file.byteLength < 300 * 1024, file.byteLength + ' bytes');
  assert.ok(!/file:\/\/|[A-Z]:[\\/]Users[\\/]/i.test(file.toString('latin1')), '로컬 경로 노출');
  const pages = await viewer.evaluate(async data => {
    const base = '/vendor/pdfjs/';
    const pdf = await import(base + 'pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    const task = pdf.getDocument({
      data: Uint8Array.from(atob(data), char => char.charCodeAt(0)),
      cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/',
      wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false, enableXfa: false
    });
    const pages = [];
    try {
      const doc = await task.promise;
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 180) ink++;
        const tokens = (await page.getTextContent()).items.filter(t=>t.str?.trim());
        const text = tokens.map(t=>t.str).join('');
        const groups = [];
        for (const token of tokens) {
          const y = token.transform[5];
          let row = groups.find(r => Math.abs(y-r.y) < 4);
          if (!row) groups.push(row={y,items:[]});
          row.items.push(token.str);
        }
        pages.push({text,width:viewport.width,height:viewport.height,ink,
          rows:groups.map(r=>r.items),fields:(await page.getAnnotations()).length});
        page.cleanup();
      }
      return pages;
    } finally { await task.destroy(); }
  },file.toString('base64'));
  assert.equal(pages.length,1);
  const first=pages[0];
  assert.ok(Math.abs(first.width-595)<2 && Math.abs(first.height-842)<2 && first.ink>5000);
  assert.equal(first.fields,0);
  const start = first.rows.findIndex(r=>compact(r.join('')).startsWith('문항번호'));
  assert.ok(start>=0);
  assert.deepEqual(first.rows.slice(start,start+2).map(r=>r.map(compact)),rows.map(r=>r.map(compact)));
  for (const item of items) assert.ok(compact(first.text).includes(compact(item)),item);
  return compact(first.text);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' });
  const { items, generated } = await proof(page);
  const { viewer, seen } = await openViewer(browser);
  const expected = await render(viewer, generated, items);
  assert.ok(seen.has('pdf.min.mjs') && seen.has('pdf.worker.min.mjs'));
  if (build) {
    mkdirSync(new URL('.', target), { recursive: true });
    writeFileSync(target, generated, { flag: 'wx' });
  }
  const file = readFileSync(target);
  assert.deepEqual(await render(viewer, file, items), expected);
  console.log('공통수학 정답표·해설 PDF.js A4 1쪽 추출 및 렌더 통과 · ' + file.length + ' bytes');
} finally {
  await browser.close();
}
