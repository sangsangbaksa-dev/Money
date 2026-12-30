// node scripts/verify-academy-portable.mjs <단일 시연 HTML 경로>
// 학생 자료나 실제 프린터를 쓰지 않는다. 브라우저에는 지정한 HTML 한 파일만 허용한다.
import assert from 'node:assert/strict';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const input = process.argv[2];
const html = /\.html?$/i, remote = /^(?:[\\/]{2}|[a-z][a-z\d+.-]*:\/\/)/i;
assert.ok(input && html.test(input) && !remote.test(input), '로컬 단일 HTML 경로가 필요합니다.');
const file = await realpath(resolve(input)).catch(() => null);
assert.ok(file && html.test(file) && !remote.test(file), '로컬 HTML 파일을 찾을 수 없습니다.');
const url = pathToFileURL(file);
assert.ok(!url.host && (await stat(file)).isFile(), '로컬 HTML 파일을 지정하세요.');
const { chromium } = createRequire(import.meta.url)('playwright');
const isolated = { offline: true, serviceWorkers: 'block', acceptDownloads: false, locale: 'ko-KR', reducedMotion: 'reduce' };
const compact = text => text.normalize('NFC').replace(/\s+/g, '');
const names = ['김민준', '이서연', '박지호', '최하은', '정우진', '강지민', '윤서준', '한예린'];
const lines = ['주간 복습', ...Array.from({ length: 36 }, (_, i) => (i + 1) + '번 해석')].join('\n');
const note = lines + ' · <복습> & 예문 읽기'.repeat(6).slice(0, 299 - lines.length) + '끝';
assert.equal(note.length, 300);

// 검사 도구용 별도 빈 문서에 PDF.js를 메모리로 넘긴다. 시연 HTML은 이 모듈들을 읽지 않는다.
async function pdfReader(browser) {
  const reader = await browser.newPage(isolated);
  await reader.route('**/*', route => route.abort());
  const modules = await Promise.all(['pdf.min.mjs', 'pdf.worker.min.mjs'].map(file =>
    readFile(new URL('../public/vendor/pdfjs/' + file, import.meta.url), 'utf8')));
  await reader.evaluate(async ([api, worker]) => {
    const moduleURL = source => URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const lib = await import(moduleURL(api));
    lib.GlobalWorkerOptions.workerSrc = moduleURL(worker);
    window.inspect = async encoded => {
      const task = lib.getDocument({ data: Uint8Array.from(atob(encoded), c => c.charCodeAt(0)) });
      try {
        const doc = await task.promise, sheet = await doc.getPage(1);
        const [, , w, h] = sheet.view;
        const chars = (await sheet.getTextContent()).items.filter(c => c.str?.trim());
        const clipped = chars.some(c => c.transform[4] < -1 || c.transform[5] < -1 ||
          c.transform[4] + c.width > w + 1 || c.transform[5] + c.height > h + 1);
        return { pages: doc.numPages, w, h, clipped, text: chars.map(c => c.str).join('') };
      } finally { await task.destroy(); }
    };
  }, modules);
  return pdf => reader.evaluate(data => window.inspect(data), pdf.toString('base64'));
}

