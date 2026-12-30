import { fillCandidate } from './candidate-fixture.mjs';
// 첫 방문 → 체험 → 과목 선택 → 모바일 마킹 → 학습 홈. smoke.mjs에서 호출해요.
import assert from 'node:assert/strict';

// 계정 서버가 설정돼 있으면 로그인 화면으로 막혀요. 검사는 로컬 모드(Supabase 빈 값)로 돌려요
export const localMode = ctx => ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_(?:URL|ANON_KEY):\s*)'[^']*'/g, "$1''") }); });
export async function checkMobile(browser, base) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 760 }, hasTouch: true,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  try {
    await ctx.route(/^https:/, r => r.abort());
    await localMode(ctx);
    const page = await ctx.newPage(), errors = [];
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(120000);
    page.on('pageerror', e => errors.push(e.message));
    const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, page.url());
    await page.goto(base);
    await page.waitForSelector('.subject-list a'); await fits();
    assert.equal(await page.locator('[data-trial],#crows,#together').count(),0);
    assert.equal(await page.evaluate(() => localStorage.getItem('md.seenWelcome')), null);

    await page.evaluate(() => localStorage.setItem('md.lastMode', JSON.stringify('naesin')));
    await page.tap('.subject-list a[href*="practice=math"]');
    assert.equal(await page.inputValue('select[name=subject]'), 'math');
    assert.equal(await page.inputValue('select[name=scope]'), 'one');
    assert.equal(await page.inputValue('select[name=mathLayout]'), 'sample28');
    assert.equal(await page.inputValue('select[name=omr]'), 'paper'); await page.selectOption('select[name=omr]', 'paper');
    await page.selectOption('select[name=omr]', 'digital');
    await page.selectOption('select[name=noise]', 'off');
    await page.tap('#f button[type=submit]');
    await page.tap('#omr .b[data-q="1"][data-v="2"]');
    await page.waitForSelector('#omr .b.on[data-q="1"]');
    await page.tap('#omr .b[data-q="22_2"][data-v="3"]');
    await page.waitForSelector('#omr .b.on[data-q="22_2"]');
    await fits();
    // 휴대폰은 답안지 한 장의 전체 모습을 위에 두고, 크게 본 답안지에서 마킹합니다.
    assert.ok(await page.evaluate(() => document.body.classList.contains('loupe') && document.querySelector('.omr-map').getBoundingClientRect().height > 100));
    await fillCandidate(page); await page.tap('#submit');
    await page.tap('.dlg [data-a="1"]');
    await page.waitForSelector('#paste');

    await page.goto(base + '#home');
    const task = '영어 듣기 <15분>';
    await page.fill('#task-add input', task);
    await page.tap('#task-add button');
    await page.check('#task-list input');
    await page.reload();
    await page.waitForSelector('#task-list input:checked');
    assert.equal(await page.textContent('#task-list span'), task);
    await fits(); // 기록이 없는 홈에는 순공 그래프가 없어요
    await page.tap('#tabs [data-go="study"]');
    await page.waitForSelector('#todo li.done');
    await page.evaluate(() => {
      localStorage.setItem('md.noteF', JSON.stringify({ s: '수학', st: 'done' }));
      localStorage.setItem('md.records', JSON.stringify(['국어', '수학'].map((subject, i) => ({
        id: 'test-' + i, date: '2020-01-01', subject, title: subject, wrong: [{ q: 1, a: '1', k: '2' }],
      }))));
    });
    await page.tap('#tabs [data-go="home"]:not(.brand)');
    await page.tap('[data-day="0"]');
    assert.equal(await page.getAttribute('[data-day="0"]', 'aria-pressed'), 'true');
    await fits();
    await page.tap('#review-today');
    await page.waitForSelector('body[data-view=notes]');
    assert.equal(await page.locator('.nlist article').count(), 2);
    await page.locator('.nlist details.more > summary').first().tap();
    await page.locator('.nlist [data-toggle]').first().tap();
    assert.equal(await page.locator('.nlist article').count(), 1);
    assert.equal(await page.getAttribute('.seg .on', 'data-st'), 'due');
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
}
// 태블릿(세로·가로): 답란이 화면 안에 다 보이고, 동그라미가 손가락으로 누를 만하고, 문항으로 옮겨 가도 칸이 밀리지 않는지
export async function checkTablet(browser, base, [width, height]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  try {
    await ctx.route(/^https:/, r => r.abort()); await localMode(ctx);
    await ctx.addInitScript(() => localStorage.setItem('md.seenWelcome', 'true'));
    const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '#setup'); await page.waitForSelector('#f');
    await page.selectOption('#f [name=scope]', 'one'); await page.selectOption('#f [name=subject]', 'math');
    await page.click('#f button[type=submit]'); await page.waitForSelector('#omr .sq .b');
    const read = () => page.evaluate(() => {
      const v = document.querySelector('.omrscroll').getBoundingClientRect(), bs = [...document.querySelectorAll('#omr .r .b,#omr .sq .b')].map(b => b.getBoundingClientRect());
      const [one, two] = [1, 2].map(n => document.querySelector(`#omr .b[data-q="1"][data-v="${n}"]`).getBoundingClientRect());
      return { off: bs.filter(b => b.left < v.left - 1 || b.right > v.right + 1 || b.bottom > innerHeight + 1).length, gap: two.left - one.left, wide: document.documentElement.scrollWidth > innerWidth, loupe: document.body.classList.contains('loupe') };
    });
    let r = await read();
    // 세로 태블릿은 크게 보기로 마킹하고, 가로 태블릿은 답안지 한 장이 다 보이며 필요하면 확대합니다.
    if (r.loupe) for (const q of [15, 28, 1]) {
      await page.evaluate(async q => (await import('/js/exam/omr.js')).jumpTo(q), q);
      // Wait for the real animated scroll destination, not a fixed 500ms CPU-dependent delay.
      // The same viewport predicate must succeed; actual failed navigation still fails.
      try { await page.waitForFunction(q => { const r = (document.querySelector(`#omr .b[data-q="${q}"]`) || document.querySelector(`#omr .b[data-q="${q}_0"]`)).getBoundingClientRect(), v = document.querySelector('.omrscroll').getBoundingClientRect(); return r.left >= v.left && r.right <= v.right && r.bottom > v.top && r.top < v.bottom; }, q, { timeout: 5000 }); }
      catch (e) { throw new Error(`태블릿 ${width}: ${q}번으로 이동`, { cause: e }); }
    } else {
      assert.equal(r.off, 0, `태블릿 ${width}: 답란 동그라미 ${r.off}개가 화면 밖`);
      const small = r.gap; await page.tap('#omr-size'); r = await read(); assert.ok(r.gap > small * 1.4, `태블릿 ${width}: 확대 ${r.gap}px`);
    }
    assert.ok(r.gap >= 22, `태블릿 ${width}: 동그라미 간격 ${r.gap}px`);
    assert.equal(r.wide, false, `태블릿 ${width}: 가로 넘침`); assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

// 실제 서비스 워커에서 한 음원만 실패시킨 뒤 재시도하고, 네트워크를 끊어 공유 주소를 엽니다.
export async function checkPublicOffline(browser, base) {
  const ctx = await browser.newContext({
    serviceWorkers: 'allow', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce',
  });
  try {
    const errors = [];
    let blockClip = true, clips = 0;
    await ctx.route('**/*', r => {
      const url = r.request().url();
      if (!url.startsWith(base)) return r.abort();
      if (url.endsWith('.mp3')) clips++;
      if (blockClip && url.endsWith('/page3.mp3')) return r.abort();
      return r.continue();
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + 'intro.html');
    assert.equal(clips, 0);
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
    await page.evaluate(async () => { await (await caches.open('other-app-cache')).put('other-resource', new Response('keep')); });
    await page.click('.guide-links a[href="#price"]');
    await page.click('#offline summary');
    const save = async () => {
      await page.click('#offline button');
      await page.waitForFunction(() => !document.querySelector('#offline button').disabled);
      return page.locator('#offline [role=status]').textContent();
    };
    assert.match(await save(), /일부 소리/);
    blockClip = false;
    assert.match(await save(), /준비됐습니다/);
    // 캐시 이름이 있어도 오류 문서라면 준비된 음원이 아닙니다. 온라인에서만 다시 받습니다.
    await page.evaluate(async () => {
      const cache = await caches.open('suneung-siljeon-sounds-2');
      await cache.put(new URL('sounds/page3.mp3', location.href), new Response('<html>error</html>', { headers: { 'Content-Type': 'text/html' } }));
    });
    blockClip = true;
    assert.match(await save(), /일부 소리/);
    blockClip = false;
    assert.match(await save(), /준비됐습니다/);
    assert.ok(await page.evaluate(async () => (await caches.keys()).includes('other-app-cache')), '다른 앱의 캐시 삭제');
    assert.match(await page.evaluate(async () => (await (await caches.open('suneung-siljeon-sounds-2')).match(new URL('sounds/page3.mp3', location.href))).headers.get('Content-Type')), /^audio\//);
    await ctx.unrouteAll({ behavior: 'wait' });
    await ctx.setOffline(true);
    await page.goto(base + 'intro.html?set=2028&subject=kor#trial');
    await page.waitForFunction(()=>!location.hash);
    assert.equal(await page.locator('[data-trial],#ss-trial').count(),0);
    await page.waitForSelector('.subject-list a');
    await page.goto(base + '2028.html?range=fourth&start=19%3A00');
    await page.waitForSelector('#day-start');
    assert.equal(await page.inputValue('#day-start'), '19:00');
    assert.match(await page.locator('body').innerText(), /21:20/);
    await page.goto(base + 'classroom.html');
    await page.waitForURL('**/intro.html');
    await page.waitForSelector('.subject-list a');
    assert.equal(await page.locator('[data-trial],#ss-trial').count(),0);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}
