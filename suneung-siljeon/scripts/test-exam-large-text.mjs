// 브라우저 최소 글자와 가로 화면에서 시계, 안내, 답안지 중 어느 하나도 가리지 않아야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost';
const errors = [];
const browser = await chromium.launch({ args: ['--mute-audio', '--blink-settings=minimumFontSize=28'] });
const answer = '#omr .b[data-q="1"][data-v="3"]';

async function openExam(tablet, paper, colorScheme, subject = 'kor') {
  const screen = tablet ? { width: 768, height: 1024 } : { width: 390, height: 844 };
  const p = await browser.newPage({ screen, viewport: screen, isMobile: true, hasTouch: true,
    colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== origin) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={}' });
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return f.startsWith(root) ? r.fulfill({ path: f }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  await p.clock.install({ time: new Date('2026-12-29T09:00:00+09:00') });
  await p.clock.pauseAt(new Date('2026-12-29T09:01:00+09:00'));
  await p.goto(origin + '/#setup');
  await p.waitForSelector('#f');
  await p.evaluate(async ({ paper, subject }) => {
    const { startRun } = await import('/js/exam/session.js');
    const { S } = await import('/js/core/state.js');
    startRun('suneung', { sys: 'y28', scope: 'one', subject, omr: paper ? 'paper' : 'digital',
      prep: '0', voice: 'off', noise: 'off', events: 'on', coach: '5' });
    S.run.queue[0].evAt = [30, 90];
  }, { paper, subject });
  await p.waitForSelector('#remain');
  for (const ms of [26000, 3000, 1000]) await p.clock.fastForward(ms);
  await p.clock.runFor(200);
  await p.waitForSelector(subject === 'eng' ? '#lchip' : '#banner .proctor-sign');
  return p;
}

async function resize(p, width, height, zoom = false) {
  await p.setViewportSize({ width, height });
  await p.evaluate(zoom => {
    scrollTo(0, 0);
    const toggle = document.querySelector('#watch-size');
    if (toggle && !toggle.hidden && toggle.getAttribute('aria-expanded') !== String(zoom)) toggle.click();
    if (!document.querySelector('.watch-only')) document.querySelector('#omr [data-jump="q1"]').click();
  }, zoom);
  await p.clock.runFor(120);
  await p.evaluate(() => {
    const warning = document.querySelector('#wake-warning');
    warning.hidden = false;
    warning.textContent = '화면 꺼짐 방지를 켜지 못했습니다. 기기의 자동 잠금 설정을 확인하세요.';
  });
}

async function checkLayout(p, width, height, zoom = false) {
  await resize(p, width, height, zoom);
  const problems = await p.evaluate(answer => {
    const get = s => document.querySelector(s), rect = s => get(s).getBoundingClientRect();
    const digital = !get('.watch-only'), problems = [];
    const exposed = s => {
      const r = rect(s);
      return get(s).contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    };
    const listening = get('#lchip:not([hidden])');
    const message = listening ? '#app>.note' : '#banner';
    const checks = ['#remain', '.countdown .prog', '#mute', '#stop', '#wake-warning', message];
    if (listening) checks.push('#lchip');
    if (digital) checks.push('#watch-size', '#pace', '#submit', answer);
    else checks.push('.ana', '#lap');
    if (get('#omr-display')) checks.push('#omr-display');
    for (const s of checks) {
      const r = rect(s);
      if (r.width < 1 || r.height < 1 || r.x < -1 || r.y < -1 || r.right > innerWidth + 1 ||
        r.bottom > innerHeight + 1 || !exposed(s)) problems.push(s);
    }
    const header = rect('.examtop'), warning = rect('#wake-warning'), banner = rect(message);
    if (header.bottom > banner.top + 1 || warning.bottom > header.bottom + 1) problems.push('안내 겹침');
    for (const s of ['.ana', '#remain', '.examctl', ...(digital ? ['#pace'] : [])]) {
      if (rect(s).bottom > warning.top + 1) problems.push('경고와 겹침 ' + s);
    }
    if (listening && (rect('#lchip').top < rect('#remain').bottom - 1 ||
       rect('#lchip').bottom > warning.top + 1)) problems.push('듣기 안내 겹침');
    if (get('#wake-warning').scrollWidth > warning.width + 1) problems.push('경고 잘림');
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('가로 넘침');
    if (parseFloat(getComputedStyle(get('#remain')).fontSize) < 28) problems.push('작아진 숫자');
    if (digital) {
      const box = rect('#exam-sheet-scroll'), mark = rect(answer);
      if (box.top < banner.bottom - 1 || mark.top < box.top || mark.bottom > box.bottom + 1) problems.push('첫 답란 잘림');
      if (mark.height < 28 || mark.width < 18) problems.push('답란 크기');
      if (get('#pace').scrollWidth > get('#pace').clientWidth + 1) problems.push('진도 잘림');
    }
    return problems;
  }, answer);
  assert.deepEqual(problems, [], [width, height, zoom ? '확대' : '기본', ...problems].join(' · '));
}

async function tap(p, selector) {
  const r = await p.locator(selector).boundingBox();
  await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
}

try {
  for (const tablet of [true, false]) {
    const p = await openExam(tablet, false, tablet ? 'dark' : 'light');
    for (const [w, h] of [[667, 375], [844, 390], [360, 800], [768, 1024]]) {
      for (const zoom of [false, true]) await checkLayout(p, w, h, zoom);
    }
    await checkLayout(p, 667, 375);
    await tap(p, answer);
    assert.equal(await p.getAttribute(answer, 'aria-pressed'), 'true');
    await tap(p, '#omr [data-jump="id"]');
    await p.clock.runFor(100);
    await tap(p, '#omr-pen');
    assert.equal(await p.getAttribute('#omr-pen', 'aria-pressed'), 'true');
    await tap(p, '#omr-pen');
    if (tablet) {
      await tap(p, '#omr-display');
      await p.waitForSelector('.watch-only');
      for (const [w, h] of [[667, 375], [844, 390]]) await checkLayout(p, w, h);
      await tap(p, '#omr-display');
      assert.equal(await p.getAttribute(answer, 'aria-pressed'), 'true');
    }
    // 높이가 모자라면 문서를 밀어 답란과 제출 단추가 보이는지 확인합니다.
    for (const [w, h] of [[320, 568], [568, 320]]) {
      await resize(p, w, h, true);
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      assert.ok(await p.evaluate(selector => {
        const hit = s => {
          const el = document.querySelector(s), r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        };
        return hit(selector) && hit('#submit') && document.documentElement.scrollWidth <= innerWidth + 1;
      }, answer), [w, h, '화면 이동 뒤 답란 또는 제출을 가림'].join(' · '));
    }
    await p.reload();
    await p.waitForSelector('#omr');
    assert.equal(await p.getAttribute(answer, 'aria-pressed'), 'true');
    await p.close();
  }
  const p = await openExam(false, true, 'light');
  for (const [w, h] of [[667, 375], [844, 390]]) await checkLayout(p, w, h);
  await p.close();
  const english = await openExam(true, false, 'dark', 'eng');
  for (const [w, h] of [[667, 375], [844, 390], [360, 800]]) {
    for (const zoom of [false, true]) await checkLayout(english, w, h, zoom);
  }
  await english.close();
  assert.deepEqual(errors, []);
  console.log('OK · 큰 글자로 가로·세로 전환, 진도와 잠금 경고, 답안 입력과 복원');
} finally { await browser.close(); }
