// 시계 확대·화면 회전·감독관 안내가 함께 일어나도 답을 표시할 수 있어야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageFor(width, height, touch, trace = false, engine = browser) {
  const p = await engine.newPage({
    viewport: { width, height }, screen: { width, height }, isMobile: touch, hasTouch: touch,
    reducedMotion: 'reduce', colorScheme: touch ? 'dark' : 'light', serviceWorkers: 'block'
  });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
    if (!u.search && u.pathname === '/js/lib/noise.js' && trace) return r.fulfill({
      contentType: 'text/javascript', body: `
        export * from './noise.js?engine';
        const audio = window.visitAudio = { visits: [], active: false };
        export const ac = () => ({ state: 'running' }), audioPlaybackState = () => 'running';
        export const startNoise = () => {}, warmPages = () => {}, openingPages = () => {};
        export const stopPreview = () => { audio.active = false; };
        export const stopNoise = stopPreview;
        export function playVisit(...args) { audio.visits.push(args); audio.active = true; }
      `
    });
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    return r.fulfill({ path: f });
  });
  await p.clock.install({ time: new Date('2026-12-29T10:00:00+09:00') });
  await p.clock.pauseAt(new Date('2026-12-29T10:05:00+09:00'));
  await p.goto('http://localhost/#setup');
  await p.waitForSelector('#f');
  return p;
}
async function start(p, options = {}, times = [30, 90]) {
  await p.evaluate(async ({ options, times }) => {
    const { startRun } = await import('/js/exam/session.js');
    const { S } = await import('/js/core/state.js');
    startRun('suneung', { sys:'y28', scope:'one', subject:'kor', omr:'digital', prep:'0',
      voice:'off', noise:'off', events:'on', coach:'5', ...options });
    S.run.queue[0].evAt = times;
  }, { options, times });
  await p.waitForSelector('#remain');
  await p.clock.fastForward(26_000);
  await p.clock.fastForward(3_000);
  await p.clock.fastForward(1_000);
  await p.clock.runFor(300);
}

async function verifyLayout(p, width, height, expanded) {
  await p.setViewportSize({ width, height });
  await p.clock.runFor(100);
  await p.evaluate(expanded => {
    const button = document.querySelector('#watch-size');
    if (button.getAttribute('aria-expanded') !== String(expanded)) button.click();
    if (document.body.classList.contains('loupe')) document.querySelector('#omr [data-jump="q1"]').click();
  }, expanded);
  await p.clock.runFor(100);
  const result = await p.evaluate(() => {
    const get = s => document.querySelector(s), rect = s => get(s).getBoundingClientRect();
    const header = rect('.examtop'), banner = rect('#banner'), sheet = rect('#exam-sheet-scroll');
    const within = (inner, outer) => inner.x >= outer.x - 1 && inner.right <= outer.right + 1 &&
      inner.y >= outer.y - 1 && inner.bottom <= outer.bottom + 1;
    const exposed = el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    };
    const issues = [];
    if (!get('#banner .proctor-sign') || !banner.height || banner.bottom > innerHeight + 1) issues.push('감독관 안내 누락');
    if (header.bottom > banner.top + 1) issues.push('시계가 감독관 안내를 가림');
    for (const s of ['.ana','#watch-size','#remain','.countdown .prog','.examctl']) {
      if (!within(rect(s), header)) issues.push('시계 패널을 벗어남 ' + s);
    }
    for (const b of document.querySelectorAll('.examctl button,#watch-size,#submit')) {
      if (b.offsetWidth && !exposed(b)) issues.push('버튼 가림 ' + b.id);
    }
    if (sheet.height < 80 || !exposed(get('#omr .b[data-q="1"]'))) issues.push('첫 답란 가림');
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('가로 넘침');
    return issues;
  });
  assert.deepEqual(result, [], [width, height, expanded ? '확대' : '기본', ...result].join(' · '));
}

