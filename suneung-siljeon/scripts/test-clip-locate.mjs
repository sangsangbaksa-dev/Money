// 합성 좌표와 공개 연습지로만 검사합니다. 추출한 본문·번호표 이미지를 파일에 남기지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { locateQuestions } from '../public/js/lib/clip-locate.js';

const viewport = { width: 600, height: 800, transform: [1, 0, 0, -1, -12, 830], rotation: 0 };
const word = (str, x, y, width = 100, h = 13) => ({
  str, width, height: h, transform: [h, 0, 0, h, x + 12, 830 - y],
});
const head = (q, x, y) => word(q + '. 다음 문제를 풀어 보세요.', x, y, 160);
function mock(items, view = viewport) {
  let done = false;
  return {
    getViewport: () => view,
    streamTextContent(options) {
      assert.equal(options.disableNormalization, true);
      return { getReader: () => ({
        async read() {
          if (done) return { done: true };
          done = true;
          return { done: false, value: { items } };
        },
        async cancel() {}, releaseLock() {},
      }) };
    },
  };
}
const locate = items => locateQuestions(mock(items));
const keys = async items => [...(await locate(items)).keys()];
const columns = [
  head(1, 40, 100), word('① ② ③ ④ ⑤', 53, 162), head(2, 40, 310), head(3, 40, 540),
  head(4, 332, 100), word('① ② ③ ④ ⑤', 346, 240), head(5, 332, 310), head(6, 332, 520),
];
const both = await locate([...columns].reverse());
assert.deepEqual([...both.keys()], [1, 2, 4, 5]);
assert.ok(both.get(1).right <= .5 && both.get(4).left >= .5, '다른 열을 침범하지 않습니다.');
assert.ok(both.get(1).top < 100 / 800 && both.get(1).bottom > 162 / 800 && both.get(1).bottom < 295 / 800);
assert.ok(both.get(4).top < 100 / 800 && both.get(4).bottom > 240 / 800);
assert.deepEqual(await keys([word('7', 40, 130, 7), word('.', 47, 130, 4), word('어느 문항인가?', 66, 130), head(8, 40, 265)]), [7]);
assert.deepEqual(await keys([head(1, 40, 130), head(3, 40, 315)]), []);
assert.deepEqual(await keys([head(1, 40, 130), head(2, 40, 215), head(2, 40, 420)]), []);
assert.deepEqual(await keys([head(1, 40, 130), head(2, 40, 310), word('1.', 40, 530, 10)]), []);
assert.deepEqual(await keys([head(1, 40, 130), head(2, 40, 310), word('2. 보기 1', 40, 445)]), []);
assert.deepEqual(await keys([...columns, head(2, 332, 635)]), []);
assert.deepEqual(await keys([head(1, 40, 165), head(2, 340, 306)]), []);
assert.deepEqual(await keys([head(1, 40, 165), head(2, 40, 170)]), []);
assert.deepEqual(await keys([head(1, 40, 165), head(2, 40, 787)]), []);
const cross = await locate([...columns, word('두 열 사이에 걸친 글', 265, 163, 92)]);
assert.ok(!cross.has(1) && !cross.has(4));
assert.deepEqual(await keys([...columns, word('사이', 304, 190, 15)]), [2, 4, 5]);
for (const y of [100, 178]) {
  const unlabeled = await locate([...columns.slice(0, 4), word('번호 없는 오른쪽 지문', 330, y, 185)]);
  assert.deepEqual([...unlabeled.keys()], [2]);
}
for (const text of ['1.5를 구하시오.', '1. 10. 21. 날짜?', '1. 5월 12일 문제?', '1. 페이지 문제', '1. 선택지 문항',
  '1. 보기 1번', '1. ① 다음 문제', '1. 정답 해설', '① 다음 문제', '1) 다음 문제', '(1) 다음 문제', '1 / 3', '1.', '1']) {
  assert.deepEqual(await keys([word(text, 40, 115), head(2, 40, 315)]), [], text);
}
assert.deepEqual(await keys([word('1.', 40, 130, 10), word('5를 구하시오.', 50, 130), head(2, 40, 305)]), []);
assert.deepEqual(await keys([]), []);
assert.deepEqual(await keys([word(' ', 40, 100), word('', 40, 200)]), []);
assert.deepEqual(await keys([{ ...head(1, 40, 100), transform: [0, 12, -12, 0, 40, 30] }, head(2, 40, 350)]), []);
for (const view of [{ rotation: 90 }, { width: Infinity }, { height: 55000 }, { transform: [0, 1, 1, 0, 0, 0] }])
  assert.equal((await locateQuestions(mock(columns, { ...viewport, ...view }))).size, 0);