async function lock(ctx, page) {
  const issues = [];
  let permitted = false, visits = 0;
  await ctx.routeWebSocket('**/*', ws => { issues.push('웹소켓'); return ws.close(); });
  await ctx.route('**/*', route => {
    const r = route.request();
    if (permitted && r.url() === url.href && r.method() === 'GET' && r.isNavigationRequest() && r.frame() === page.mainFrame()) {
      permitted = false;
      visits++;
      return route.continue();
    }
    issues.push('허용하지 않은 요청 ' + r.resourceType());
    return route.abort();
  });
  ctx.on('page', extra => { issues.push('새 창'); void extra.close(); });
  page.on('download', file => { issues.push('파일 저장'); void file.cancel(); });
  page.on('dialog', d => { issues.push('대화 상자'); void d.dismiss(); });
  page.on('pageerror', e => issues.push('실행 오류 ' + e.name));
  await page.addInitScript(() => {
    const state = window.portableCheck = { issues: [], prints: 0 };
    const denied = label => () => { state.issues.push(label); throw Error(label); };
    window.print = () => { state.prints++; };
    window.open = denied('새 창');
    navigator.sendBeacon = denied('전송');
    addEventListener('securitypolicyviolation', () => state.issues.push('콘텐츠 정책 위반'));
    if (navigator.clipboard) navigator.clipboard.writeText = denied('클립보드');
    if (navigator.storage?.getDirectory) navigator.storage.getDirectory = denied('파일 저장소');
    // 공유 기능이 있는 기기에서도 시연용 메뉴가 생기지 않아야 한다.
    Object.defineProperty(navigator, 'share', { value: denied('공유') });
    for (const [proto, methods] of [[Storage.prototype, ['setItem', 'removeItem', 'clear']],
      [IDBFactory.prototype, ['open', 'deleteDatabase']], [CacheStorage.prototype, ['open', 'delete']]]) {
      for (const op of methods) proto[op] = denied('저장소 ' + op);
    }
  });
  const visit = async (restart = false) => {
    permitted = true;
    if (restart) await Promise.all([page.waitForEvent('load'), page.click('#acdemoback')]);
    else if (visits) await page.reload();
    else await page.goto(url.href);
    assert.equal(permitted, false, '지정한 HTML을 읽어야 함');
  };
  const check = async where => {
    const found = await page.evaluate(() => {
      const issues = [...window.portableCheck.issues];
      if (localStorage.length || sessionStorage.length || document.cookie) issues.push('기기 저장');
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('가로 스크롤');
      for (const el of document.querySelectorAll('h1,h2,h3,p,button,td,th')) {
        if (!el.clientWidth) continue;
        // 화면 낭독용 제목은 원래 1px로 잘라 숨긴다. 실제 보이는 제목은 계속 검사한다.
        if (el.matches('h2.vh') && el.clientWidth === 1 && getComputedStyle(el).clipPath === 'inset(50%)') continue;
        if (el.scrollWidth > el.clientWidth + 2) issues.push('글자 잘림 ' + el.tagName + '#' + el.id);
        const box = el.getBoundingClientRect();
        if (!el.closest('table') && (box.left < -1 || box.right > innerWidth + 1)) issues.push('화면 밖 ' + el.id);
      }
      const controls = document.querySelectorAll('iframe,form,input[type=file],a[href]:not([href^="#"]),[download],' +
        '[target="_blank"],#accopy,#acshare,#acsmsgo,#acsms,#acprall,#acbkcsv,#acbkpr,[data-demo-start]');
      if (controls.length) issues.push('사용 금지 요소 ' + controls[0].tagName + '#' + controls[0].id);
      for (const btn of document.querySelectorAll('button,a,[role=button]')) {
        if (/QR|공유|문자 앱|로그인|가입|결제|내 반 만들기|구독|광고/i.test(btn.innerText + ' ' + btn.ariaLabel)) issues.push('외부 기능');
      }
      return issues;
    });
    assert.deepEqual([...issues, ...found], [], where);
    assert.equal(ctx.pages().length, 1);
    assert.equal(page.url().split('#')[0], url.href);
  };
  return { visit, check, count: () => visits };
}

async function fresh(page, check) {
  await page.locator('#acscansave').waitFor();
  const badge = page.locator('#portable-top');
  assert.ok(await badge.isVisible());
  assert.match(await badge.innerText(), /오프라인/);
  assert.equal(await page.locator('#acdemoback').innerText(), '처음부터');
  assert.equal(await page.locator('[data-demotab][aria-pressed=true]').getAttribute('data-demotab'), 'scan');
  const rows = page.locator('.acscan[data-k]');
  assert.deepEqual(await rows.locator('select').evaluateAll(a => a.map(s => s.value)), ['demo-s1', 'demo-s2', 'demo-s3']);
  assert.deepEqual(await rows.evaluateAll(a => a.map(row => row.classList.contains('warn'))), [false, true, true]);
  assert.equal(await rows.locator('.acpeek').count(), 3);
  assert.equal(await page.locator('#acscansave').innerText(), '검토할 답안지 보기');
  await check('가상 사진 3장 판독');
  return rows.locator('input').evaluateAll(list => list.map(el => el.value));
}

