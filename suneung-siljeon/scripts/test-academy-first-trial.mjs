// 공개 예시 반에서 답안 확인 → 상담 순서 → 개별 학부모용 인쇄. 로컬 파일과 합성 자료만 사용한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';

async function offline(ctx) {
  const issues = [];
  await ctx.routeWebSocket('**/*', socket => { issues.push('웹소켓'); return socket.close(); });
  await ctx.route('**/*', route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (req.method() !== 'GET') {
      issues.push(req.method());
      return route.abort();
    }
    if (origin === 'https://cdn.jsdelivr.net' && req.resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (origin === 'https://esm.sh' && req.resourceType() === 'script')
      return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': base },
        body: 'export const createClient = () => ({ auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } } });' });
    if (origin !== base) {
      issues.push('외부 ' + req.resourceType());
      return route.abort();
    }
    if (pathname === '/js/config.js')
      return route.fulfill({ contentType: 'text/javascript', body: `export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'test' };` });
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root) || !/\.(?:html|m?js|css|woff2?|ttf|svg|png|ico|webp|avif|webmanifest)$/.test(file)) {
      issues.push('정적 파일 외 요청 ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: file }).catch(() => { issues.push('파일 누락 ' + pathname); return route.abort(); });
  });
  return issues;
}

// 20문항 × 5점. 누락은 0점과 구분한다. 2번 학생은 8번을 오답으로, 3번 학생은 12번을 무응답으로 고친다.
const students = [
  ['김민준', 90, 85, 95], ['이서연', 80, 75, 70], ['박지호', 65, 75, 85], ['최하은', 75, 70, 35],
  ['정우진', 65, 60, null], ['강지민', 40, 35, 30], ['윤서준', 85, 90, 80], ['한예린', null, 65, 70]
];
const mean = scores => Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
const corrected = students.map(([name, a, b, c], i) => {
  const marks = [a, b, i === 1 || i === 2 ? c - 5 : c];
  return { name, marks, average: mean(marks.filter(n => n !== null)) };
});
const averages = [0, 1, 2].map(i => mean(corrected.map(row => row.marks[i]).filter(n => n !== null)));
const normalize = text => text.normalize('NFC').replace(/\s+/g, '');
const shortNote = '지난 시간에 함께 읽은 글에서 빈칸의 단서를 찾아봅시다.';
const longNote = ['다음 주 과제', ...Array.from({ length: 20 }, (_, i) => (i + 1) + '번 예문 암기')].join('\n');

const lines = ['주간 복습', ...Array.from({ length: 36 }, (_, i) => (i + 1) + '번 해석')].join('\n');
const maxNote = lines + ' · <복습> & 예문 읽기'.repeat(6).slice(0, 299 - lines.length) + '끝';
assert.equal(longNote.length, 198);
assert.equal(maxNote.length, 300);

async function layout(page, where) {
  const problems = await page.evaluate(() => {
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('화면 가로 스크롤');
    // 성적표의 표 자체는 작은 화면에서 옆으로 넘길 수 있다.
    const nodes = document.querySelectorAll('#app :is(h1,h2,h3,p,li,td,th,button,a,textarea),#acpr1 .actype');
    for (const el of nodes) {
      if (!el.clientWidth) continue;
      if (!el.matches('textarea') && el.scrollWidth > el.clientWidth + 2) issues.push('잘림 ' + el.tagName + '#' + el.id);
      if (!el.closest('table')) {
        const box = el.getBoundingClientRect();
        if (box.left < -1 || box.right > innerWidth + 1) issues.push('화면 밖 ' + el.tagName + '#' + el.id);
      }
    }
    return issues;
  });
  assert.deepEqual(problems, [], where);
}