assert.equal((await locateQuestions({ ...mock(columns), rotate: 180 })).size, 0);
assert.equal((await locateQuestions(mock(columns), () => true)).size, 0);
assert.equal((await locateQuestions({ ...mock(columns), streamTextContent() { throw Error('읽기 중단'); } })).size, 0);
for (const batch of [Array(4100).fill(word('', 1, 1)), [word('가'.repeat(25000), 1, 1)], '중단', '빈 묶음']) {
  let cancelled = false, reads = 0, requested = false, released = false;
  const page = { ...mock(columns), streamTextContent: () => ({ getReader: () => ({
    read() {
      reads++;
      if (batch === '중단') {
        setTimeout(() => { requested = true; }, 5);
        return new Promise(() => {});
      }
      return Promise.resolve({ done: false, value: { items: batch === '빈 묶음' ? [] : batch } });
    },
    async cancel(reason) { cancelled = reason instanceof Error; }, releaseLock() { released = true; },
  }) }) };
  assert.equal((await locateQuestions(page, () => requested)).size, 0);
  assert.ok(cancelled && released && reads <= 256);
}


// 등록·외부 요청 없이 브라우저가 만든 2열 PDF와 앱의 공개 PDF를 그대로 여는 검사입니다.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch();
try {
  const profile = await browser.newContext({ offline: true, serviceWorkers: 'block' });
  const errors = [];
  await profile.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost' || route.request().method() !== 'GET') {
      errors.push('외부 요청');
      return route.abort();
    }
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ko"></html>' });
    const file = path.resolve(root, '.' + url.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  const fixture = await profile.newPage();
  await fixture.setContent('<style>@page{size:A4;margin:0}body{margin:0}p{position:absolute;font-size:16px;margin:0}</style>' +
    Array.from({ length: 6 }, (_, i) => '<p style="left:' + (i < 3 ? 7 : 56) + '%;top:' + (130 + 250 * (i % 3)) +
      'px">' + (i + 1) + '. Question ' + (i + 1) + '?</p>').join(''));
  const synthetic = await fixture.pdf({ preferCSSPageSize: true });
  await fixture.setContent('<style>@page{size:A4;margin:0}body{margin:0}div{font-size:3px;line-height:4px}</style>' +
    ('<div>' + 'Q'.repeat(240) + '</div>').repeat(170));
  const large = await fixture.pdf({ preferCSSPageSize: true });
  await fixture.close();
  const page = await profile.newPage();
  page.on('pageerror', error => errors.push(error.name));
  await page.goto('http://localhost/');
  const report = await page.evaluate(async ([bytes, oversized]) => {
    const { locateQuestions } = await import('/js/lib/clip-locate.js');
    const { readClipPdf, clipPage, clipJpeg } = await import('/js/lib/clip-document.js');
    const job = {}, result = [];
    // 중단 응답이 늦더라도 안내를 표시하고 다음 읽기를 시작할 수 있습니다.
    const { pager } = await import('/js/lib/paper.js');
    const key = await pager({ kind: 'pdf', buf: new Uint8Array(oversized).buffer });
    try {
      for (let pass = 0; pass < 3; pass++) {
        let timer;
        try {
          const timeout = new Promise((_, fail) => { timer = setTimeout(() => fail(Error('읽기 중단 응답 지연')), 5000); });
          await Promise.race([key.textItems(0), timeout]);
          throw Error('읽기 제한 누락');
        } catch (error) { if (!error.message.includes('정답표 내용을 직접 입력')) throw error; }
        finally { clearTimeout(timer); }
      }
    } finally { key.destroy(); }
    // 제한량 초과로 읽기를 멈춘 직후 파일을 닫아도 워커가 닫힌 스트림에 쓰면 안 됩니다.
    try {
      const book = await readClipPdf({ kind: 'pdf', buf: new Uint8Array(oversized).buffer }, job);
      const source = await book.getPage(1);
      const content = await source.getTextContent();
      result.push({ large: content.items.reduce((n, item) => n + item.str.length, 0) > 32_000,
        count: (await locateQuestions(source)).size });
    } finally { await job.open?.destroy?.(); }
    try {
      const book = await readClipPdf({ kind: 'pdf', buf: new Uint8Array(bytes).buffer }, job);
      const map = await locateQuestions(await book.getPage(1));
      result.push({ keys: [...map.keys()], split: map.get(1)?.right <= .5 && map.get(4)?.left >= .5 });
    } finally { await job.open?.destroy?.(); }
    const buf = await (await fetch('/handouts/math-practice.pdf')).arrayBuffer();
    try {
      const book = await readClipPdf({ kind: 'pdf', buf }, job);
      for (const n of [1, 2]) {
        const source = await book.getPage(n), view = source.getViewport({ scale: 1 });
        const map = await locateQuestions(source), q = n === 1 ? 2 : 5, rect = map.get(q);
        if (!rect) throw Error(q + '번 범위 누락');
        const content = await source.getTextContent({ disableNormalization: true });
        const words = content.items.filter(i => i.str?.trim()).map(t => ({
          text: t.str.trim(), x: t.transform[4] / view.width, y: 1 - t.transform[5] / view.height,
          right: (t.transform[4] + t.width) / view.width, top: 1 - (t.transform[5] + t.height) / view.height,
        }));
        const start = words.find(w => w.text === q + '.').y;
        const next = words.find(w => w.text === (q + 1) + '.').y;
        const lines = words.filter(w => w.y >= start - .003 && w.y < next - .003);
        const canvas = await clipPage(book, n, {});
        const { blob, width, height } = await clipJpeg(canvas, rect, 4_500_000);
        canvas.width = canvas.height = 0;
        result.push({
          keys: [...map.keys()],
          coords: Object.keys(rect).sort().join(',') === 'bottom,left,right,top' && Object.values(rect).every(v => v >= 0 && v <= 1),
          included: lines.every(w => w.x >= rect.left && w.right <= rect.right && w.top >= rect.top && w.y < rect.bottom),
          isolated: words.filter(w => w.y < start - .003 || w.y >= next - .003).every(w => w.y < rect.top || w.top > rect.bottom),
          choices: lines.filter(w => /^[①-⑤]$/.test(w.text)).length,
          multiline: lines.some(w => w.y - start > .02),
          jpeg: blob.type === 'image/jpeg' && width > 200 && height > 80,
        });
      }
    } finally { await job.open?.destroy?.(); }
    return result;
  }, [[...synthetic], [...large]]);
  assert.deepEqual(report, [
    { large: true, count: 0 },
    { keys: [1, 2, 4, 5], split: true },
    { keys: [1, 2], coords: true, included: true, isolated: true, choices: 5, multiline: true, jpeg: true },
    { keys: [4, 5], coords: true, included: true, isolated: true, choices: 0, multiline: true, jpeg: true },
  ]);
  assert.deepEqual(errors, []);
  console.log('문항 범위 검사 통과 · 2열, 경계, 중복, 누락, 취소, 공개 연습지 2·5번 실제 잘라내기');
} finally { await browser.close(); }
