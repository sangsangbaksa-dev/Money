// 시험 설정에서 소리 조절 후 돌아와도 고른 과목·목표가 남고 버튼을 누를 수 있는지 확인합니다.
import assert from 'node:assert/strict';
import { localMode } from './mobile.mjs';

export async function checkSoundLayout(browser, base) {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 760 }, hasTouch: true,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  try {
    await ctx.route(/^https:/, r => r.abort());
    await localMode(ctx);
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => localStorage.setItem('md.naesinPreview', 'true'));
    await page.goto(base + '#setup', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('#f');

    // 기존 기본값·드물게·자주와 1~5단계 직접 지정의 실제 음량 및 빈도를 비교합니다.
    const legacy = await page.evaluate(async () => {
      const { setup } = await import('./js/exam/setup.js');
      const { examLevels } = await import('./js/services/sound.js');
      const old = localStorage.getItem('md.cfg'), differences = [];
      for (const noise of ['off', 'quiet', 'normal', 'loud', 'custom']) {
        for (const nstep of ['', '1', '2', '3', '4', '5']) {
          const cfg = { noise, nstep };
          localStorage.setItem('md.cfg', JSON.stringify(cfg)); setup();
          const current = Object.fromEntries(new FormData(document.querySelector('#f')));
          if (JSON.stringify(examLevels(cfg)) !== JSON.stringify(examLevels(current))) differences.push(cfg);
        }
      }
      if (old) localStorage.setItem('md.cfg', old); else localStorage.removeItem('md.cfg');
      setup();
      return differences;
    });
    assert.deepEqual(legacy, []);

    // 스크롤 후 실제 누를 위치에 하단 메뉴나 시작 바가 겹치면 실패합니다.
    const reachable = async selector => {
      const result = await page.locator(selector).evaluateAll(list => {
        const failed = [];
        if (document.documentElement.scrollWidth > innerWidth) failed.push('가로 넘침');
        for (const el of list) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!el.contains(hit)) failed.push(el.name || el.id || el.className);
        }
        return { count: list.length, failed };
      });
      assert.ok(result.count, selector);
      assert.deepEqual(result.failed, [], JSON.stringify(page.viewportSize()));
    };
    await page.selectOption('select[name=scope]', 'one');
    await page.selectOption('select[name=subject]', 'tam2');
    await page.selectOption('select[name=prep]', 'pre');
    await page.click('.stage-aid summary');
    await page.fill('[name=cpt]', '10번 15분');
    for (const [width, height] of [[844, 390], [320, 640], [768, 900], [1280, 720], [360, 760]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.isVisible('#to-sound'), width < 740);
      if (width < 740) {
        await page.tap('#to-sound');
        assert.ok(await page.locator('.bc-play:focus, #setup-mix:focus').count());
        assert.ok(await page.locator('.bc-play').evaluate(el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }));
      }
      await reachable('#setup-mix, [name=subject], [name=voice], [name=cpt], #f [type=submit]');
      await page.tap('#setup-mix');
      await reachable('#ss-listen, #ss-paper, #ss-clock, #ss-cancel, #ss-apply');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.ss-sheet', { state: 'detached' });
    }
    // 넓은 화면에서 수학을 고르면 시험 설정 칸만 길어집니다. 연습 도우미가 소리 칸 아래를 채우고 시작 바는 카드와 오른쪽 끝이 맞아야 합니다.
    // 검사용 브라우저는 스크롤 막대를 숨기므로 같은 폭의 테두리로 대신합니다.
    const boxes = bar => page.evaluate(async bar => {
      document.querySelector('.stage-scroll').style.borderRight = bar ? `${bar}px solid transparent` : '';
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      return { set: box('.stage-layout>:first-child'), audio: box('#setup-audio'), aid: box('.stage-aid'), start: box('.fstart') };
    }, bar);
    const near = (a, b, name) => assert.ok(Math.abs(a - b) <= 1, `${name}: ${a} / ${b}`);
    for (const [width, height] of [[768, 900], [1000, 900], [1280, 900]]) {
      await page.setViewportSize({ width, height });
      await page.selectOption('[name=subject]', 'math');
      let b = await boxes(10);
      near(b.aid.left, b.audio.left, `${width} 연습 도우미 왼쪽`);
      near(b.aid.top - b.audio.bottom, 16, `${width} 연습 도우미 위 간격`);
      near(b.set.top, b.audio.top, `${width} 두 칸의 윗선`);
      near(b.start.right, b.audio.right, `${width} 시작 바 오른쪽`);
      near(b.start.left, b.set.left, `${width} 시작 바 왼쪽`);
      await page.selectOption('[name=subject]', 'tam2');
      b = await boxes(0);
      near(b.aid.left, b.set.left, `${width} 짧은 설정: 연습 도우미 전체 폭`);
      near(b.aid.right, b.audio.right, `${width} 짧은 설정: 연습 도우미 전체 폭`);
      near(b.start.right, b.audio.right, `${width} 스크롤 막대 없음: 시작 바 오른쪽`);
    }
    await page.setViewportSize({ width: 360, height: 760 });
    await page.tap('#setup-mix');
    await page.tap('.ss-sheet [data-p=loud]');
    await page.locator('#ss-paper').press('Home');
    assert.ok(await page.isDisabled('[data-t=paper]'));
    assert.equal(await page.getAttribute('#ss-paper', 'aria-valuetext'), '0%');
    await page.tap('#ss-apply');
    for (const [name, value] of Object.entries({
      scope: 'one', subject: 'tam2', prep: 'pre', cpt: '10번 15분', noise: 'custom', nstep: '',
    })) assert.equal(await page.inputValue(`#f [name=${name}]`), value, name);

    const options = selector => page.locator(selector).evaluate(el => [...el.options].map(o => o.value));
    const fourth = ['hist', 'tam1', 'tam2'], day = ['kor', 'math', 'eng', ...fourth];
    for (const [scope, span, subjects] of [
      ['fourth', '14:50 – 17:10', fourth],
      ['day5', '08:40 – 18:05', [...day, 'lang2']],
    ]) {
      await page.selectOption('[name=scope]', scope);
      assert.equal(await page.textContent('#exam-schedule strong'), span);
      assert.deepEqual(await options('[name=cpk]'), subjects);
      assert.deepEqual(await options('#setup-broadcast .bc-subject'), subjects);
      assert.equal(await page.isVisible('.enote'), subjects.includes('eng'));
    }
    await page.selectOption('.bc-subject', 'kor');
    await page.selectOption('.bc-cue', 'start');
    await page.selectOption('[name=voice]', 'bell');
    await page.selectOption('.bc-subject', 'eng');
    assert.equal(await page.inputValue('.bc-cue'), 'ready');
    assert.ok(await page.isEnabled('.bc-play'));
    await page.selectOption('.bc-cue', 'lis');
    assert.match(await page.textContent('.bc-track small'), /타종 없음/);
    await page.selectOption('[name=voice]', 'on');
    assert.ok(await page.isEnabled('.bc-play'));
    await page.selectOption('[name=cpk]', 'lang2');
    await page.selectOption('[name=sys]', 'y27');
    assert.deepEqual(await options('[name=scope]'), ['day', 'one']);
    assert.equal(await page.inputValue('[name=scope]'), 'day');
    assert.deepEqual(await options('[name=cpk]'), day);
    await page.selectOption('[name=sys]', 'y28');
    await page.selectOption('[name=scope]', 'one');
    assert.deepEqual(await options('[name=cpk]'), ['tam2']);
    assert.equal(await page.inputValue('[name=cpt]'), '10번 15분');
    await page.selectOption('.bc-cue', 'pages');
    assert.ok(await page.isDisabled('.bc-play'));
    await page.tap('#setup-mix');
    await page.tap('#ss-reset');
    assert.ok(await page.isEnabled('[data-t=paper]'));
    await page.tap('#ss-cancel');
    await page.evaluate(() => { location.hash = 'noise'; });
    await page.waitForSelector('.ss-studio #ss-paper');
    assert.equal(await page.inputValue('#ss-paper'), '0');
    assert.equal(await page.inputValue('#mv'), '5');
    await page.selectOption('.bc-cue', 'pages');
    assert.ok(await page.isDisabled('.bc-play'));
    await page.tap('#ss-reset');
    assert.ok(await page.isEnabled('.bc-play'));
    assert.ok(await page.isEnabled('[data-t=paper]'));
    await reachable('#ss-paper, #ss-clock, #ss-exam');

    // 실제 방송 파일 없이 ZIP 읽기를 지연시켜 화면 재생성 중 잠금과 실패 안내를 검사합니다.
    await page.evaluate(async () => {
      const { ARCHIVES } = await import('./js/lib/exam-recordings.js');
      const input = document.querySelector('.bc-files input');
      const file = {
        size: ARCHIVES[0].size,
        arrayBuffer: () => new Promise((_, reject) => {
          window.failZip = () => reject(new Error('테스트용 ZIP 읽기 실패'));
        }),
      };
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
    });
    const locked = async () => {
      assert.equal(await page.getAttribute('.bc-panel', 'aria-busy'), 'true');
      assert.ok(await page.isDisabled('.bc-play'));
      assert.ok(await page.isDisabled('#f [type=submit]'));
    };
    await page.tap('#ss-exam');
    await page.waitForSelector('#f');
    await locked();
    await page.selectOption('[name=sys]', 'y27');
    await locked();
    await page.tap('[data-m=naesin]');
    await page.tap('[data-m=suneung]');
    await locked();
    await page.evaluate(() => document.querySelector('#f').requestSubmit());
    await page.evaluate(() => window.failZip());
    await page.waitForSelector('.bc-panel[aria-busy=false]');
    assert.equal(await page.textContent('.bc-pack small'), '테스트용 ZIP 읽기 실패');
    assert.ok(await page.isVisible('.bc-pack small'));
    assert.ok(await page.isEnabled('#f [type=submit]'));
    assert.ok(await page.isEnabled('.bc-files button'));

    // 가로 화면의 하단 탭이 키보드로 이동한 ZIP 링크를 가리지 않아야 합니다.
    await page.setViewportSize({ width: 667, height: 375 });
    await page.focus('.bc-pack p a');
    const links = await page.locator('.bc-files a').all();
    assert.equal(links.length, 2);
    for (const link of links) {
      await page.keyboard.press('Tab');
      assert.ok(await link.evaluate(el => {
        el.scrollIntoView({ block: 'end', behavior: 'instant' });
        const r = el.getBoundingClientRect();
        return document.activeElement === el && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }));
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}
