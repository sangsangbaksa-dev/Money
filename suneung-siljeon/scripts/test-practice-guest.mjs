// 가입 없이 푸는 공통수학. 새 브라우저에서 공개 정적 파일만 로컬로 제공한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { practiceItems, practiceChanges } from '../public/intro/practice-items.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', entry = base + '/practice.html';

// 정답 필드를 쓰지 않고 문제의 조건으로 값을 구한다. 카드와 집합은 수를 직접 세어 본다.
const range = n => Array.from({ length: n }, (_, i) => i + 1);
const cards = range(999).filter(x => /^[0-4]{3}$/.test(String(x)) && new Set(String(x)).size === 3);
const remainder = (b, c, r) => (r - 2 ** 3 + b * 2 ** 2 - c) / 2;
const quadratic = (u, v, y0, x) => y0 * (x - u) * (x - v) / (u * v);
const circle = (h, k, a, b, c) => h ** 2 + k ** 2 - (a * h + b * k + c) ** 2 / (a ** 2 + b ** 2);
const onlyOne = (n, a, b) => range(n).filter(x => (x % a === 0) !== (x % b === 0)).length;
// f(x)=2x+b, g(x)=x²+c이면 2x²+4bx+b²−c−b=0. 두 근의 제곱 합은 (근의 합)²−2×근의 곱.
const squares = (b, c) => (-2 * b) ** 2 - (b ** 2 - c - b);
function verify(items, values) {
  assert.equal(items.length, 6);
  return items.map(({ choices, answer }, i) => {
    const options = choices.map(s => Number(s.replace('−', '-')));
    assert.equal(options.length, i < 4 ? 5 : 0);
    const expected = i < 4 ? options.indexOf(values[i]) + 1 : values[i];
    if (i < 4) assert.equal(options.filter(x => x === values[i]).length, 1);
    assert.equal(Number(answer), expected, (i + 1) + '번 검산');
    return expected;
  });
}
const correct = {
  original: verify(practiceItems, [remainder(3, 4, 10), cards.filter(n => n % 2 === 0).length,
    quadratic(-1, 5, 5, 3), circle(2, -3, 3, 4, -9), onlyOne(40, 3, 5), squares(-1, 5)]),
  change: verify(practiceChanges, [remainder(2, 1, 9), cards.filter(n => n % 2 === 1).length,
    quadratic(1, 5, -5, 4), circle(3, 4, 1, 0, -1), onlyOne(36, 4, 6), squares(1, 8)])
};
async function offline(ctx) {
  const unexpected = [];
  await ctx.routeWebSocket('**/*', socket => { unexpected.push('웹소켓'); return socket.close(); });
  await ctx.route('**/*', route => {
    const request = route.request(), { origin, pathname } = new URL(request.url());
    const file = path.resolve(root, '.' + pathname);
    const allowed = pathname === '/practice.html' || /\.(?:js|css|woff2?|ttf|svg|png|ico|webp|avif)$/.test(file);
    const asset = ['document', 'script', 'stylesheet', 'font', 'image'].includes(request.resourceType());
    if (origin !== base || request.method() !== 'GET' || !file.startsWith(root) || !asset || !allowed) {
      unexpected.push(request.resourceType());
      return route.abort();
    }
    return route.fulfill({ path: file }).catch(() => { unexpected.push('정적 파일 누락'); return route.abort(); });
  });
  return unexpected;
}
async function records(page, existing) {
  // 빈 프로필에 합성 기록이 있는 경우도 재현한다. 잠시 썼다가 지워도 감지한다.
  const sample = existing ? '[{"id":"synthetic","score":3}]' : null;
  await page.addInitScript(seed => {
    if (seed && localStorage.getItem('md.recs') === null) localStorage.setItem('md.recs', seed);
    window.storageChanges = 0;
    for (const [api, methods] of [[Storage, ['setItem', 'removeItem', 'clear']],
      [IDBFactory, ['open', 'deleteDatabase']], [CacheStorage, ['open', 'delete']]]) {
      for (const key of methods) {
        const original = api.prototype[key];
        api.prototype[key] = function (...args) {
          window.storageChanges++;
          return original.apply(this, args);
        };
      }
    }
  }, sample);
  return async () => {
    const state = await page.evaluate(async () => [
      Object.keys(localStorage), localStorage.getItem('md.recs'), sessionStorage.length,
      (await indexedDB.databases()).length, (await caches.keys()).length,
      window.storageChanges, document.querySelectorAll('input:not([name=mine]),textarea,select,[contenteditable=true]').length
    ]);
    assert.deepEqual(state, [existing ? ['md.recs'] : [], sample, 0, 0, 0, 0, 0]);
    assert.deepEqual(await page.context().cookies(), []);
    assert.equal(page.url(), entry);
  };
}
async function layout(page, where) {
  const bad = await page.evaluate(width => {
    const report = [];
    if (Math.max(innerWidth, document.documentElement.scrollWidth) > width + 1) report.push('가로 스크롤');
    const target = 'h1,h2,h3,p,label,button,summary,details,[data-problem],[data-result],[data-summary],svg,math,.katex';
    for (const node of document.querySelectorAll(target)) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const over = node.clientWidth && node.scrollWidth > node.clientWidth + 2;
      if (box.left < -1 || box.right > width + 1 || over) report.push(node.localName);
    }
    if (/\$\$|\\(?:frac|sqrt|begin|left|right|times|cdot)|[\uFFFD]/.test(document.body.innerText)) report.push('수식 깨짐');
    return report;
  }, page.viewportSize().width);
  assert.deepEqual(bad, [], where + ' 표시 오류 ' + bad.join(', '));
}
async function tabTo(page, selector) {
  for (let count = 0; count < 24; count++) {
    if (await page.evaluate(s => document.activeElement.matches(s), selector)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('키보드로 접근할 수 없음 ' + selector);
}
async function practice(page, width) {
  const keyboard = width === 1280, checkRecords = await records(page, width === 390);
  const activate = async (selector, key = 'Enter') => {
    if (keyboard) {
      await tabTo(page, selector);
      await page.keyboard.press(key);
    } else await page.locator(selector).tap();
  };
  const retried = new Set(), solved = new Set();
  let attempts = 0, variants = 0;
  const result = page.locator('[data-result]'), summary = page.locator('[data-summary]');
  const mine = 'input[name=mine]', input = page.locator(mine);
  const expectProblem = async (number, mode) => {
    const question = page.locator('[data-problem][data-n="' + number + '"][data-mode="' + mode + '"]');
    await question.waitFor({ state: 'visible' });
    const data = (mode === 'change' ? practiceChanges : practiceItems)[number - 1];
    assert.equal(await question.locator('#prompt').textContent(), data.prompt);
    assert.deepEqual(await question.locator('label b').allTextContents(), data.choices);
    const plot = question.locator('svg[role=img]');
    assert.equal(await plot.isVisible(), number === 3 && mode === 'original');
    if (await plot.isVisible()) {
      assert.match(await plot.getAttribute('aria-label'), /−1.*5.*5/);
      // 3번의 실제 곡선이 두 근, y절편과 계산한 (3, 8)을 지나는지 좌표를 대조한다.
      const deviation = await plot.evaluate(svg => {
        const path = svg.querySelector('.curve');
        const points = [...svg.querySelectorAll('circle')].map(p => [p.cx.baseVal.value, p.cy.baseVal.value]);
        const [[left, axis], [origin, five], [right]] = points.sort((a, b) => a[0] - b[0]);
        points.push([origin + (right - left) / 2, axis - (axis - five) * 8 / 5]);
        return Math.max(...points.map(([x, y]) => {
          let lo = 0, hi = path.getTotalLength();
          for (let i = 0; i < 18; i++) {
            const mid = (lo + hi) / 2;
            if (path.getPointAtLength(mid).x < x) lo = mid; else hi = mid;
          }
          return Math.abs(path.getPointAtLength(hi).y - y);
        }));
      });
      assert.ok(deviation < 0.5, '3번 그래프와 문제의 좌표 불일치');
    }
    assert.ok(await result.isHidden());
    assert.ok(await summary.isHidden());
    assert.ok(await page.locator('details[data-explain]').isHidden());
    assert.ok(await page.locator('[data-change]').isHidden());
    assert.equal(await input.count(), number <= 4 ? 5 : 1);
    if (number <= 4) {
      assert.deepEqual(await input.evaluateAll(nodes => nodes.filter(n => n.type === 'radio').map(n => n.value)),
        ['1', '2', '3', '4', '5']);
      assert.equal(await page.locator(mine + ':checked').count(), 0);
    } else {
      assert.ok(await input.evaluate(x => ['text', 'number', 'tel'].includes(x.type)));
      assert.equal(await input.inputValue(), '');
    }
    await layout(page, width + 'px ' + mode + ' ' + number);
  };
  const solve = async (n, right, mode = 'original') => {
    await expectProblem(n, mode);
    if (keyboard && n === 5 && await page.locator('[data-mark]').isEnabled()) {
      await activate('[data-mark]');
      await expectProblem(n, mode);
      await tabTo(page, mine);
      await page.keyboard.type('1.5');
      await activate('[data-mark]');
      assert.ok(await result.isHidden());
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
    }
    const expected = correct[mode][n - 1];
    const answer = right ? expected : n <= 4 ? expected % 5 + 1 : expected === 1 ? 2 : 1;
    if (n <= 4) {
      const option = mine + '[value="' + answer + '"]';
      if (keyboard) {
        await tabTo(page, mine);
        await page.keyboard.press('Space');
        for (let i = 1; i < answer; i++) await page.keyboard.press('ArrowRight');
      } else await activate('label:has(' + option + ')');
      assert.ok(await page.locator(option).isChecked());
    } else {
      if (keyboard) await tabTo(page, mine);
      else await input.tap();
      // 017·007은 정수 17·7과 같고, 000은 0이므로 두 문제 모두 오답이다.
      const digits = !right && mode === 'original' ? '000' :
        right && (keyboard || mode === 'change') ? String(answer).padStart(3, '0') : String(answer);
      await page.keyboard.type(digits);
      assert.equal(await input.inputValue(), digits);
    }
    await activate('[data-mark]');
    await result.waitFor({ state: 'visible' });
    assert.equal(await result.locator('h3').textContent(), right ? '정답입니다.' : '오답입니다.');
    if (mode === 'change') variants++;
    else {
      attempts++;
      if (right) solved.add(n);
      else retried.add(n);
    }
    assert.equal(await page.locator('#progress').innerText(), solved.size + ' / 6문제 정답');
    assert.equal(await page.locator('#steps .done').count(), solved.size);
    assert.equal(await page.locator('[data-change]').isVisible(), !right && mode === 'original');
    assert.ok(await summary.isHidden());
    assert.ok(await page.locator('[data-next]').isEnabled());
    const detail = page.locator('details[data-explain]');
    if (keyboard && n === 1 && await detail.evaluate(x => x.open)) {
      await activate('details[data-explain] summary', 'Space');
      assert.ok(!await detail.evaluate(x => x.open));
    }
    if (!await detail.evaluate(x => x.open)) await activate('details[data-explain] summary', 'Space');
    const q = (mode === 'change' ? practiceChanges : practiceItems)[n - 1];
    const label = n <= 4 ? '①②③④⑤'[expected - 1] + ' ' + q.choices[expected - 1] : String(expected);
    assert.equal(await detail.locator('strong').innerText(), '정답 ' + label);
    assert.equal(await detail.locator('p').last().innerText(), q.explanation);
    await layout(page, width + 'px ' + mode + ' ' + n + ' 해설');
    await checkRecords();
  };

  await page.goto(entry);
  assert.match(await page.locator('.return').innerText(), /답안은.*사라집니다/);
  await expectProblem(1, 'original');
  await checkRecords();
  if (await page.locator('[data-mark]').isEnabled()) {
    await activate('[data-mark]');
    await expectProblem(1, 'original');
  }
  if (width === 320) {
    // 1번을 세 번 틀려도 빠지지 않아야 하며, 두 번째 오답은 함께 남은 5번 뒤로 간다.
    for (const [n, right] of [[1,false],[2,true],[3,true],[4,true],[5,false],[6,true],[1,false],[5,true],[1,false],[1,true]]) {
      await solve(n, right);
      await activate('[data-next]');
    }
  } else {
    for (let n = 1; n <= 6; n++) {
      // 변형을 맞히든 틀리든 해당 원문을 다시 풀어야 완료된다.
      if (width === 390) {
        for (const variantRight of [true, false]) {
          await solve(n, false);
          await activate('[data-change]');
          await solve(n, variantRight, 'change');
          await activate('[data-next]');
        }
      }
      await solve(n, true);
      await activate('[data-next]');
    }
  }

  await summary.waitFor({ state: 'visible' });
  assert.equal(solved.size, 6);
  assert.ok((await summary.innerText()).includes('처음에 ' + (6 - retried.size) + '문제'));
  assert.deepEqual(await summary.locator('dd').allTextContents(), [attempts + '회', variants + '회']);
  assert.deepEqual(await summary.locator('li').allTextContents(),
    practiceItems.filter(q => retried.has(q.n)).map(q => q.n + '번 · ' + q.concept));
  assert.match(await summary.innerText(), /무료로 가입하면 내 문제지와 복습 기록을 저장/);
  assert.equal(await summary.locator('a[href="handouts/math-key.pdf"]').count(),1);
  assert.ok(await page.locator('[data-problem]').isHidden());
  const signup = summary.locator('a').filter({ hasText: /가입|로그인|기록|계정|시작/ }).first();
  assert.ok(await signup.isVisible());
  const destination = new URL(await signup.getAttribute('href'), entry);
  assert.equal(destination.origin, base);
  assert.equal(destination.href, base + '/#workbook');
  await layout(page, width + 'px 결과');
  await checkRecords();
  await activate('[data-restart]');
  solved.clear();
  assert.equal(await page.locator('#progress').innerText(), '0 / 6문제 정답');
  await expectProblem(1, 'original');
  await solve(1, false);
  await activate('[data-next]');
  await expectProblem(2, 'original');
  await checkRecords();
  await page.reload();
  await expectProblem(1, 'original');
  await checkRecords();
}

const browser = await chromium.launch({ args: ['--disable-background-networking', '--mute-audio'] });
try {
  for (const [width, height] of [[320, 640], [390, 844], [1280, 820]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000,
      isMobile: width < 1000, serviceWorkers: 'block', offline: true, reducedMotion: 'reduce', acceptDownloads: false });
    try {
      ctx.setDefaultTimeout(5000);
      const errors = await offline(ctx), page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.name));
      page.on('console', msg => { if (msg.type() === 'error') errors.push('콘솔 오류'); });
      page.on('popup', () => errors.push('새 창'));
      page.on('download', () => errors.push('파일 저장'));
      await practice(page, width);
      assert.deepEqual(errors, []);
      console.log('통과 · 비회원 미리 풀기 ' + width + 'px, 저장·외부 요청 0건');
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
