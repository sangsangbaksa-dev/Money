// 인쇄용 기록지는 계정과 서버 없이 열리고 A4 한 장에 모든 수기 칸이 남아야 한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/academy-week.html', import.meta.url).href;
const stylesheet = new URL('academy-week.css', url).href;
const widths = [240, 320, 390, 540, 768, 795, 796, 1024, 1366];
const fontLimits = [0, 18, 28];

async function checkContents(page) {
  assert.equal(await page.locator('html').getAttribute('lang'), 'ko');
  assert.equal(await page.locator('script,form,input,button,textarea,a,iframe,img,object,embed').count(), 0);
  const text = await page.locator('main').innerText();
  for (const phrase of [
    'A4 단면 1장', '학생 이름, 실제 성적과 연락처는 적지 마세요',
    '가상 답안지 비교', 'A와 B 각 3장', 'B는 도움 없이', '재촬영과 수정 포함',
    '음수면 수능실전이 더 오래', '검수 후 남은 오류나 누락', 'B에서 도움받은 일',
    '실제 한 반의 사용 계획', '예상치만 적어 주세요', '다음 시험',
    '예산을 정하는 분께', '무료일 때만 사용', '아직 모름', '예산 범위', '학원 전체', '세금 기준',
    '시범 운영은 무료', '이후 이용료는 미정', '구매 신청이나 결제 동의로 쓰지 않습니다'
  ]) assert.ok(text.includes(phrase), phrase);
  assert.doesNotMatch(text, /\d[\d,]*\s*원|학생명|전화번호|수험번호|기여이익|손익분기|최소 가격|인건비/);
  assert.deepEqual(await page.locator('h2 span').allTextContents(), ['1일차', '2·4일차', '7일차']);
  assert.equal(await page.locator('.choices .pick').count(), 6);
  assert.deepEqual(await page.locator('.basis .pick').allTextContents(), ['한 반', '학원 전체 개 반', '포함', '별도', '미정']);
  assert.equal(await page.locator('.basis i.short').count(), 1);
  const formula = await page.locator('.equation span').allTextContents();
  assert.deepEqual(formula, ['평소 합계 초', '− 수능실전 합계 초', '− 첫 설정과 연습 초', '= 차이 초']);
  assert.equal(await page.locator('.equation i').count(), 4);
  assert.equal(await page.locator('i.won').count(), 1);
  const columns = ['준비(초)', '채점(초)', '상담(초)', '합계(초)', '재촬영(장)', '수정(칸)'];
  const table = page.locator('table');
  assert.deepEqual(await table.locator('th[scope=col]').allTextContents(), ['묶음', '방식', ...columns]);
  assert.deepEqual(await table.locator('th[scope=rowgroup][rowspan="2"]').allTextContents(), ['2일차 A', '4일차 B']);
  assert.deepEqual(await table.locator('th[scope=row]').allTextContents(), ['평소', '수능실전', '수능실전', '평소']);
  const rows = await table.locator('tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.querySelectorAll('td:empty')].map(cell => cell.dataset.label)));
  assert.deepEqual(rows, Array(4).fill(columns), '모바일 표제와 빈 필기 칸을 확인하세요.');
}

async function checkOverflow(page, label) {
  const failures = await page.evaluate(() => {
    const nodes = document.querySelectorAll('main,header,h1,h2,section,p,dd,th,td,span,footer');
    const tableHead = document.querySelector('thead');
    const cards = getComputedStyle(tableHead).position === 'absolute';
    // 좁은 화면은 표 머리글을 화면 읽기용으로 남기고 각 필기 칸에 단위를 다시 붙인다.
    const clipped = [...nodes].filter(el => !(cards && tableHead.contains(el)) && el.clientWidth &&
      (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
    const terms = [...document.querySelectorAll('.equation span')];
    const lines = new Set(terms.map(el => Math.round(el.getBoundingClientRect().top)));
    if (lines.size !== (cards ? 4 : 1) && (cards || matchMedia('print').matches)) {
      clipped.push(document.querySelector('.equation'));
    }
    if (cards) {
      for (const cell of document.querySelectorAll('td')) {
        if (!getComputedStyle(cell, '::before').content.includes(cell.dataset.label)) clipped.push(cell);
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) clipped.push(document.documentElement);
    return clipped.map(el => el.tagName + '.' + el.className);
  });
  assert.deepEqual(failures, [], label);
}

async function checkPrint(page, label) {
  await page.emulateMedia({ media: 'print' });
  // A4 210×297mm에서 상하 12mm, 좌우 14mm를 뺀 영역을 CSS 픽셀로 환산한다.
  await page.setViewportSize({ width: 688, height: 1032 });
  await checkOverflow(page, label);
  assert.ok(await page.locator('.screen').isHidden());
  const sizes = await page.evaluate(() => {
    const rect = sel => document.querySelector(sel).getBoundingClientRect();
    const cells = [...document.querySelectorAll('td')].map(cell => cell.getBoundingClientRect());
    return {
      bottom: rect('footer').bottom,
      minWidth: Math.min(...cells.map(cell => cell.width)),
      minHeight: Math.min(...cells.map(cell => cell.height)),
      budget: rect('i.won').width, classes: rect('.basis i.short').width
    };
  });
  assert.ok(sizes.bottom <= 1032 && sizes.minWidth >= 68 && sizes.minHeight >= 30 && sizes.budget >= 90 && sizes.classes >= 34,
    label + ' 필기 공간 ' + JSON.stringify(sizes));
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: false });
  const raw = pdf.toString('latin1');
  assert.equal((raw.match(/\/Type\s*\/Page\b/g) || []).length, 1, label + ' 단면 1장');
  const size = raw.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  assert.ok(size && Math.abs(Number(size[1]) - 595) < 2 && Math.abs(Number(size[2]) - 842) < 2, label + ' A4 세로');
  assert.ok(/\/FontFile[23]?\b/.test(raw) && /\/ToUnicode\b/.test(raw), label + ' 글꼴 포함');
  assert.ok(!/\/(Annots|JavaScript|AcroForm)\b/.test(raw), label + ' 정적 인쇄물');
}

for (const minimum of fontLimits) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimum] });
  try {
    const page = await browser.newPage({ offline: true, javaScriptEnabled: false, serviceWorkers: 'block' });
    const requests = [];
    const errors = [];
    page.on('request', request => requests.push(request.url()));
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(url);
    await checkContents(page);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await checkOverflow(page, '화면 폭 ' + width + ', 최소 글자 ' + minimum);
    }
    await checkPrint(page, '최소 글자 ' + minimum);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, [url, stylesheet], '로컬 HTML과 CSS만 필요합니다.');
  } finally {
    await browser.close();
  }
}

console.log('학원용 일주일 비교표 통과 · 화면 폭 ' + widths.length + '종, 최소 글자 ' + fontLimits.length + '종, A4 단면, 오프라인');
