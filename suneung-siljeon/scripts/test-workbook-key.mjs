// 합성 정답표만 사용한다. 실제 파일·계정 없이 PDF.js와 기존 정답 입력 함수까지 대조한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { suggestKey } from '../public/js/lib/workbook-key.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const question = (n, count = 5) => ({ n, choices: Array.from({ length: count }, (_, i) => String(i + 1)) });
const six = [1, 2, 3, 4, 5, 6].map(n => question(n, n < 5 ? 5 : 0));
const key = '1:3 2:2 3:1 4:5 5:17 6:7';
const answers = [], failures = [];
function accept(items, text = key, questions = six) {
  const before = JSON.stringify([items, questions]);
  assert.deepEqual(suggestKey(items, questions), { text, error: '' }, '정답표 ' + answers.length);
  assert.equal(JSON.stringify([items, questions]), before);
  answers.push({ text, questions });
}
function reject(items, questions = six) {
  const response = suggestKey(items, questions);
  assert.deepEqual(Object.keys(response).sort(), ['error', 'text']);
  assert.equal(response.text, '', '모호한 정답표 ' + failures.length);
  assert.match(response.error, /[가-힣]/);
  assert.doesNotMatch(response.error, /합성개인|123456789|비공개|해설원문/);
  failures.push(response.error);
}

// PDF의 아래쪽이 y=0이다. 텍스트 조각과 공백의 추출 순서는 좌표 순서와 무관하다.
function cells(rows) {
  return rows.flatMap((row, i) => (Array.isArray(row) ? row : [row]).map((s, j) => {
    const str = String(s);
    return { str, dir: 'ltr', transform: [12, 0, 0, 12, 40 + j * 60, 700 - i * 22],
      width: 8 * str.length, height: 12, hasEOL: false };
  }));
}
function rotate(items, turn, reverse = false) {
  const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn];
  const v = reverse ? -1 : 1;
  return items.map(item => {
    const [, , , , x, y] = item.transform;
    return { ...item, transform: [12 * cos, 12 * sin, -12 * sin * v, 12 * cos * v,
      900 + x * cos - y * sin * v, 850 + x * sin + y * cos * v] };
  }).reverse();
}
const table = cells([['문항 번호', 1, 2, 3, 4, 5, 6], ['정답', '③', '②', '①', '⑤', 17, 7],
  ['배점', 2, 2, 3, 3, 4, 4]]);
for (let turn = 0; turn < 4; turn++) {
  accept(rotate(table, turn));
  accept(rotate(table, turn, true));
}
accept([...table, { str: ' ' }, { str: '', hasEOL: true }]);
accept(table.map((item, i) => {
  const t = Float64Array.from(item.transform);
  t[5] += (i % 3 - 1) * 0.45;
  return { ...item, transform: t };
}));
accept(cells(['수학 영역 정답표', '문항 1 2 3 4 5 6', '정 답 ③②①⑤ 17 7', '배 점 2 2 3 3 4 4']));
accept(cells(['번 호 1 2 3', '배점 2 2 3', '정답 3 2 1', '문항 번호 4 5 6', '정답 5 17 7']));
accept(cells(['문항 정답 배점', '1 ③ 2', '2 ② 2', '3 ① 3', '4 ⑤ 3', '5 17 4', '6 7 4']));
accept(cells(['번호 배점 정답 번호 배점 정답', '1 2 ③ 4 4 ⑤', '2 2 ② 5 4 17', '3 3 ① 6 4 7']));
accept(cells(['1:3 2:2 3:1 4:5 5:17 6:7']));
accept(cells(['정답표', '01번 ③, 02번 ②; 3번 ①', '4번 ⑤ 5번 17 6번 7']));
accept(cells(['1. ③ 2. ② 3. ① 4. ⑤ 5. 17 6. 7']));
accept(cells(['정답: １：３ ２：２ ３：１ ４：５ ５：１７ ６：７']));
accept(cells(['1 2 3 4', '③②①⑤']), '1:3 2:2 3:1 4:5');
accept(cells(['1③2②3①4⑤']), '1:3 2:2 3:1 4:5');
accept(cells(['5번 정답: −12 6번 정답: 0']), '5:-12 6:0');
accept(cells(['9:4 2:2']), '2:2 9:4', [question(9), question(2, 3), question(7)]);
accept(cells(['문항 1 4', '정답 3 5']), '1:3 4:5');
accept(cells(['3번 ②']), '3:2');
accept(cells(['정답표: 2:2 5:17']), '2:2 5:17');
accept(cells(['문제 1번 정답 ③', '문항 2 정답 ②']), '1:3 2:2');
accept(cells(['수학 영역 정답표 (홀수형)', '1번 2번 3번', '정답 ③②①']), '1:3 2:2 3:1');
accept(cells(['문항 정답', '5번 17', '6번 7']), '5:17 6:7');
const withNotes = ['수학 영역 정답 및 해설', '문항 1 2', '정답 ④③', '1번 나머지정리', 'P(2) = 10이므로 5이다.'];
accept(cells(withNotes), '1:4 2:3');
accept(cells(['문항 1 2', '정답 ④③', '해설', '1번 계산', '3 + 2 = 5이다.']), '1:4 2:3');
for (const extra of ['1:3', '2번 정답 ②', '정답 ⑤', '1번 중복', '7번 해설', '영어 영역', '문항 4 5', '2. ③']) {
  reject(cells([...withNotes, extra]));
}