async function verifyBook(page) {
  await layout(page, '사진 채점 뒤 성적표');
  const book = page.getByRole('table', { name: '누적 성적표' });
  assert.equal(await book.locator('tbody tr').count(), corrected.length);
  const graded = corrected.slice(0, 3).map(r => r.name + ' ' + r.marks[2] + '점');
  assert.deepEqual(await page.locator('[data-graded]').allTextContents(), graded);
  const cells = await book.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    [...row.cells].slice(0, 6).map(cell => cell.innerText.trim())));
  for (const { name, marks, average } of corrected) {
    const rank = 1 + corrected.filter(r => r.average > average).length;
    const raw = marks.map((n, i) => n === null ? (i ? '기록 없음' : '-') : String(n));
    assert.deepEqual(cells.find(r => r[0] === name), [name, ...raw, String(average), String(rank)]);
  }
  const footer = book.locator('tfoot tr');
  assert.deepEqual(await footer.first().locator('th').allTextContents(), ['반 평균', ...averages.map(String)]);
  assert.deepEqual(await footer.last().locator('th').allTextContents(), ['채점', '7/7', '8/8', '7/8']);
  await page.click('[data-demotab=parent]');
  await layout(page, '학부모 상담 순서');
  const rows = page.getByRole('table', { name: '학부모 상담 순서' }).locator('tbody tr');
  const order = await rows.evaluateAll(list => list.map(row => [...row.cells].slice(0, 2).map(c => c.innerText.trim())));
  const sequence = [6, 4, 5, 2, 7, 8, 3, 1].map(i => corrected[i - 1]);
  assert.deepEqual(order, sequence.map(({ name, average }) => [name, average + '%']));
  assert.equal(await page.locator('#acprall,#acsms').count(), 0);
}

async function grade(page) {
  await page.goto(base + '/academy.html');
  await page.locator('.hero a[href="/?demo=scan#acdemo"]').click();
  const step = page.locator('#acscansave');
  await step.click();
  await page.click('[data-set="8"][data-v="2"]');
  await page.click('[data-set="15"][data-v="0"]');
  await step.click();
  await page.click('[data-set="12"][data-v="0"]');
  await step.click();
  await page.waitForSelector('[data-graded="demo-s2"]');
  assert.equal(await page.locator('#acdemoback').innerText(), '내 반 만들기');
}

// 브라우저에서 만든 PDF를 프로젝트 내 PDF.js로 다시 읽어 각 장의 실제 글자를 검사한다.
async function printReport(page) {
  const counter = await page.evaluate(() => window.prints);
  await page.click('#acprp');
  await page.waitForFunction(c => window.prints === c + 1, counter);
  try {
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app > :visible:not(#acpr1),#tabs:visible,textarea:visible').count(), 0);
    const data = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const pages = await page.evaluate(async encoded => {
      const { pdfLib } = await import('/js/lib/paper.js');
      const lib = await pdfLib();
      const task = lib.getDocument({ data: Uint8Array.from(atob(encoded), s => s.charCodeAt(0)) });
      try {
        const doc = await task.promise, result = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const sheet = await doc.getPage(n), [, , w, h] = sheet.view;
          const chars = (await sheet.getTextContent()).items.filter(c => c.str?.trim());
          const clipped = chars.some(c => c.transform[4] < -1 || c.transform[5] < -1 ||
            c.transform[4] + c.width > w + 1 || c.transform[5] + c.height > h + 1);
          result.push({ w, h, clipped, text: chars.map(c => c.str).join('') });
        }
        return result;
      } finally { await task.destroy(); }
    }, data.toString('base64'));
    for (const { w, h, clipped, text } of pages) {
      assert.ok(Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2, 'A4 세로');
      assert.ok(text && !clipped, '빈 페이지나 인쇄 용지를 벗어난 글자 없음');
    }
    return pages.map(p => p.text);
  } finally {
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  }
}