async function grade(page, check) {
  const step = page.locator('#acscansave');
  await step.click();
  const label = page.locator('.accheck b');
  assert.equal(await label.count(), 2);
  assert.match(await label.nth(0).innerText(), /8번.*흐/);
  assert.match(await label.nth(1).innerText(), /15번.*빈/);
  for (const [q, answer] of [[8, 2], [15, 0], [12, 0]]) {
    if (q === 12) {
      await step.click();
      assert.match(await label.innerText(), /12번.*(두|겹|여러)/);
    }
    const image = page.locator('.accheck svg[data-q="' + q + '"] image');
    assert.match(await image.getAttribute('href'), /^(blob:|data:image)/);
    assert.ok(await image.isVisible());
    const pick = page.locator('[data-set="' + q + '"][data-v="' + answer + '"]');
    await pick.click();
    assert.equal(await pick.getAttribute('aria-pressed'), 'true');
    await check('문항 교정 ' + q);
  }
  assert.equal(await step.innerText(), '예시 성적표 보기');
  await step.click();
  await page.locator('[data-graded="demo-s2"]').waitFor();
  await check('교정 결과');
  assert.deepEqual(await page.locator('[data-graded]').allTextContents(), ['김민준 95점', '이서연 65점', '박지호 80점']);
  const table = page.getByRole('table', { name: '누적 성적표' });
  assert.equal(await table.locator('tbody tr').count(), 8);
  for (const [id, cells] of [[2, ['이서연', '80', '75', '65', '73']], [3, ['박지호', '65', '75', '80', '73']]]) {
    const row = table.locator('tbody tr:has([data-bkpr="demo-s' + id + '"])');
    assert.deepEqual(await row.evaluate(r => [...r.cells].slice(0, 5).map(c => c.innerText.trim())), cells);
  }
  const totals = table.locator('tfoot tr');
  assert.deepEqual(await totals.first().locator('th').allTextContents(), ['반 평균', '71', '69', '65']);
  assert.deepEqual(await totals.last().locator('th').allTextContents(), ['채점', '7/7', '8/8', '7/8']);
}

