// 종이 시험 시계에서 회원 데이터 없이 정답을 대조하고 종이 연습표와 원문 복습지를 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { subjectSpec } from '../public/js/domain/data.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
async function verify(width, subject) {
  const ctx = await browser.newContext({
    viewport:{width, height:820}, locale:'ko-KR', colorScheme:width > 500 ? 'dark' : 'light',
    // Firefox는 오프라인이면 로컬 응답까지 차단한다. 세 엔진 모두 아래에서 모든 요청을 가로챈다.
    serviceWorkers:'block', offline:engine !== 'firefox', reducedMotion:'reduce',
  });
  const page = await ctx.newPage(), errors = [];
  const spec = subjectSpec('y28', subject, 'sample28');
  const target = base + '/timer.html?subject=' + subject;
  const el = s => page.locator(s);
  const click = s => el(s).click();
  const chosen = () => el('#clock-numbers [aria-pressed=true]').evaluateAll(items => items.map(item => +item.value));
  const edit = (id, value) => el('#cc-' + id).fill(value);
  const grade = () => click('#cc-check');
  const fit = async () => {
    for (const w of [200,320,360,768,1280]) {
      await page.setViewportSize({width:w,height:820});
      const diff = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(diff <= 1, w + 'px 화면 너비 초과 ' + diff);
    }
    await page.setViewportSize({width,height:820});
  };
  const paper = async expected => {
    await click('#clock-sheet');
    await page.emulateMedia({media:'print'});
    assert.equal(await el('#main').isVisible(), false);
    assert.equal(await el('#paper-retry-sheet').isVisible(), true);
    assert.deepEqual(await el('#paper-retry-sheet [data-retry-number]')
      .evaluateAll(nodes => nodes.map(n => +n.dataset.retryNumber)), expected);
    assert.equal(await el('#cc-mine').isVisible(), false);
    if (engine === 'chromium') {
      const pdf = await page.pdf({preferCSSPageSize:true});
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
    }
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({media:'screen'});
    assert.equal(await el('body.paper-retry-print,#paper-retry-sheet').count(), 0);
  };
  page.setDefaultTimeout(12000);
  page.on('pageerror', err => errors.push(err.message));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  await ctx.route('**/*', route => {
    const r = route.request(), u = new URL(r.url()), source = path.resolve(root, '.' + u.pathname);
    if (u.origin !== base || r.method() !== 'GET' || !source.startsWith(root) ||
        !/\.(?:html|svg|webp|css|js|woff2)$/.test(u.pathname) ||
        /\/(?:account|store|config|exam-recordings)\.js$/.test(u.pathname) ||
        u.search && r.url() !== target && !/^\/intro\/timer\.(js|css)$/.test(u.pathname)) {
      errors.push('예상 밖의 요청 ' + r.resourceType());
      return route.abort();
    }
    return route.fulfill({path:source});
  });
  await page.addInitScript(() => {
    window.used = [];
    for (const key of ['localStorage','sessionStorage','indexedDB','caches']) {
      Object.defineProperty(window,key,{ get() { window.used.push(key); throw Error(key); } });
    }
    window.print = () => dispatchEvent(new Event('beforeprint'));
  });
  try {
    await page.clock.install({time:new Date('2026-12-30T13:00:00Z')});
    await page.clock.pauseAt(new Date('2026-12-30T13:00:15Z'));
    await page.goto(target);
    await el('#start:enabled').waitFor();
    // 이미 푼 문제지를 선택해도 풀이 시간이나 시험 기록이 생기면 안 된다.
    const initial = await page.evaluate(() => history.state);
    await click('#paper-check');
    await el('#cc-mine').waitFor();
    assert.ok(await el('#grade-clock').isHidden());
    assert.ok(await el('#grade-hint').isHidden());
    assert.deepEqual(await page.evaluate(() => history.state), initial);
    await edit('mine', '123');
    page.once('dialog', dialog => dialog.dismiss());
    await click('#again');
    assert.equal(await el('#cc-mine').inputValue(),'123');
    page.once('dialog', dialog => dialog.accept());
    await click('#again');
    assert.equal(await el('#cc-mine').count(),0);
    assert.deepEqual(await page.evaluate(() => history.state), initial);
    await el('#sound').uncheck(); await click('#start');
    await page.clock.fastForward(2000); await click('#stop'); await click('#confirm-stop');
    await page.clock.resume();
    await click('#clock-review summary'); await click('#clock-numbers button[value="4"]');
    await paper([4]);
    await el('#clock-choice label').last().click();
    await el('#cc-key').waitFor();
    const values = Array.from({length:spec.q}, (_,i) => spec.short?.includes(i+1) ? '108' : '1');
    const key = values.join(' '), mine = [...values];
    mine[0] = '2';
    mine[spec.q - 1] = '-';
    await edit('key', key); await edit('mine', mine.join(' ')); await grade();
    await el('#clock-tools').waitFor();
    assert.deepEqual(await chosen(), [1,spec.q]);
    await fit();
    await paper([1,spec.q]);
    await click('#clock-build');
    await el('#clip-gate').waitFor();
    assert.deepEqual(await el('#clip-question option').evaluateAll(nodes => nodes.map(n => +n.value)), [1,spec.q]);
    await click('#clip-close'); await el('#clip-sheet').waitFor({state:'detached'});
    await el('#clock-choice label').first().click(); assert.deepEqual(await chosen(), [4]);
    await el('#clock-choice label').last().click(); assert.deepEqual(await chosen(), [1,spec.q]);
    await edit('mine', key);
    assert.deepEqual(await chosen(), []);
    await grade(); assert.equal(await el('#clock-sheet').isVisible(), false);
    if (spec.q > 25) {
      await edit('mine', Array(spec.q).fill('2').join(' ')); await grade();
      await el('#clock-first').waitFor(); assert.deepEqual(await chosen(), []);
      const all = Array.from({length:spec.q}, (_,i) => i+1);
      await click('#clock-first'); assert.deepEqual(await chosen(), all.slice(0,25));
      await click('#clock-last'); assert.deepEqual(await chosen(), all.slice(25));
      await paper(all);
    }
    page.once('dialog', dialog => dialog.dismiss());
    await click('#grade-clock');
    assert.equal(page.url(),target);
    assert.ok(await el('#cc-mine').inputValue());
    await click('#clock-review summary');
    await page.evaluate(() => dispatchEvent(new Event('md-user')));
    assert.equal(await el('#cc-mine,#clock-numbers').count(),0);
    assert.deepEqual(await page.evaluate(() => [window.used,history.state]), [[],{paperClock:null}]);
    assert.deepEqual(errors,[]);
    console.log(engine, width, spec.name, '종료·답안 대조·교정·원문과 연습표·비우기 통과');
  } finally { await ctx.close(); }
}
try {
  await verify(360,'kor');
  await verify(1280,'math');
  await verify(320,'tam1');
} finally { await browser.close(); }
