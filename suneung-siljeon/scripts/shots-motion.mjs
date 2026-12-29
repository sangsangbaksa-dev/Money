// 소개 무대와 시험 시계를 같은 시각에 찍습니다. node suneung-siljeon/scripts/shots-motion.mjs [저장 폴더] [360x760 844x390 ...]
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const [folder, ...sizes] = process.argv.slice(2);
const out = folder || await mkdtemp(path.join(tmpdir(), 'suneung-motion-'));
await mkdir(out, { recursive: true });
if (!sizes.length) sizes.push('360x760', '768x900', '1280x900', '844x390', '921x768', '1366x550');
const frames = [['bell', 2.9], ['sign', 6.25], ['mark', 9.6], ['second', 12.67], ['score', 19], ['chart', 23.4]];

// 재생 속도와 브라우저 부하의 영향을 받지 않도록, 무대에서 제공하는 시각 이동을 씁니다.
async function inspectStage() {
  const box = document.getElementById('stage');
  const seek = window.seekStage;
  const photos = [...box.querySelectorAll('image')];
  await Promise.all(photos.map(async el => {
    const img = new Image();
    img.src = el.getAttribute('href');
    await img.decode();
    if (!/exam-(hand|proctor)\.webp$/.test(img.src)) return;
    // 투명 배경의 손 사진을 바꿔도 SVG 원점에 실제 펜촉이 맞닿아 있는지 확인합니다.
    const x = -el.x.baseVal.value * img.naturalWidth / el.width.baseVal.value;
    const y = -el.y.baseVal.value * img.naturalHeight / el.height.baseVal.value;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 5;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, Math.round(x) - 2, Math.round(y) - 2, 5, 5, 0, 0, 5, 5);
    if (!ctx.getImageData(0, 0, 5, 5).data.some((byte, i) => i % 4 === 3 && byte > 150))
      throw Error(img.src + ' 펜촉 기준점이 비었습니다.');
  }));
  await document.fonts.ready;
  const frame = box.parentElement.getBoundingClientRect();
  const sound = document.getElementById('stage-sound').getBoundingClientRect();
  const marks = [...box.querySelectorAll('.st-mark')], pen = box.querySelector('.st-pen');
  const hand = photos.find(el => el.getAttribute('href').endsWith('exam-proctor.webp'));
  const signing = hand.previousElementSibling;
  const seen = new Set();
  let maxDistance = 0;
  function trace(path, tool) {
    const progress = 1 - +path.getAttribute('stroke-dashoffset');
    if (progress <= 0 || progress >= 1) return;
    if (tool.getAttribute('opacity') === '0' || getComputedStyle(tool).display === 'none')
      throw Error('잉크가 그려지는 동안 펜이 숨겨졌습니다.');
    const tip = new DOMPoint().matrixTransform(tool.getScreenCTM());
    const ink = path.getPointAtLength(progress * path.getTotalLength()).matrixTransform(path.getScreenCTM());
    if (tip.x < frame.left || tip.x > frame.right || tip.y < frame.top || tip.y > frame.bottom ||
        (tip.x > sound.left && tip.x < sound.right && tip.y > sound.top && tip.y < sound.bottom))
      throw Error('펜촉이 잘렸거나 소리 버튼에 가렸습니다.');
    maxDistance = Math.max(maxDistance, Math.hypot(tip.x - ink.x, tip.y - ink.y));
    seen.add(path);
  }
  // 20문항에 각각 여러 번 접촉하고 서명하는 동안 두 펜촉과 그려지는 획의 위치를 대조합니다.
  for (let i = 50; i <= 156; i++) {
    seek(i / 10);
    trace(signing, hand);
    for (const m of marks) trace(m, pen);
  }
  const count = selector => box.querySelectorAll(selector + '[stroke-dashoffset="0"]').length;
  const filled = count('.st-mark');
  seek(19);
  const clipped = [...box.parentElement.querySelectorAll('button')].filter(button => {
    const r = button.getBoundingClientRect();
    return r.width && (r.left < frame.left - 1 || r.right > frame.right + 1);
  }).map(button => button.id || button.textContent.trim());
  return { clipped, traces: seen.size, filled, graded: count('.st-red'), maxDistance, score: box.querySelector('.st-score').textContent };
}

async function startExam() {
  const { startRun } = await import('/js/exam/session.js');
  const { S } = await import('/js/core/state.js');
  startRun('suneung', { sys: 'y28', scope: 'one', subject: 'kor', omr: 'digital', prep: '0', voice: 'off', noise: 'off', events: 'on' });
  const session = S.run.queue[0];
  session.t0 = Date.now() - 2400000;
  session.evAt = [2400];
  document.querySelector('#banner').hidden = true;
}

function overlaps() {
  const pairs = [['#omr-pen', '#submit'], ['.omr-phrase', '#submit'], ['#banner', '.clock'], ['#banner', '.examctl']];
  return pairs.filter(pair => {
    const [a, b] = pair.map(s => document.querySelector(s)?.getBoundingClientRect());
    return a && b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  });
}

const issues = [];
const browser = await chromium.launch({ args: ['--mute-audio'] });
let count = 0;
try {
  for (const size of sizes) for (const colorScheme of ['light', 'dark']) {
    assert.match(size, /^[1-9]\d*x[1-9]\d*$/, '화면 크기는 360x760처럼 입력하세요.');
    const [width, height] = size.split('x').map(Number);
    const page = await browser.newPage({ viewport: { width, height }, colorScheme,
      hasTouch: width < 920, isMobile: width < 920, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      const errors = [], id = size + '-' + colorScheme;
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', async r => {
        const u = new URL(r.request().url());
        const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
        if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
        if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
        // 로컬 검사 페이지에서만 이미 생성된 무대의 seek를 호출할 수 있게 합니다.
        if (u.pathname === '/intro/intro.js') return r.fulfill({ contentType: 'text/javascript',
          body: await readFile(f, 'utf8') + '\nwindow.seekStage = stage.seek;' });
        return r.fulfill({ path: f });
      });
      const shot = async (name, area = page) => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id + ' ' + name + ' 가로 넘침');
        await area.screenshot({ path: path.join(out, name + '-' + id + '.png'), animations: 'disabled' });
        count++;
      };
      await page.goto('http://localhost/intro.html');
      await page.waitForSelector('#stage .st-mark', { state: 'attached' });
      const { clipped, maxDistance, ...report } = await page.evaluate(inspectStage);
      if (clipped.length) issues.push({ id, clipped });
      assert.deepEqual(report, { traces: 21, filled: 20, graded: 20, score: '84' }, id);
      assert.ok(maxDistance < 1, id + ' 펜촉 오차 ' + maxDistance + 'px');
      for (const [name, t] of frames) {
        await page.evaluate(t => window.seekStage(t), t);
        await shot(name, page.locator(name === 'bell' ? '.hero' : '.stage-wrap'));
      }
      await page.goto('http://localhost/#setup');
      await page.waitForSelector('#f');
      await page.clock.setFixedTime(new Date(2028, 10, 1, 9, 20));
      await page.evaluate(startExam);
      await page.waitForSelector('#banner .proctor-sign');
      await shot('exam');
      const overlap = await page.evaluate(overlaps);
      if (overlap.length) issues.push({ id, overlap });
      assert.deepEqual(errors, [], id);
      console.log(id, '서명·마킹 펜촉 최대 오차', maxDistance.toFixed(3), 'px');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
console.log('MOTION SHOTS', count, out);
assert.deepEqual(issues, [], '소개 버튼 잘림 또는 시험 화면 겹침');
