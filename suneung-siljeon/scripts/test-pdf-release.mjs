// 번들에 들어 있는 PDF.js를 그대로 열어, 한 화면에서 반복 사용한 워커가 닫히는지 검사한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost';
const browser = await chromium.launch({executablePath:process.env.SUNEUNG_PDF_BROWSER});
try {
  const ctx = await browser.newContext({offline:true, serviceWorkers:'block'});
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await ctx.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const src = path.resolve(root, '.' + url.pathname);
    if (url.origin !== origin || request.method() !== 'GET' || (url.pathname !== '/' && !src.startsWith(root))) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (url.pathname === '/') return route.fulfill({contentType:'text/html', body:'<!doctype html><meta charset="utf-8"><main id="app"></main>'});
    // 유형 지정에서 외부 요청을 호출하기 전까지의 내부 변환 함수만 사용한다.
    if (url.pathname === '/js/views/academy-types.js') return route.fulfill({
      contentType:'application/javascript', body:readFileSync(src, 'utf8').replace(/^import (?!\{ pdfLib \}).*$/gm, '') + '\nexport { pdfQuestions, pageImages };\n'
    });
    return route.fulfill({path:src});
  });
  await p.goto(origin);
  await p.evaluate(async () => {
    const live = new Set();
    let created = 0, freed = 0;
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        if (String(url).includes('pdf.worker.min.mjs')) { created++; live.add(this); }
      }
      terminate() {
        if (live.delete(this)) freed++;
        return super.terminate();
      }
    };
    window.counts = () => [created, freed, live.size];
    const buf = await (await fetch('/handouts/english-review.pdf')).arrayBuffer();
    window.source = new File([buf], 'example.pdf', {type:'application/pdf'});
    window.broken = new File(['not a pdf'], 'broken.pdf', {type:'application/pdf'});
    window.paper = await import('/js/lib/paper.js');
    window.clip = await import('/js/lib/clip-sheet.js');
    window.academy = await import('/js/views/academy-types.js');
  });
  let opened = 0;
  async function released(label, count = 1) {
    opened += count;
    await p.waitForFunction(() => !window.counts()[2], undefined, {timeout:3500}).catch(() => {});
    assert.deepEqual(await p.evaluate(() => window.counts()), [opened, opened, 0], label);
  }
  for (let cycle = 0; cycle < 2; cycle++) {
    assert.ok(await p.evaluate(async () => {
      window.record = await paper.readPaperFiles([source]);
      return record.pages && record.buf.byteLength === source.size;
    }));
    await released('시험지 쪽수 확인');
    assert.ok(await p.evaluate(async () => {
      const reader = await paper.pager(record);
      const size = await reader.size(0);
      reader.destroy(); reader.destroy();
      return size.w > 0 && size.h > 0;
    }));
    await released('풀이 화면 닫기');
    await p.evaluate(() => {
      window.closeClip = clip.openClipSheet({paper:record, questions:[{number:8, page:1}]});
    });
    await p.waitForSelector('#clip-edit:not([hidden])', {timeout:10000});
    await p.evaluate(() => { closeClip(); closeClip(); });
    await released('복습지 닫기');
    assert.equal(await p.evaluate(async () => (await academy.pageImages([source])).length > 0), true);
    await released('스캔본 처리');
    await p.evaluate(() => academy.pdfQuestions(source, 3));
    await released('문항 읽기');
    assert.equal(await p.evaluate(async () => {
      const reads = [paper.readPaperFiles([broken]), academy.pdfQuestions(broken, 3), academy.pageImages([broken])];
      return (await Promise.allSettled(reads)).every(r => r.status === 'rejected') && record.buf.byteLength === source.size;
    }), true);
    await released('손상된 파일', 3);
  }
  assert.deepEqual(errors, []);
  console.log('시험지·복습지·유형 지정 PDF 워커 ' + opened + '개 모두 종료, 원본 보존');
} finally { await browser.close(); }
