// 실제 인쇄물과 번호별 연습 화면이 같은 문제·정답·해설을 쓰는지 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const origin = 'http://localhost', root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ executablePath:process.env.SUNEUNG_PDF_BROWSER });
try {
  const p = await browser.newPage({ offline:true, serviceWorkers:'block' }), errors = [];
  await p.route('**/*', route => {
    const request = route.request(), url = new URL(request.url()), name = url.pathname;
    const file = path.resolve(root, '.' + name);
    if (url.origin === origin && request.method() === 'GET' && !url.search) {
      if (name === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html><meta charset="utf-8">' });
      if (file.startsWith(root) && /^\/(?:handouts\/social-[-a-z]+\.pdf|(?:vendor\/pdfjs|intro|js)\/)/.test(name)) return route.fulfill({ path:file });
    }
    errors.push('예상하지 못한 요청');
    return route.abort();
  });
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(origin);
  const { items, answers, ranges, key, explanations, sheet } = await p.evaluate(async () => {
    const { readClipPdf } = await import('/js/lib/clip-document.js');
    const { readClipMap } = await import('/js/lib/clip-map.js');
    const { positions } = await import('/intro/social-paper.js');
    const { questions } = await import('/intro/social-data.js');
    const { preparePdfKey } = await import('/js/exam/local-key.js');
    const { subjectSpec } = await import('/js/domain/data.js');
    async function read(name, visit) {
      const file = await (await fetch('/handouts/social-' + name + '.pdf')).blob();
      const job = {};
      try { return await visit(await readClipPdf(file, job)); }
      finally { await job.open?.destroy(); }
    }
    const ranges = await read('reading', async doc => {
      const map = await readClipMap(doc, new Blob([JSON.stringify(positions)], { type:'application/json' }));
      const seen = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), view = page.getViewport({scale:1});
        const { items } = await page.getTextContent({disableNormalization:true});
        for (const {number, rect} of map.filter(r => r.page === n)) {
          const row = items.filter(t => t.str?.trim() && 1 - t.transform[5]/view.height > rect.top &&
            1 - t.transform[5]/view.height < rect.bottom);
          const fits = row.every(t => t.transform[4] >= view.width * rect.left - 1 &&
            t.transform[4] + t.width <= view.width * rect.right + 1 &&
            1 - (t.transform[5] + .78*t.height)/view.height >= rect.top - .002);
          seen.push({number, fits, text:row.map(t => t.str).join('')});
        }
      }
      return { pages:doc.numPages, seen };
    });
    const key = await read('key', async doc => {
      const page = await doc.getPage(1), spec = subjectSpec('y28','tam1');
      const sheet = preparePdfKey((await page.getTextContent()).items, {spec,title:spec.name});
      return [doc.numPages,sheet.subject,sheet.total,sheet.missing,sheet.rows.map(r => String(r.answer))];
    });
    const explanations = await read('solutions', async doc => {
      const pages = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        pages.push((await page.getTextContent({disableNormalization:true})).items.map(t => t.str).join(''));
      }
      return pages;
    });
    const sheet = await read('sheet', async doc => {
      const page = await doc.getPage(1);
      return [doc.numPages, (await page.getAnnotations()).map(a => a.url).filter(Boolean)];
    });
    return { items:questions, answers:questions.map(item => item.correct), ranges, key, explanations, sheet };
  });
  const compact = value => value.normalize('NFKC').replace(/\s/g, '');
  const characters = value => [...compact(value)].sort().join('');
  const circles = '①②③④⑤';
  assert.equal(items.length,25);
  assert.equal(ranges.pages,5);
  assert.equal(ranges.seen.length,25);
  assert.deepEqual(key,[1,'통합사회',50,[],answers]);
  assert.equal(explanations.length,3);
  assert.deepEqual(sheet,[1,['https://suneungsiljeon.vercel.app/timer.html?subject=tam1']]);
  for (const [i,item] of items.entries()) {
    const n = i+1, cut = ranges.seen[i];
    assert.equal(cut.number,n);
    assert.ok(cut.fits,'영역 안에 들어가야 하는 문항 ' + n);
    assert.ok(compact(cut.text).includes(compact(item.stem)), '발문 ' + n);
    assert.equal(new Set(item.choices).size,5);
    assert.match(item.correct,/^[1-5]$/);
    const question = n + '.' + item.stem + item.passage + (item.table?.flat().join('') || '') +
      item.choices.map((text,j) => circles[j] + text).join('');
    assert.equal(characters(cut.text),characters(question), '발문·지문·표·보기 ' + n);
    const explanation = n + '번' + item.topic + '정답' + circles[Number(item.correct)-1] + item.explanation;
    assert.ok(compact(explanations[Math.floor(i/9)]).includes(compact(explanation)), '정답과 해설 ' + n);
  }
  assert.deepEqual(errors,[]);
  console.log('통합사회 PDF 4개, 문항·원문 위치·정답·배점·해설 25개, 개인 답안지 주소 확인');
} finally { await browser.close(); }
