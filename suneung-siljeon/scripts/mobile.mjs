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
    await page.waitForSelector('#crows button');
    await fits();
    const correct = await page.locator('#crows b').allTextContents();
    assert.equal(correct.length, 5);
    assert.equal(await page.locator('#crows .miss').count(), 2);
    for (const [i, k] of correct.entries()) await page.tap(`#crows [data-row="${i}"][data-value="${k}"]`);
    assert.match(await page.textContent('#feedback'), /모두 정확/);
    await page.tap('#reset');
    assert.equal(await page.locator('#crows .miss').count(), 2);

    // 소리 없이 30초 체험을 마치고, 틀린 한 칸과 과목별 실전 링크를 확인합니다.
    await page.locator('[data-trial]').first().tap();
    const trial = page.locator('#ss-trial[open]');
    await trial.locator('select').selectOption('tam1');
    await trial.locator('[data-act=sound]').tap();
    await trial.locator('[data-act=start]').tap();
    const answers = await trial.locator('.tr-row b').allTextContents();
    assert.equal(answers.length, 10);
    const tap = (i, k) => trial.locator(`[data-row="${i}"] [data-pick="${k}"]`).tap();
    for (const [i, k] of answers.entries()) await tap(i, i ? k : +k % 5 + 1);
    await trial.locator('[data-act=finish]').tap();
    assert.equal(await trial.locator('.tr-points b').textContent(), '9');
    assert.equal(await trial.locator('.tr-actions a').getAttribute('href'), './?practice=tam1&omr=transfer#setup');
    await fits();
    await trial.locator('[data-act=close]').tap();
    await page.waitForFunction(() => location.hash !== '#trial');
    assert.equal(await page.evaluate(() => localStorage.getItem('md.seenWelcome')), null);

    await page.evaluate(() => localStorage.setItem('md.lastMode', JSON.stringify('naesin')));
    await page.tap('#periods a[href*="practice=math"]');
    assert.equal(await page.inputValue('select[name=subject]'), 'math');
    assert.equal(await page.inputValue('select[name=scope]'), 'one');
    assert.equal(await page.inputValue('select[name=mathLayout]'), 'sample28');
    await page.selectOption('select[name=noise]', 'off');
    await page.tap('#f button[type=submit]');
    await page.tap('#omr .b[data-q="1"][data-v="2"]');
    await page.waitForSelector('#omr .b.on[data-q="1"]');
    await page.tap('#omr .b[data-q="22_2"][data-v="3"]');
    await page.waitForSelector('#omr .b.on[data-q="22_2"]');
    await fits();
    assert.ok(await page.evaluate(() => {
      const sheet = document.querySelector('#omr .omrscroll');
      return sheet.scrollWidth <= sheet.clientWidth;
    }));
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
    await page.tap('[data-day="0"]');
    assert.equal(await page.getAttribute('[data-day="0"]', 'aria-pressed'), 'true');
    await fits();
    await page.tap('#tabs [data-go="study"]');
    await page.waitForSelector('#todo li.done');
    await page.evaluate(() => {
      localStorage.setItem('md.noteF', JSON.stringify({ s: '수학', st: 'done' }));
      localStorage.setItem('md.records', JSON.stringify(['국어', '수학'].map((subject, i) => ({
        id: 'test-' + i, date: '2020-01-01', subject, title: subject, wrong: [{ q: 1, a: '1', k: '2' }],
      }))));
    });
    await page.tap('#tabs [data-go="home"]');
    await page.tap('#review-today');
    await page.waitForSelector('body[data-view=notes]');
    assert.equal(await page.locator('.nlist article').count(), 2);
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
    const r = await page.evaluate(async () => {
      const { jumpTo } = await import('/js/exam/omr.js'); for (const q of [15, 28, 1]) { jumpTo(q); await new Promise(f => setTimeout(f, 60)); }
      const v = document.querySelector('.omrscroll').getBoundingClientRect(), bs = [...document.querySelectorAll('#omr .r .b,#omr .sq .b')].map(b => b.getBoundingClientRect());
      return { off: bs.filter(b => b.left < v.left - 1 || b.right > v.right + 1).length, w: Math.min(...bs.map(b => b.width)), slid: [...document.querySelectorAll('#omr .col')].some(c => c.scrollTop), wide: document.documentElement.scrollWidth > innerWidth };
    });
    assert.equal(r.off, 0, `태블릿 ${width}: 답란 동그라미 ${r.off}개가 화면 밖`); assert.ok(r.w >= 22, `태블릿 ${width}: 동그라미 폭 ${r.w}px`);
    assert.equal(r.slid, false, `태블릿 ${width}: 답란 칸이 밀림`); assert.equal(r.wide, false, `태블릿 ${width}: 가로 넘침`); assert.deepEqual(errors, []);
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
    await page.click('[data-act=sound]');
    await page.click('[data-act=start]');
    assert.equal((await page.locator('.tr-row b').allTextContents()).join(''), '4532521431');
    await page.click('[data-act=close]');
    await page.goto(base + '2028.html?range=fourth&start=19%3A00');
    await page.waitForSelector('#day-start');
    assert.equal(await page.inputValue('#day-start'), '19:00');
    assert.match(await page.locator('body').innerText(), /21:20/);
    await page.goto(base + 'classroom.html');
    await page.click('#sound');
    await page.click('#begin');
    await page.waitForSelector('#clock:not([hidden])');
    assert.equal(await page.evaluate(async () => (await (await fetch('intro/30s-omr.pdf')).blob()).slice(0, 5).text()), '%PDF-');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}