// 반 평균 및 개인별 원점수는 성적표, 표의 행, 그래프, 가정용 글에서 독립적으로 확인한다.
async function verifyReport(page, id, notes, typeRates) {
  const card = page.locator('#acpr1');
  const { name, average, marks } = corrected[id - 1], scores = marks.filter(n => n !== null);
  const weeks = scores.length;
  assert.equal(await card.locator('h2').innerText(), name + ' 학습 리포트');
  assert.equal(await card.locator('.aconesc b').innerText(), String(average));
  assert.equal(await page.locator('#acnote').inputValue(), '');
  assert.equal(await page.locator('#acnoteout').textContent(), '');
  assert.ok(await page.getByText('선생님 전용', { exact: false }).first().isVisible());
  const rows = card.getByRole('table', { name: '시험별 점수와 반 평균' }).locator('tbody tr');
  const actual = await rows.evaluateAll(list => list.map(row => [...row.cells].slice(1).map(c => c.textContent.trim())));
  assert.deepEqual(actual, scores.map((s, i) => [(i + 1) + '주차 모의고사', s + '/100 (' + s + '%)', averages[i] + '%']));
  for (const [who, points] of [['me', scores], ['avg', averages.slice(0, weeks)]]) {
    const y = await card.locator('.acspark polyline.' + who).evaluate(el => Array.from(el.points, p => p.y));
    assert.equal(y.length, points.length);
    for (const [i, pct] of points.entries()) assert.ok(Math.abs(y[i] - (50 - 0.44 * pct)) < 0.06, '그래프 ' + who);
  }
  const rates = await card.locator('.actype').evaluateAll(list => list.map(el =>
    [el.querySelector('span').firstChild.textContent.trim(), el.querySelector('small').textContent.split(' ')[0], el.querySelector('em').textContent]));
  const expected = Object.entries(typeRates).map(([label, rate]) => [label, 5 * weeks + '문항', rate + '%']);
  assert.deepEqual(rates.sort(), expected.sort());
  for (const note of notes) await verifyNote(page, { name, scores, typeRates, note });
}

async function verifyNote(page, { name, scores, typeRates, note }) {
  const card = page.locator('#acpr1'), msg = page.locator('#acmsg'), weeks = scores.length, last = scores.at(-1);
  await page.locator('#acnote').fill(note);
  assert.equal(await page.locator('#acnoteout').innerText(), note);
  await layout(page, '학생별 상담 자료 ' + note.length + '자');
  const message = await msg.inputValue(), text = await card.innerText();
  assert.ok(message.includes(name + ' 학생 학습 리포트'));
  assert.ok(message.includes(weeks + '주차 모의고사 ' + last + '/100점 (반 평균 ' + averages[weeks - 1] + '%)'));
  assert.ok(message.includes(scores.map(s => s + '%').join(' → ')));
  assert.ok(message.includes(note));
  const plan = await card.locator('.acplan li span').allTextContents();
  assert.equal(plan.length, 4);
  for (const [i, todo] of plan.entries()) assert.ok(message.includes((i + 1) + '주: ' + todo));
  for (const [label, rate] of Object.entries(typeRates)) {
    assert.equal(message.includes(label + '(' + rate + '%)'), rate < 60, '보완 유형 ' + label);
  }
  const pages = await printReport(page);
  assert.equal(pages.length, 1, '선생님 한마디를 포함한 개인 리포트는 A4 한 장');
  // PDF 추출 과정의 공백과 인쇄용 메모의 줄 경계에만 추가되는 구분점은 무시한다.
  const printed = normalize(pages[0]), visible = normalize(text);
  assert.ok(visible.endsWith(normalize(note)));
  const prefix = visible.slice(0, -normalize(note).length);
  assert.equal(printed.slice(0, prefix.length), prefix, '인쇄된 본문이 해당 학생의 공개 카드와 일치');
  let tail = printed.slice(prefix.length);
  for (const [i, line] of note.split('\n').entries()) {
    if (i) tail = tail.replace(/^[·•ㆍ‧∙⋅]/, '');
    assert.ok(tail.startsWith(normalize(line)), '인쇄 메모 ' + (i + 1) + '행 누락 또는 순서 변경');
    tail = tail.slice(normalize(line).length);
  }
  assert.equal(tail, '', '메모 뒤에 다른 내용이 붙지 않음');
  for (const output of [message, text, pages.join('')].map(normalize)) {
    assert.doesNotMatch(output, /상담때이야기|선생님전용|먼저말하기|여쭤보기|학부모연락처|다음학생|글복사|문자파일/);
    for (const row of corrected) if (row.name !== name) assert.ok(!output.includes(row.name), '다른 학생 이름 제외');
    for (const prior of [shortNote, longNote, maxNote]) {
      if (prior !== note) assert.ok(!output.includes(normalize(prior.split('\n')[0])), '다른 메모 제외');
    }
    if (weeks === 2) assert.ok(!output.includes('3주차모의고사'), '결시 관련 상담 정보는 교사용');
  }
  assert.equal(await page.locator('#acnote').inputValue(), note);
  assert.equal(await page.locator('#acnoteout').innerText(), note, '화면 줄바꿈 유지');
  assert.equal(await msg.inputValue(), message, '학부모에게 보낼 글 유지');
  assert.equal(await page.locator('body.acprinting,.acpr').count(), 0, '인쇄 종료');
}

