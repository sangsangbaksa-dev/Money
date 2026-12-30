// 두 화면에서 같은 빈 답안 쪽지가 출력되는지 합성 자료로 대조합니다. 출력한 PDF는 메모리에서만 엽니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline:true, serviceWorkers:'block', colorScheme:'dark',
    viewport:{ width:680, height:1016 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    // 실제 페이지의 인쇄 규칙을 함께 불러오되 앱의 입력·다운로드 흐름은 실행하지 않습니다.
    if (u.pathname === '/intro/return.js' || u.pathname === '/intro/packets.js')
      return route.fulfill({ contentType:'text/javascript', body:'' });
    const file = path.resolve(root, '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path:file }).catch(() => route.abort()) : route.abort();
  });
  const example = [{ seat:1, numbers:[8,18] }, { seat:2, numbers:[8,13] }, { seat:3, numbers:[18] }];
  const items = Array.from({ length:25 }, (_, i) => 9975 + i);
  const full = Array.from({ length:100 }, (_, i) => ({ seat:4901 + i, numbers:[...items] }));
  const mixed = full.map(({ seat, numbers }, i) => ({ seat, numbers:numbers.slice(0, i % 25 + 1) }));
  const host = page.locator('#packet-slips');
  async function visit(name) {
    await page.goto(base + '/' + name + '.html');
    await page.evaluate(async () => {
      const { renderPacketSlips } = await import('/js/lib/packet-slip.js');
      const slips = document.createElement('div');
      slips.id = 'packet-slips';
      document.body.append(slips);
      window.render = rows => renderPacketSlips(slips, rows);
      const other = document.createElement('aside');
      other.innerHTML = '<p>비공개 명단과 점수</p>';
      document.body.append(other);
    });
  }
  async function draw(personal, enlarged = false) {
    await page.evaluate(({ personal, enlarged }) => {
      const style = document.createElement('style');
      style.id = 'font-size';
      document.getElementById(style.id)?.remove();
      if (enlarged) {
        style.textContent = 'html,body{font-size:200%!important}.packet-slip{font-size:15pt!important}';
        document.head.append(style);
      }
      document.body.classList.add('packet-slip-print');
      window.render(personal);
    }, { personal, enlarged });
    await page.emulateMedia({ media:'print' });
  }
  async function inspect(data) {
    return page.evaluate(async raw => {
      const lib = await import('/vendor/pdfjs/pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      const task = lib.getDocument({ data:Uint8Array.from(atob(raw), c => c.charCodeAt(0)) });
      try {
        const doc = await task.promise, pages = [];
        for (let index = 1; index <= doc.numPages; index++) {
          const page = await doc.getPage(index);
          const [, , w, h] = page.view;
          const chars = (await page.getTextContent()).items.filter(c => c.str?.trim());
          const clipped = chars.some(c => c.transform[4] < 36 || c.transform[5] < 36 ||
            c.transform[4] + c.width > w - 36 || c.transform[5] + c.height > h - 36);
          pages.push({ w, h, clipped, text:chars.map(c => c.str).join('').replace(/\s+/g, '') });
        }
        return pages;
      } finally { await task.destroy(); }
    }, data.toString('base64'));
  }
  async function verifyCards(personal) {
    assert.equal(await page.locator('body > :visible:not(#packet-slips)').count(), 0, '성적표나 화면 본문이 함께 나오지 않음');
    const output = await host.evaluate(root => Array.from(root.children, card => {
      const full = card.getBoundingClientRect();
      const style = getComputedStyle(card);
      const items = Array.from(card.querySelectorAll('.packet-slip-items > li'));
      return {
        seat:card.querySelector('.packet-slip-seat').textContent,
        numbers:items.map(item => item.textContent),
        safe:card.matches('.packet-slip') && style.breakInside === 'avoid' && style.borderBottomStyle === 'dashed' &&
          full.height < 269 * 96 / 25.4 && ![card, ...card.querySelectorAll('*')].some(el =>
            el.clientWidth && el.scrollWidth > el.clientWidth + 1) && items.every(item => {
              const box = item.querySelector('i').getBoundingClientRect(), label = item.querySelector('span').getBoundingClientRect();
              return box.width >= 49 && box.height >= 37.7 && box.left > label.right && box.right <= full.right &&
                box.top > full.top && box.bottom < full.bottom && getComputedStyle(item.querySelector('i')).borderStyle === 'solid';
            })
      };
    }));
    assert.deepEqual(output, personal.map(({ seat, numbers }) => ({
      seat:'배부 ' + seat + '번', numbers:numbers.map(n => n + '번'), safe:true
    })));
  }
  async function verifyPdf(personal, enlarged) {
    const data = await page.pdf({ preferCSSPageSize:true, printBackground:false });
    const pages = await inspect(data);
    const expected = personal.map(({ seat, numbers }) =>
      '배부' + seat + '번원문번호옆에답을숫자(1~5)로적으세요.' + numbers.map(n => n + '번').join(''));
    const actual = [];
    for (const { w, h, clipped, text } of pages) {
      assert.ok(Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2, 'A4 세로');
      assert.ok(!clipped && text.startsWith('배부'), '쪽 나눔이 학생 사이에만 있고 사방에 여백이 남음');
      actual.push(...text.split(/(?=배부)/));
    }
    assert.deepEqual(actual, expected, '각 쪽지의 원문 번호, 순서, 배부 번호를 실제 PDF와 대조');
    if (personal === example) assert.equal(pages.length, 1);
    if (personal === full) assert.ok(pages.length <= (enlarged ? 50 : 34), '25문항도 한 장에 여러 명씩 인쇄');
  }
  async function invalidCases() {
    const result = await page.evaluate(({ example, full }) => {
      const root = document.getElementById('packet-slips');
      const one = (seat, numbers) => [{ seat, numbers }];
      const invalid = [undefined, null, {}, [], Array(1), [null], [example[0], example[0]], [...example].reverse(),
        [{ ...example[0], name:'비공개' }], [{ ...example[0], answers:[1, 2] }], [{ ...example[0], score:80 }],
        one(0, [2]), one(5001, [2]), one(1.5, [2]), one('1', [2]), one(1, []), one(1, [2, 2]), one(1, [2, 1]),
        one(1, [0]), one(1, [-1]), one(1, [3.5]), one(1, [10000]), one(1, ['1']), one(1, [2, , 5]), one(1, null),
        one(1, ['<b>비공개</b>']), one(1, Array.from({ length:26 }, (_, i) => i + 1)),
        [...one(1, [1]), ...full.slice(0, 1)], [...one(1, [9975]), ...full]];
      return invalid.every(rows => {
        window.render(example);
        try { window.render(rows); }
        catch (err) {
          return !root.childNodes.length && !err.message.includes('비공개');
        }
        return false;
      });
    }, { example, full });
    assert.equal(result, true, '자료가 잘못되면 이전 수업 쪽지까지 모두 제거');
  }
  for (const name of ['packets', 'return']) {
    await visit(name);
    await invalidCases();
    await page.setViewportSize({ width:320, height:780 });
    await page.emulateMedia({ media:'screen' });
    await page.evaluate(rows => {
      window.render(rows);
      document.body.classList.add('packet-slip-print');
    }, example);
    assert.equal(await host.isVisible(), false, '인쇄용 쪽지는 화면에 노출하지 않음');
    await page.setViewportSize({ width:680, height:1016 });
    for (const [rows, large] of [[example, false], [mixed, false], [full, false], [full, true]]) {
      await draw(rows, large);
      await verifyCards(rows);
      await verifyPdf(rows, large);
    }
    await page.evaluate(() => document.body.classList.remove('packet-slip-print'));
    assert.equal(await host.isVisible(), false, '일반 인쇄에서 쪽지 숨김');
    assert.equal(await page.locator('body > aside').last().isVisible(), true);
    await page.emulateMedia({ media:'screen' });
    assert.equal(await page.locator('main#main').isVisible(), true);
  }
  assert.deepEqual(errors, []);
  console.log('✓ 종이 교재 답안 쪽지 · 두 화면 인쇄 분리, 잘못된 배부표 거부, 100명 2,500문항 A4·확대 출력 대조');
} finally { await browser.close(); }
