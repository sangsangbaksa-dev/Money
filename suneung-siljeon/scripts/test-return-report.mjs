// 복습지에 실제로 나온 문제만 집계하는지와 긴 표의 화면·A4 인쇄를 합성 자료로 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const sequence = (n, first = 1) => Array.from({ length:n }, (_, i) => first + i);
const sample = [{ seat:1, numbers:[8,18] },{ seat:2, numbers:[8,13] },{ seat:3, numbers:[18,20] }];
const large = sequence(100,4901).map(seat => ({ seat, numbers:sequence(25,9975) }));
const answers = large.map(({ seat, numbers }) => ({ seat, numbers:seat % 2 ? numbers : [] }));
async function check(width, theme) {
  const errors = [];
  const context = await browser.newContext({ viewport:{ width, height:760 }, locale:'ko-KR', colorScheme:theme,
    hasTouch:width <= 480, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    const styles = ['intro/page.css','intro/packets.css','intro/return-report.css','intro/return.css','css/clip-sheet.css','css/clip-print.css'];
    const modules = ['intro/return-report.js','js/lib/packet-return.js','vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs'];
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body><main class="wrap" id="main"><div id="rf-work" hidden>PRIVATE</div><div id="rf-results">'
          + '<div class="rf-bar"><h2>복습 확인표</h2><div class="pk-actions"><button>인쇄</button></div></div>'
          + '<div id="rf-report"></div><div id="rf-again"><button>복습지 만들기</button></div></div></main></body></html>' });
        if (styles.includes(url.pathname.slice(1)) || modules.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('허용되지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { showReturnReport } = await import('/intro/return-report.js');
      const { compareReturn } = await import('/js/lib/packet-return.js');
      const host = document.getElementById('rf-report');
      window.show = (personal, rows) => {
        const data = compareReturn(personal, rows);
        for (const s of data.students) {
          s.name = 'PRIVATE';
          s.score = '원점수';
          Object.freeze(s);
        }
        Object.freeze(data.students);
        Object.freeze(data.questions);
        showReturnReport(host, Object.freeze(data));
      };
    });
    const show = (personal, rows) => page.evaluate(([p,r]) => window.show(p, r), [personal, rows]);
    const report = page.locator('#rf-report');
    const students = report.locator('.rr-students'), items = report.locator('.rr-questions');
    const table = loc => loc.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.cells].map(c => c.textContent)));
    const tally = () => report.locator('.rr-summary').innerText();
    const fits = async () => {
      for (const w of (width < 480 ? [180,280,320,390,450] : [768,880,915,1024,1280])) {
        await page.setViewportSize({ width:w, height:760 });
        const bad = await page.evaluate(() => [...document.querySelectorAll('html,#rf-report,#rf-report :is(div,table,th,td)')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.tagName));
        assert.deepEqual(bad, [], w + 'px 가로 넘침');
      }
      await page.setViewportSize({ width, height:760 });
    };
    const print = async () => {
      await page.emulateMedia({ media:'print' });
      try {
        assert.equal(await page.locator('button:visible').count(), 0);
        assert.equal(await report.isVisible(), true);
        assert.equal(await report.locator('.rr-scroll').evaluateAll(xs => xs.every(x => x.scrollHeight <= x.clientHeight + 1)), true);
        if (engine !== 'chromium') return;
        const pdf = await page.pdf({ preferCSSPageSize:true, printBackground:true });
        return page.evaluate(async encoded => {
          const lib = await import('/vendor/pdfjs/pdf.min.mjs');
          lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
          const doc = lib.getDocument({ data:Uint8Array.from(atob(encoded), c => c.charCodeAt(0)) });
          const book = await doc.promise, output = [];
          try {
            for (let i = 1; i <= book.numPages; i++) {
              const sheet = await book.getPage(i);
              const { width:w, height:h } = sheet.getViewport({ scale:1 });
              if (Math.abs(w - 595) > 2 || Math.abs(h - 842) > 2) throw Error('A4 크기');
              const cells = (await sheet.getTextContent()).items.filter(item => item.str?.trim());
              if (!cells.length) throw Error('빈 인쇄 페이지');
              if (cells.some(i => i.transform[4] < 40 || i.transform[4] + i.width > w - 40 ||
                  i.transform[5] < 40 || i.transform[5] > h - 40)) throw Error('인쇄 여백 초과');
              output.push(cells.map(i => ({ x:i.transform[4], y:i.transform[5], text:i.str.trim() })));
            }
          } finally { await doc.destroy(); }
          return output;
        }, pdf.toString('base64'));
      } finally { await page.emulateMedia({ media:'screen' }); }
    };
    await show(sample, [{ seat:1, numbers:[18] },{ seat:2, numbers:[] }]);
    assert.deepEqual(await table(students), [['1','1개','8','18'],['2','2개','8, 13','없음'],['3','미확인']]);
    assert.deepEqual(await table(items), [
      ['8','2명','2명','2명','0명'],['13','1명','1명','1명','0명'],
      ['18','2명','1명','0명','1명'],['20','1명','0명','미확인']
    ]);
    assert.match(await tally(), /3명 중 2명 확인\s*미확인 1명/);
    assert.match(await tally(), /배부한 6문제 중 4문제 확인\s*고침 3문제 · 다시 틀림 1문제/);
    assert.equal(await report.locator('th[scope=row]').count(), 7);
    assert.equal(await report.locator('th[scope=col]').count(), 9);
    assert.equal(await report.locator('[role=region][tabindex="0"]').count(), 2);
    assert.equal(await report.locator('button,a,input').count(), 0);
    assert.doesNotMatch(await report.innerHTML(), /PRIVATE|원점수/);
    await fits();
    const first = await print();
    if (first) {
      assert.equal(first.length, 1);
      const text = first[0].map(x => x.text).join('').replace(/\s+/g, '');
      assert.match(text, /고침3문제·다시틀림1문제/);
      assert.match(text, /20.*0명미확인/);
      assert.doesNotMatch(text, /PRIVATE|원점수|인쇄|만들기/);
    }
    await show(sample, [{ seat:1, numbers:[] }]);
    assert.match(await tally(), /미확인 2명/);
    assert.match(await tally(), /고침 2문제 · 다시 틀림 0문제/);
    assert.deepEqual(await table(students), [['1','2개','8, 18','없음'],['2','미확인'],['3','미확인']]);
    await show(sample, sample.map(({ seat }) => ({ seat,numbers:[] })));
    assert.match(await tally(), /미확인 0명/);
    assert.match(await tally(), /고침 6문제 · 다시 틀림 0문제/);
    assert.equal(await report.locator('.rr-pending').count(), 0);
    assert.equal(await report.locator('table').count(), 2);
    await show(sample, sample);
    assert.match(await tally(), /고침 0문제 · 다시 틀림 6문제/);
    assert.deepEqual(await table(students), [['1','0개','없음','8, 18'],['2','0개','없음','8, 13'],['3','0개','없음','18, 20']]);

    await show(large, answers);
    assert.equal(await report.getByRole('region').count(), 2);
    assert.equal(await students.locator('tbody tr').count(), 100);
    assert.equal(await items.locator('tbody tr').count(), 25);
    assert.match(await tally(), /고침 1,250문제 · 다시 틀림 1,250문제/);
    assert.deepEqual(await table(items), sequence(25,9975).map(n => [String(n),'100명','100명','50명','50명']));
    await fits();
    for (const region of [students, items]) {
      await region.focus();
      assert.equal(await region.evaluate(e => e === document.activeElement && e.tabIndex === 0), true);
      await page.keyboard.press('PageDown');
      await page.waitForFunction(e => e.scrollTop > 0, await region.elementHandle());
    }
    const pages = await print();
    if (pages) {
      assert.ok(pages.length > 1);
      const seats = [], numbers = [];
      for (const sheet of pages) {
        const rowStarts = sheet.filter(x => x.x < 60 && /^\d{4}$/.test(x.text));
        assert.ok(rowStarts.length, '표 없이 인쇄된 페이지');
        const col = header => sheet.find(x => x.text === header)?.x;
        const fixedX = col('고친 원문'), wrongX = col('다시 틀린 원문');
        for (const [i, row] of rowStarts.entries()) {
          const id = Number(row.text);
          if (id >= 9975) {
            assert.ok(col('원문 번호'), '다음 쪽 원문 번호 제목');
            numbers.push(id);
            continue;
          }
          assert.ok(col('배부 번호') && fixedX && wrongX, '다음 쪽 배부표 열 제목');
          seats.push(id);
          const below = rowStarts[i + 1]?.y ?? 0;
          const sameRow = sheet.filter(x => x.y <= row.y + 1 && x.y > below + 1);
          const entries = sameRow.filter(x => Math.abs(x.x - (id % 2 ? wrongX : fixedX)) < 2);
          assert.deepEqual(entries.flatMap(x => x.text.match(/\d{4}/g) || []).map(Number), sequence(25,9975),
            id + '번 배부 문항이 잘리거나 다른 열에 인쇄됨');
        }
      }
      assert.deepEqual(seats, sequence(100,4901));
      assert.deepEqual(numbers, sequence(25,9975));
    }
    await show([{ seat:4, numbers:[12] }], [{ seat:4, numbers:[] }]);
    assert.deepEqual(await table(students), [['4','1개','12','없음']]);
    assert.doesNotMatch(await report.innerHTML(), /9999|4901|PRIVATE|원점수/);
    assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]), [0,0]);
    console.log(engine, width, '미확인 분리·전체 정답·100명 25문항·키보드·인쇄 통과', pages ? pages.length + '쪽 A4' : '인쇄 스타일');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
try {
  await check(320, 'dark');
  await check(1280, 'light');
} finally { await browser.close(); }
