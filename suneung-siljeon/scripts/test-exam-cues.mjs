// 시계 확대·화면 회전·감독관 안내가 함께 일어나도 답을 표시할 수 있어야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageFor(width, height, touch) {
  const p = await browser.newPage({
    viewport: { width, height }, screen: { width, height }, isMobile: touch, hasTouch: touch,
    reducedMotion: 'reduce', colorScheme: touch ? 'dark' : 'light', serviceWorkers: 'block'
  });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    return r.fulfill({ path: f });
  });
  await p.clock.install({ time: new Date('2026-12-29T10:00:00+09:00') });
  await p.clock.pauseAt(new Date('2026-12-29T10:05:00+09:00'));
  await p.goto('http://localhost/#setup');
  await p.waitForSelector('#f');
  return p;
}
async function start(p, options = {}) {
  await p.evaluate(async options => {
    const { startRun } = await import('/js/exam/session.js');
    const { S } = await import('/js/core/state.js');
    startRun('suneung', { sys:'y28', scope:'one', subject:'kor', omr:'digital', prep:'0',
      voice:'off', noise:'off', events:'on', coach:'5', ...options });
    S.run.queue[0].evAt = [30, 90];
  }, options);
  await p.waitForSelector('#remain');
  await p.clock.fastForward(26_000);
  await p.clock.fastForward(4_000);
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

try {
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
  console.log('OK · 감독관 안내 중 시계 확대·화면 회전과 OMR 답란·제출 버튼');
} finally { await browser.close(); }