// 빈칸·중복·본문·배점이 섞이면 일부 정답도 내보내지 않는다.
for (const rows of [
  [''], ['정답표'], ['문항 번호 정답 배점'], ['①②①⑤'], ['1 2 3', '3 2 1'], ['문항 1 2 3', '배점 2 2 3'],
  ['문항 1 2 3', '정답 ③ ①'], ['문항 1 2', '정답 ③ ② ①'], ['문항 1 2 3', '정답 321'],
  ['문항 1 2', '배점 ③ ③', '정답 ② ③'], ['번호 정답 배점', '1 ③ 2', '2 3'],
  ['1:3 2:2 1:3'], ['1:3', '01:2'], ['1:3 7:1'], ['1:3 0:2'], ['1:3 2:0'], ['1:3 2:6'],
  ['문항 5 6', '정답 3번 1번'], ['번호 1 2', '정답 ③ ②', '번호 3 4', '정답 ⑤'], ['정답표', '1:3', '정답:'], ['1번 3', '정답 ③ ②'],
  ['홀수형', '짝수형', '1:3'], ['수학 영역 정답표 (홀수형)', '1:3', '짝수형', '2:2'],
  ['1:③ 5:②'], ['5:1/2'], ['5:1.5'], ['5:1000'], ['5:−0'], ['5:001'], ['5:⑩'], ['1.5'],
  ['1:3 2:2', '3번은 2 × 3 = 6이므로 ①입니다.'], ['해설원문 1:3'], ['1:3', '정답 해설원문 2번 ②'],
  ['수학 영역', '1:3', '영어 영역', '2:2'], ['국어 영역', '수학 영역', '1:3'],
  ['비공개 합성개인 123456789', '1:3'], ['1:3 5:123456789'], ['1:3 2:□'], ['1:③ 2:○'], ['1:3 2:①/③']
]) reject(cells(rows));
for (const bad of [null, [], [{}], [{ str: '1:3' }], [{ str: '1:3', transform: [0, 0, 0, 0, 1, 2] }],
  [{ str: '1:3', transform: [1, 0, 0, 1, NaN, 1] }], [{ str: '1:3', transform: [1, 1, -1, 1, 0, 0] }],
  [{ ...table[1], dir: 'ttb' }], [table[0], ...table], [rotate(table, 2)[0], ...table.slice(1)]]) reject(bad);