async function reports(page) {
  await verifyBook(page);
  await page.click('[data-pr="demo-s5"]');
  assert.ok(await page.getByText(/3주차 모의고사 등 시험 1번의 채점 기록이 없습니다/).isVisible());
  await verifyReport(page, 5, [shortNote], { '주제와 제목': 100, '어법': 50, '빈칸 추론': 0, '순서와 삽입': 100 });
  await page.click('#acnext');
  await verifyReport(page, 2, [longNote, maxNote], { '주제와 제목': 100, '어법': 93, '빈칸 추론': 7, '순서와 삽입': 93 });
  await page.click('#acdemoreturn');
  await page.click('[data-demotab=book]');
  assert.match(await page.locator('[data-graded="demo-s2"]').innerText(), /65점/);
  const tags = [shortNote, longNote.split('\n')[0], maxNote.split('\n')[0], ...corrected.map(r => r.name)];
  const leaked = await page.evaluate(tokens => [localStorage, sessionStorage].some(storage =>
    Object.values(storage).some(value => tokens.some(token => String(value).includes(token)))), tags);
  assert.equal(leaked, false, '학부모 글과 학생 이름을 기기에 남기지 않음');
  await page.reload();
  await page.click('[data-demotab=book]');
  assert.equal(await page.locator('[data-graded]').count(), 0);
  assert.equal(await page.locator('.acbk tr:has([data-bkpr="demo-s2"]) td').nth(3).innerText(), '70');
  await page.click('[data-bkpr="demo-s2"]');
  assert.equal(await page.locator('#acnote').inputValue(), '');
  assert.doesNotMatch(await page.locator('#acmsg').inputValue(), /다음 주 과제|주간 복습/);
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const width of [320, 1280]) {
    const mobile = width < 600;
    const ctx = await browser.newContext({
      viewport: { width, height: mobile ? 700 : 840 }, isMobile: mobile, hasTouch: mobile,
      colorScheme: mobile ? 'dark' : 'light', timezoneId: 'Asia/Seoul',
      offline: true, serviceWorkers: 'block', reducedMotion: 'reduce'
    });
    try {
      const issues = await offline(ctx), page = await ctx.newPage();
      page.setDefaultTimeout(12000);
      page.on('pageerror', err => issues.push(err.message));
      await page.addInitScript(() => {
        window.prints = 0;
        window.print = () => { window.prints++; };
        for (const op of ['open', 'deleteDatabase']) {
          IDBFactory.prototype[op] = () => { throw new Error('체험 중 데이터베이스 사용 금지'); };
        }
      });
      await grade(page);
      await reports(page);
      assert.deepEqual(issues, []);
      console.log(width + 'px 공개 예시 반, 교정 점수, 반 평균, 두 학생의 상담 글과 A4 출력 및 초기화 통과');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