async function report(page, check, inspect) {
  await page.click('[data-demotab=parent]');
  await check('학부모 상담 순서');
  const list = page.getByRole('table', { name: '학부모 상담 순서' });
  const order = await list.locator('[data-pr]').allTextContents();
  assert.deepEqual(order, [6, 4, 5, 2, 7, 8, 3, 1].map(i => names[i - 1]));
  await list.locator('[data-pr="demo-s2"]').click();
  const card = page.locator('#acpr1');
  assert.equal(await card.locator('h2').innerText(), '이서연 학습 리포트');
  assert.equal(await card.locator('.aconesc b').innerText(), '73');
  const scores = card.getByRole('table', { name: '시험별 점수와 반 평균' }).locator('tbody tr');
  const week = await scores.last().evaluate(row => [...row.cells].slice(1).map(c => c.innerText.trim()));
  assert.deepEqual(week, ['3주차 모의고사', '65/100 (65%)', '65%']);
  assert.equal(await card.locator('.acplan li').count(), 4);
  assert.equal(await page.locator('#acnote').getAttribute('autocomplete'), 'off');
  assert.equal(await page.locator('#acnote').getAttribute('spellcheck'), 'false');
  await page.fill('#acnote', note);
  assert.equal(await page.locator('#acnoteout').innerText(), note);
  const message = await page.inputValue('#acmsg');
  assert.ok(message.includes('이서연 학생 학습 리포트') && message.includes('65/100점') && message.includes(note));
  assert.ok(await page.locator('#acmsg').evaluate(el => el.readOnly));
  for (const name of names.filter(n => n !== names[1])) assert.ok(!message.includes(name), '안내문에 다른 학생 제외');
  await check('상담표');
  const visible = compact(await card.innerText());
  const before = await page.evaluate(() => window.portableCheck.prints);
  assert.equal(before, 0, '인쇄 전 자동 실행 없음');
  await page.click('#acprp');
  await page.waitForFunction(n => window.portableCheck.prints === n + 1, before);
  try {
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app > :visible:not(#acpr1),button:visible,a:visible,textarea:visible').count(), 0);
    const result = await inspect(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    assert.equal(result.pages, 1, '인쇄 1쪽');
    assert.ok(Math.abs(result.w - 595) < 2 && Math.abs(result.h - 842) < 2 && !result.clipped, 'A4 용지 안에 인쇄');
    const printed = compact(result.text);
    for (const name of names.filter(n => n !== names[1])) assert.ok(!printed.includes(name), '다른 학생 정보');
    assert.doesNotMatch(printed, /선생님전용|상담때이야기|공유|다음학생|문자파일|학부모연락처/);
    assert.equal(printed.replace(/[·•ㆍ‧∙⋅]/g, ''), visible.replace(/[·•ㆍ‧∙⋅]/g, ''), '이 학생의 상담표와 메모만 인쇄');
  } finally {
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  }
  assert.equal(await page.locator('body.acprinting,.acpr').count(), 0);
  await page.click('#acnext');
  assert.notEqual(await card.locator('h2').innerText(), '이서연 학습 리포트');
  assert.equal(await page.inputValue('#acnote'), '');
  assert.doesNotMatch(await page.inputValue('#acmsg'), /주간 복습|이서연/);
  await page.click('#acdemoreturn');
  await page.click('[data-demotab=book]');
  assert.equal(await page.locator('[data-graded="demo-s2"]').innerText(), '이서연 65점');
  await check('상담 뒤 예시 반');
}

async function ungraded(page, check) {
  await page.click('[data-demotab=book]');
  assert.equal(await page.locator('[data-graded]').count(), 0);
  const row = page.locator('.acbk tr:has([data-bkpr="demo-s2"])');
  assert.equal(await row.locator('td').nth(3).innerText(), '70');
  await row.locator('[data-bkpr]').click();
  assert.equal(await page.inputValue('#acnote'), '');
  assert.equal(await page.locator('#acnoteout').innerText(), '');
  await page.click('#acback');
  await check('원래 성적·메모 복구');
}

async function retests(page, check, graded) {
  const panel = page.locator('#acfollow + #acmany');
  await panel.locator(':scope > summary').click();
  const first = panel.locator('#acmany-base');
  assert.equal(await first.inputValue(), '', '새 성적표에 이전 선택이 남지 않음');
  await first.selectOption(await first.getByRole('option', { name: /1주차/ }).getAttribute('value'));
  await panel.locator('#acmany-all').click();
  await panel.getByRole('button', { name: '재시험 2개 비교하기' }).click();
  const report = panel.locator('#acmany-report');
  await report.getByText('보강할 유형').waitFor();
  assert.match(await report.getByRole('status').innerText(), /비교 7명.*제외 1명/);
  const row = name => report.locator('li').filter({ hasText: name });
  assert.match(await row(names[1]).innerText(), graded ? /어법 · 5\/5 → 4\/5/ : /어법 · 5\/5 → 5\/5/);
  assert.match(await row(names[4]).innerText(), /2주차 모의고사/);
  await report.getByText('비교에서 제외한 학생 1명').click();
  assert.match(await row(names[7]).innerText(), /본시험 기록 없음/);
  await check(graded ? '사진 교정 반영 후 재시험 비교' : '원래 재시험 성적 복구');
}

async function followup(page, check, inspect) {
  await page.locator('#acfollow > summary').click();
  await page.locator('#acf-slips:enabled').waitFor();
  assert.match(await page.locator('#acfollow [role=status]').innerText(), /7명 중 4명/);
  const key = compact(await page.locator('#acfollow .acf-mark').innerText());
  assert.ok(key.startsWith('대조') && key.length > 6);
  await check('두 시험의 반복 오답');
  const before = await page.evaluate(() => window.portableCheck.prints);
  await page.click('#acf-slips');
  await page.waitForFunction(n => window.portableCheck.prints === n + 1, before);
  try {
    await page.emulateMedia({ media: 'print' });
    const result = await inspect(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    assert.equal(result.pages, 1, '학생별 복습지 4장 한 쪽');
    assert.ok(Math.abs(result.w - 595) < 2 && Math.abs(result.h - 842) < 2 && !result.clipped, '복습지가 A4 안에 들어감');
    const printed = compact(result.text);
    assert.equal(printed.split(key).length - 1, 4, '각 복습지에 교사용 화면과 같은 대조 기호');
    assert.deepEqual(printed.match(/학생\d{2}/g), ['학생02', '학생04', '학생06', '학생08']);
    for (const name of names) assert.ok(!printed.includes(name), '복습지에 학생 이름 제외');
    assert.doesNotMatch(printed, /학부모|성적표|점수|연락처|demo-|\d+점|여러재시험|보강할유형|본시험기록없음/);
  } finally {
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  }
  assert.equal(await page.locator('body.acprinting,.acpr').count(), 0);
  await check('학생별 복습지 인쇄 뒤');
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const inspect = await pdfReader(browser);
  for (const width of [320, 1280]) {
    const mobile = width < 600;
    const ctx = await browser.newContext({ ...isolated, viewport: { width, height: mobile ? 700 : 840 },
      isMobile: mobile, hasTouch: mobile, colorScheme: mobile ? 'dark' : 'light' });
    try {
      const page = await ctx.newPage();
      page.setDefaultTimeout(9000);
      const { visit, check, count } = await lock(ctx, page);
      await visit();
      const original = await fresh(page, check);
      const reset = async () => assert.deepEqual(await fresh(page, check), original, '원래 판독값 복구');
      await grade(page, check);
      await retests(page, check, true);
      await report(page, check, inspect);
      await visit(true);
      await reset();
      await ungraded(page, check);
      await retests(page, check, false);
      await followup(page, check, inspect);
      await page.click('[data-demotab=scan]');
      await page.click('#acscansave');
      await page.click('[data-set="8"][data-v="2"]');
      const edited = await page.locator('.acscan[data-k="1"] input').inputValue();
      assert.notEqual(edited, original[1]);
      await page.click('#acback');
      await page.locator('#guide[open]').waitFor();
      assert.match(await page.locator('#guide').innerText(), /가상/);
      assert.match(await page.locator('#guide').innerText(), /여러 재시험 모아 보기.*1주차.*전체 선택/);
      await check('파일 안 안내');
      await page.click('#guide-close');
      assert.equal(await page.locator('#guide').isVisible(), false);
      assert.equal(await page.locator('.acscan[data-k="1"] input').inputValue(), edited, '진행 안내 뒤 교정값 보존');
      await page.click('#acdemoretry');
      await reset();
      await page.click('[data-demotab=book]');
      await page.click('[data-bkpr="demo-s2"]');
      await page.fill('#acnote', note);
      await check('새로고침 전 입력');
      await visit();
      await reset();
      await ungraded(page, check);
      assert.equal(count(), 3, '최초 열기·처음부터·새로고침만 허용');
      console.log(width + 'px 오프라인 사진 판독·교정, 성적표와 재시험 비교, 복습지 4장과 상담표 A4 인쇄, 초기화, 외부 요청·저장 없음 통과');
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
