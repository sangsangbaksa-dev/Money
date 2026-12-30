// 운영 시연 자료는 실제 편집기가 만든 출력물을 씁니다. 공개 예시 반과 번들 원문만 읽습니다.
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const expected = [[1, 18], [2, 13, 18], [3, 8], [4, 8, 13, 18], [6, 8, 13, 18], [8, 13, 18]];

export async function packetExample(browser, check = false) {
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.setDefaultTimeout(14000);
  page.on('pageerror', e => errors.push(e.message));
  await ctx.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    const file = resolve(pub, '.' + u.pathname);
    const allowed = /^\/(?:worksheet\.html|icons\/logo\.svg|intro\/[\w.-]+|css\/clip-[a-z]+\.css|js\/[\w./-]+\.js|vendor\/pdfjs\/[\w./-]+|handouts\/english-review\.pdf)$/;
    if (u.origin !== base || req.method() !== 'GET' || req.postData() || u.search || !allowed.test(u.pathname) ||
        !file.startsWith(resolve(pub) + sep)) {
      errors.push('지정 자료 밖의 요청');
      return route.abort();
    }
    return route.fulfill({ path: file, ...(file.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) });
  });
  const at = id => page.locator('#clip-' + id);
  const ready = () => at('print:enabled').waitFor();
  try {
    await page.goto(base + '/worksheet.html');
    await page.locator('#ws-example:enabled').waitFor();
    const people = await page.evaluate(async () => {
      const { demoClass } = await import('/js/domain/academy-demo.js');
      const { personalReview } = await import('/js/domain/academy-personal.js');
      const { openPacketExample } = await import('/js/lib/clip-example.js');
      const { roster, data } = demoClass(), x = data.exams[0];
      const { personal } = personalReview(x, roster, data.results[x.id], [8, 13, 18], true);
      await openPacketExample(personal, () => true);
      return personal.map(({ seat, numbers }) => [seat, ...numbers]);
    });
    assert.deepEqual(people, expected);
    await ready();
    assert.equal(await at('kind').inputValue(), 'personal');
    assert.equal(await at('scope').inputValue(), 'batch');
    assert.equal(await at('margin').inputValue(), 'compact');
    const status = page.locator('.clip-print-status');
    assert.equal(await status.innerText(), 'A4 · 6명 · 6쪽');
    if (check) {
      await at('margin').selectOption('normal');
      await ready();
      assert.equal(await status.innerText(), 'A4 · 6명 · 8쪽');
      assert.equal(await at('reduce').innerText(), '여백을 좁혀 2쪽 줄이기');
      await at('scope').selectOption('one');
      await ready();
      assert.ok(await at('reduce').isHidden());
      await at('scope').selectOption('batch');
      await ready();
      await at('reduce').click(); await ready();
      assert.ok(await at('reduce').isHidden());
      assert.equal(await status.innerText(), 'A4 · 6명 · 6쪽');
    }
    await page.evaluate(() => { window.print = () => {}; });
    await at('print').click();
    await page.emulateMedia({ media: 'print' });
    const sheets = await page.locator('#clip-print-root .clip-print-page').allInnerTexts();
    assert.equal(await page.title(), '개인 복습지');
    assert.deepEqual(sheets.map(text => [...text.matchAll(/(?:배부 번호|원문)\s*(\d+)/g)].map(m => +m[1])), expected);
    assert.doesNotMatch(sheets.join(''), /학생|성명|정답|점수|학원|인쇄|주차/);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 6);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    if (check) {
      await at('back').click();
      assert.deepEqual(await page.locator('.clip-row span').allTextContents(), ['8번 · 1쪽', '13번 · 1쪽', '18번 · 1쪽']);
      await at('review').click(); await ready();
      assert.equal(await at('kind').inputValue(), 'common');
      assert.equal(await at('margin').inputValue(), 'normal');
      await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
      assert.equal(await at('sheet').count(), 0);
    }
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    return pdf;
  } finally { await ctx.close(); }
}