async function verifyVisit() {
  const p = await pageFor(390, 844, true, true);
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]);
  const audio = () => p.evaluate(() => window.visitAudio);
  const click = selector => p.evaluate(s => document.querySelector(s).click(), selector);
  const mark = p.locator('#omr .sign .proctor-sign');
  const reload = async () => {
    await p.reload();
    await p.waitForSelector('#omr .sign');
    await p.clock.runFor(100);
  };

  // 자동 저장 직후에 시작한 서명도 바로 남으며, 도중에 설정을 바꿔도 손의 동작이 멈춥니다.
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await start(p, { noise:'normal' });
  const first = await read();
  assert.equal(first.events, 1);
  assert.equal(first.said.proctor, 1);
  assert.deepEqual(first.marks, {});
  assert.deepEqual((await audio()).visits, [[.5,.8,1.8]]);
  const hand = p.locator('#banner .proctor-sign image');
  await hand.evaluate(el => el.decode());
  await p.clock.fastForward(1800);
  await p.clock.runFor(50);
  assert.ok(await hand.isVisible());
  const offset = Number(await p.locator('#banner .proctor-sign path').getAttribute('stroke-dashoffset'));
  assert.ok(offset > 0 && offset < 1);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.clock.runFor(80);
  assert.ok(await hand.isHidden());
  assert.equal(await mark.locator('path').getAttribute('stroke-dashoffset'), '0');
  await click('#omr .b[data-q="1"][data-v="2"]');
  await reload();
  assert.equal(await mark.count(), 1);
  assert.equal(await p.locator('#banner .proctor-sign').count(), 0);
  assert.deepEqual((await audio()).visits, []);
  const restored = await read();
  assert.deepEqual(restored.marks, { 1:[2] });
  assert.equal(restored.recordId, first.recordId);
  assert.equal(restored.t0, first.t0);
  // 인적 사항을 자동 기입한 뒤 제출을 취소해도 서명과 답안이 사라지지 않습니다.
  await click('#submit');
  await p.waitForSelector('#askm');
  await click('.dlg [data-a="1"]');
  await p.waitForSelector('.precheck');
  await p.keyboard.press('Escape');
  assert.equal(await mark.count(), 1);
  assert.deepEqual((await read()).marks[1], [2]);

  // 서명 구분 표시가 없던 옛 저장본은 돌발 횟수만으로 서명을 만들지 않습니다.
  await p.evaluate(async () => {
    const { S } = await import('/js/core/state.js'), { saveRun } = await import('/js/exam/draft.js');
    delete S.run.queue[0].said.proctor;
    saveRun(true);
  });
  await reload();
  assert.equal((await read()).events, 1);
  assert.equal(await mark.count(), 0);
  assert.deepEqual((await read()).marks[1], [2]);
  // 꺼 둔 돌발 상황은 이전 서명이나 예약 시각이 남아 있어도 실행하지 않습니다.
  await p.evaluate(async () => {
    const { S } = await import('/js/core/state.js'), { saveRun } = await import('/js/exam/draft.js');
    S.run.queue[0].said.proctor = 1;
    S.run.cfg.events = 'off';
    saveRun(true);
  });
  await reload();
  assert.equal(await mark.count(), 0);
  await start(p, { events:'off', noise:'normal' });
  assert.equal(await mark.count(), 0);
  assert.deepEqual((await audio()).visits, []);

  await start(p, { omr:'transfer' });
  assert.equal(await mark.count(), 1);
  await click('#tstart');
  assert.ok(await p.locator('#omr [data-q="1"]').count());
  assert.equal(await mark.count(), 1);
  assert.deepEqual((await read()).marks, {});

  // 듣기 중에는 방문을 건너뛰고, 전환 안내가 끝난 후 한 번만 효과음을 냅니다.
  await start(p, { subject:'eng', noise:'normal' }, [30,1508]);
  assert.equal(await mark.count(), 0);
  assert.deepEqual((await audio()).visits, []);
  await p.clock.fastForward(1_470_000);
  await p.clock.fastForward(7_000);
  await p.clock.fastForward(1_000);
  assert.equal(await mark.count(), 1);
  assert.equal((await audio()).visits.length, 1);
  assert.equal((await audio()).active, true);
  await click('#mute');
  assert.equal((await audio()).active, false);

  // 방문 직후 종료 예고가 시작되면 남은 효과음을 멈추고 안내를 유지합니다.
  await start(p, { noise:'normal' }, [4198]);
  await p.clock.fastForward(4_168_000);
  assert.equal((await audio()).active, true);
  await p.clock.fastForward(2_000);
  assert.equal((await audio()).active, false);
  assert.match(await p.locator('#banner').innerText(), /종료 10분 전/);
  await p.clock.fastForward(4_100);
  assert.ok(await p.locator('#banner').isVisible());
  assert.equal(await mark.count(), 1);
  assert.deepEqual((await read()).marks, {});
  await p.close();
}

async function verifyMissingPhotos() {
  const p = await pageFor(390, 844, true);
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.route('**/img/exam-watch.webp', r => r.fulfill({ contentType:'image/webp', body:'invalid' }));
  await p.route('**/img/exam-proctor.webp', r => r.abort());
  await start(p);
  await p.waitForSelector('.ana image', { state:'detached' });
  assert.equal(await p.locator('.ana text').count(), 12);
  assert.equal(await p.locator('.ana :is(#hh,#mh,#sh)[transform]').count(), 3);
  await p.clock.fastForward(1900);
  await p.clock.runFor(50);
  assert.ok(await p.locator('#banner .proctor-sign image').isHidden());
  assert.equal(await p.locator('#banner .proctor-sign path').getAttribute('stroke-dashoffset'), '0');
  assert.equal(await p.locator('#omr .sign .proctor-sign path').getAttribute('stroke-dashoffset'), '0');
  assert.equal(await p.locator('#omr .b.on').count(), 0);
  await p.close();
}