for (const qs of [[], [question(1), question(1)], [question(1, 2)], [question(1, 1)], [question(1, 6)],
  [{ n: 1 }], [question('1')], [question(0)], [question(1000)], [null]]) reject(cells(['1:3']), qs);
for (let index = 0; index < table.length; index++) {
  if (index % 7) reject(table.filter((_, i) => i !== index));
}
for (const dx of [-60, 60]) {
  reject(table.map((v, i) => i <= 7 || i >= 14 ? v :
    { ...v, transform: [12, 0, 0, 12, v.transform[4] + dx, v.transform[5]] }));
}
reject(new Array(8001).fill(table[0]));
reject(cells(['1:3 '.repeat(1025)]));
reject(cells(Array(10).fill('1:3 '.repeat(950))));
const large = Array.from({ length: 250 }, (_, i) => question(i + 1));
const longKey = large.map(q => q.n + ':' + (q.n % 5 + 1));
accept(cells(longKey).reverse(), longKey.join(' '), large);

const browser = await chromium.launch({ args: ['--disable-background-networking'] });
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
  const unexpected = [];
  await page.route('**/*', route => {
    const u = new URL(route.request().url()), file = path.resolve(root, '.' + u.pathname);
    if (u.origin === 'http://localhost' && u.pathname === '/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ko"><body></body></html>' });
    }
    if (u.origin !== 'http://localhost' || !file.startsWith(root) || !/\.m?js$/.test(file)) {
      unexpected.push(route.request().resourceType());
      return route.abort();
    }
    return route.fulfill({ path: file, contentType: 'text/javascript' });
  });
  await page.goto('http://localhost/');
  // 브라우저에서 인쇄한 PDF는 메모리에서만 연다. 기기의 한글 글꼴 유무에 의존하지 않는다.
  await page.setContent('<style>@page{size:620px 500px;margin:20px}body{font:18px sans-serif}' +
    'p+p{break-before:page}.side{transform-origin:top left;transform:translateX(320px) rotate(90deg)}</style>' +
    '<p>' + key + '</p><p class="side">' + key + '</p><p>1:3 2:2 2:1</p>');
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const extract = file => page.evaluate(async bytes => {
    const { pdfLib } = await import('/js/lib/paper.js');
    const task = (await pdfLib()).getDocument({ data: Uint8Array.from(atob(bytes), c => c.charCodeAt(0)) });
    try {
      const doc = await task.promise, result = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const pg = await doc.getPage(i);
        result.push((await pg.getTextContent()).items);
      }
      return result;
    } finally { await task.destroy(); }
  }, file.toString('base64'));
  const pages = await extract(pdf);
  assert.equal(pages.length, 3);
  accept(pages[0]);
  accept(pages[1]);
  reject(pages[2]);

  // 공개 미니 모의고사 정답표에는 아래쪽에 해설 숫자가 많다. 표의 여섯 칸만 사용한다.
  const sample = await extract(await readFile(path.join(root, 'handouts/math-key.pdf')));
  assert.equal(sample.length, 1);
  const sampleKey = '1:4 2:3 3:2 4:5 5:17 6:7';
  for (let turn = 0; turn < 4; turn++) accept(rotate(sample[0], turn), sampleKey);
  accept(sample[0], sampleKey);
  reject(sample[0].filter(item => item.str !== '④'));
  reject(sample[0], six.slice(0, 5));
  const accepted = await page.evaluate(async fixtures => {
    const { answerKey } = await import('/js/lib/workbook-paper.js');
    return fixtures.every(({ text, questions }) => {
      const parsed = answerKey(text, questions);
      return !parsed.error && [...parsed.result].map(([n, v]) => n + ':' + v).join(' ') === text;
    });
  }, answers);
  assert.ok(accepted, '기존 정답 입력 형식과 불일치');
  assert.deepEqual(unexpected, []);
} finally { await browser.close(); }
console.log('통과 · 정답표 ' + answers.length + '건, 안전 중단 ' + failures.length + '건, 합성 PDF 3쪽·공개 수학 정답표와 기존 정답 입력');