async function watchLandscape(tablet) {
  const p = await pageFor(tablet ? 768 : 390, tablet ? 1024 : 844, true);
  await start(p, { omr: tablet ? 'digital' : 'paper' });
  if (tablet) await p.locator('#omr-display').dispatchEvent('click');
  for (const [width, height] of [[568, 320], [667, 375], [844, 390], [926, 428]]) {
    await p.setViewportSize({ width, height });
    await p.clock.runFor(60);
    const hidden = await p.evaluate(() => {
      const get = s => document.querySelector(s);
      // 별도 시험으로 확인하는 잠금 거부 상태를 화면에도 함께 표시합니다.
      const warning = get('#wake-warning');
      warning.hidden = false;
      warning.textContent = '화면 꺼짐 방지를 켜지 못했습니다. 기기의 자동 잠금 설정을 확인하세요.';
      const required = ['.ana', '#remain', '#wake-warning', '#banner', '#lap', '#mute', '#stop'];
      if (get('#omr-display')) required.push('#omr-display');
      return required.filter(s => {
        const el = get(s), r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1) return true;
        return !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
    });
    assert.deepEqual(hidden, [], [tablet ? '태블릿 시계' : '종이', width, height, ...hidden].join(' '));
  }
  // 저장·오디오 문제는 잠금 안내 위에 겹치면 안 됩니다.
  assert.ok(await p.evaluate(() => {
    const alerts = ['wake-warning', 'draft-warning', 'audio-warning'].map(id => document.getElementById(id));
    alerts.forEach(el => { el.hidden = false; });
    const rects = alerts.map(el => el.getBoundingClientRect());
    return rects.every((r, i) => r.height > 0 && (!i || r.top >= rects[i - 1].bottom - 1));
  }));
  assert.equal(await p.locator('#omr .b.on').count(), 0);
  await p.close();
}

try {
  await verifyVisit();
  await watchLandscape(false);
  await watchLandscape(true);
  await verifyMissingPhotos();
  for (const touch of [false, true]) {
    const p = touch ? await pageFor(768, 1024, true) : await pageFor(1280, 800, false);
    await start(p);
    const sizes = touch ? [[768,1024],[390,844],[320,568],[844,390],[667,375],[600,340],[390,844]] :
      [[1280,800],[1024,768],[1366,550],[1366,501],[900,550]];
    for (const [w,h] of sizes) for (const expanded of [false, true]) await verifyLayout(p, w, h, expanded);
    assert.equal(await p.locator('#omr .b.on').count(), 0);
    await p.close();
  }
  assert.deepEqual(errors, []);
  console.log('OK · 감독관 서명 복원·듣기·음소거·사진 누락, 시계 확대·회전과 답란·제출 버튼');
} finally { await browser.close(); }

// 실제 브라우저의 최소 글자 설정은 루트 글꼴 크기를 바꾸는 것과 다릅니다.
const large = await chromium.launch({ args: ['--mute-audio', '--blink-settings=minimumFontSize=28'] });
try {
  const p = await pageFor(768, 1024, true, false, large);
  await start(p);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.clock.runFor(100);
  assert.ok(await p.evaluate(() => {
    const button = document.querySelector('#omr-display'), r = button.getBoundingClientRect();
    const timer = document.querySelector('#remain').getBoundingClientRect();
    return parseFloat(getComputedStyle(button).fontSize) >= 28 && r.left > timer.right &&
      r.right <= 360 && document.documentElement.scrollWidth <= 360 && button.scrollWidth <= button.clientWidth + 1 &&
      document.querySelector('#exam-sheet-scroll').clientHeight >= 90;
  }), '최소 글자 28px · 시계와 버튼을 분리하고 필적 확인란을 열어 둡니다.');
  await p.locator('#omr [data-jump="q1"]').dispatchEvent('click');
  await p.clock.runFor(100);
  const answer = p.locator('#omr .b[data-q="1"][data-v="3"]');
  const r = await answer.boundingBox();
  assert.ok(r.width >= 18 && r.height >= 28);
  await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  assert.equal(await answer.getAttribute('aria-pressed'), 'true');
  await p.locator('#omr-display').dispatchEvent('click');
  await p.locator('#omr-display').dispatchEvent('click');
  assert.equal(await answer.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  console.log('OK · 최소 글자 28px와 360px 분할 화면에서 시험 시계·답안 입력');
} finally { await large.close(); }
