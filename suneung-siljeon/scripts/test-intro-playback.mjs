// 실제 기록을 사용하지 않고 소개 예시의 재생, 시간 이동과 효과음 중단을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  p.setDefaultTimeout(7000);
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()), f = path.resolve(root, '.' + u.pathname);
    if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    return r.fulfill({ path: f });
  });
  await p.addInitScript(() => {
    const proto = AudioBufferSourceNode.prototype, { start, stop } = proto;
    window.soundLog = { starts: 0, stops: 0 };
    proto.start = function (...args) { soundLog.starts++; return start.apply(this, args); };
    proto.stop = function (...args) { soundLog.stops++; return stop.apply(this, args); };
  });
  const base = Date.parse('2026-12-29T08:00:00+09:00');
  await p.clock.install({ time: new Date(base) });
  await p.clock.pauseAt(new Date(base + 5000));
  await p.goto('http://localhost/intro.html');
  await p.evaluate(async () => {
    const { initStage } = await import('/intro/stage.js');
    window.demo = initStage(document.querySelector('#stage'));
    await document.fonts.ready;
  });
  const time = p.locator('#stage-time'), hold = p.locator('#stage-hold'), replay = p.locator('#stage-replay');
  const sound = p.locator('#stage-sound'), tabs = p.locator('[data-scene]');
  const pressed = button => button.getAttribute('aria-pressed');
  const at = async () => Number(await time.inputValue());
  const advance = ms => p.clock.fastForward(ms);
  const wait = fn => p.waitForFunction(fn, undefined, { polling: 35 });
  assert.equal(await time.count(), 1);
  assert.equal(await p.locator('#stage>svg').count(), 1);
  assert.equal(await pressed(hold), 'true');
  assert.equal(await pressed(sound), 'false');
  assert.equal(await at(), 19);
  assert.equal(await p.locator('.st-score').textContent(), '84');
  await advance(25000);
  assert.equal(await at(), 19, '동작 줄이기를 설정하면 첫 화면은 정지 상태입니다.');
  await hold.press('Enter');
  assert.equal(await at(), 0);
  await advance(25000);
  assert.equal(await pressed(hold), 'true', '동작 줄이기에서는 한 번만 재생합니다.');
  assert.equal(await at(), 24.9);
  assert.equal(await p.getAttribute('#stage>svg', 'opacity'), '1');
  await replay.press('Space');
  await advance(6000);
  assert.equal(await pressed(tabs.nth(1)), 'true');
  const hand = p.locator('#stage image[href$="exam-proctor.webp"]');
  assert.notEqual(await hand.evaluate(el => el.style.display), 'none');
  await hold.press('Space');
  const paused = await at();
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await advance(5000);
  assert.equal(await at(), paused, '사용자가 직접 멈춘 경우 설정 변경 뒤에도 그 장면을 유지합니다.');
  assert.equal(await pressed(hold), 'true');

  for (const [i, still] of [3, 9.2, 19, 23.4].entries()) {
    await tabs.nth(i).click();
    assert.equal(await at(), still);
    assert.equal(await pressed(tabs.nth(i)), 'true');
    assert.equal(await p.locator('[data-scene][aria-pressed=true]').count(), 1);
  }
  await time.press('Home');
  assert.equal(await at(), 0);
  await time.press('ArrowRight');
  assert.equal(await at(), .1);
  assert.match(await time.getAttribute('aria-valuetext'), /본령.*0\.1초/);
  await time.press('End');
  assert.equal(await at(), 24.9);
  await hold.click();
  await advance(25900);
  assert.ok(await at() < 1.2, '일반 설정에서는 다음 회차를 이어서 재생합니다.');
  const track = await time.boundingBox();
  await p.mouse.click(track.x + track.width / 2, track.y + track.height / 2);
  assert.ok(await at() > 12 && await at() < 13);
  assert.equal(await pressed(hold), 'true');
  await replay.click();
  await p.evaluate(() => demo.seek(6.2));
  await advance(5000);
  assert.equal(await at(), 6.2, '예약된 이전 프레임이 지정한 시점을 덮어쓰지 않습니다.');

  await replay.click();
  await advance(5000);
  const thumb = await time.boundingBox(), origin = await at();
  await p.mouse.move(thumb.x + 7 + (thumb.width - 14) * origin / 24.9, thumb.y + thumb.height / 2);
  await p.mouse.down();
  await advance(2800);
  await p.mouse.up();
  assert.equal(await at(), origin, '손잡이를 누르고 있으면 해당 장면이 밀리지 않습니다.');
  assert.equal(await pressed(hold), 'true');
  await hold.focus();
  await p.keyboard.down('Enter');
  await p.keyboard.down('Enter');
  await p.keyboard.up('Enter');
  assert.equal(await pressed(hold), 'false', 'Enter를 길게 눌러도 재생이 한 번만 전환됩니다.');

  // 음원은 로컬에서 실제로 예약하지만 브라우저 출력은 끕니다.
  assert.deepEqual(await p.evaluate(() => soundLog), { starts: 0, stops: 0 });
  await sound.click();
  await wait(() => soundLog.starts > 0);
  assert.equal(await pressed(sound), 'true');
  await hold.click();
  assert.ok(await p.evaluate(() => soundLog.stops > 0));
  await hold.click();
  await p.evaluate(() => demo.pause());
  await advance(5000);
  assert.equal(await pressed(hold), 'true');
  assert.equal(await pressed(sound), 'false');
  assert.equal(await at(), 3.6);

  await sound.click();
  await p.click('#quick-listen');
  assert.equal(await pressed(sound), 'false');
  assert.equal(await pressed(p.locator('#quick-listen')), 'true');
  await sound.click();
  assert.equal(await pressed(p.locator('#quick-listen')), 'false');
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await advance(6000);
  assert.equal(await at(), 3.6);
  assert.equal(await pressed(sound), 'false');
  await p.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await advance(1000);
  assert.ok(await at() > 4);
  assert.equal(await pressed(sound), 'false');

  await sound.click();
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await advance(6000);
  assert.equal(await at(), 3.6);
  assert.equal(await pressed(sound), 'false');
  await p.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await advance(1000);
  assert.ok(await at() > 4);
  await sound.click();
  await p.locator('footer').last().scrollIntoViewIfNeeded();
  await wait(() => document.querySelector('#stage-sound').getAttribute('aria-pressed') === 'false');
  await advance(6000);
  assert.equal(await at(), 3.6);
  await p.evaluate(() => demo.pause());

  for (const width of [180, 240, 280, 320, 360, 740, 768, 844, 921, 1280]) {
    await p.setViewportSize({ width, height: width === 844 ? 390 : 900 });
    const bad = await p.evaluate(() => {
      const wrap = document.querySelector('.stage-wrap').getBoundingClientRect();
      const controls = document.querySelectorAll('.stage-controls button, #stage-time, #stage-sound, [data-scene]');
      return [...controls].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width < 43.9 || r.height < 43.9 || r.left < wrap.left || r.right > wrap.right + .5;
      }).map(el => el.id || el.textContent);
    });
    assert.deepEqual(bad, [], `${width}px에서 재생 단추가 잘리거나 작습니다.`);
  }

  // 첫 방문에 사진 한 장씩 실패하거나 늦어져도 장면을 보며 원하는 시점으로 이동할 수 있습니다.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.setViewportSize({ width: 390, height: 844 });
  let missing, release;
  const loaded = new Promise(done => { release = done; });
  const photos = '**/img/exam-*.webp';
  await p.route(photos, async r => {
    if (missing === 'all') await loaded;
    else if (r.request().url().endsWith('exam-' + missing + '.webp')) return r.fulfill({ status: 404, body: 'not found' });
    return r.fallback();
  });
  const snapshot = (name, seconds) => p.evaluate(async ({ name, seconds }) => {
    const { initStage } = await import('/intro/stage.js');
    const box = document.querySelector('#stage');
    initStage(box).seek(seconds);
    const photo = box.querySelector(`image[href$="exam-${name}.webp"]`);
    const hidden = getComputedStyle(photo).visibility === 'hidden';
    const hands = name === 'proctor' || name === 'hand';
    if (!hands) {
      const base = box.querySelector(name === 'watch' ? '.st-watch circle' : '.st-paper');
      return [hidden, base.getBoundingClientRect().width > 20 && getComputedStyle(base).visibility === 'visible'];
    }
    const pen = photo.nextElementSibling;
    if (!pen?.matches('.st-spare') || getComputedStyle(pen).display === 'none') return [hidden, false];
    const line = name === 'proctor' ? photo.previousElementSibling : [...box.querySelectorAll('.st-mark')].find(el => {
      const f = +el.getAttribute('stroke-dashoffset');
      return f > 0 && f < 1;
    });
    const ink = line.getPointAtLength(line.getTotalLength() * (1 - +line.getAttribute('stroke-dashoffset'))).matrixTransform(line.getScreenCTM());
    const tip = new DOMPoint().matrixTransform(pen.getScreenCTM());
    return [hidden, Math.hypot(ink.x - tip.x, ink.y - tip.y) < .2];
  }, { name, seconds });
  const examples = [['watch', 2.8], ['paper', 19], ['proctor', 6.2], ['hand', 9.2]];
  for (const [name, seconds] of examples) {
    missing = name;
    await p.reload();
    assert.deepEqual(await snapshot(name, seconds), [true, true], name + ' 사진 누락');
  }
  missing = 'all';
  try {
    await p.reload({ waitUntil: 'domcontentloaded' });
    for (const [name, seconds] of examples) assert.deepEqual(await snapshot(name, seconds), [true, true], name + ' 지연');
  } finally {
    release();
  }
  await p.waitForLoadState('load');
  assert.equal(await p.locator('.st-spare').count(), 0);
  assert.equal(await pressed(hold), 'true');
  assert.equal(await at(), 9.2, '사진이 늦게 도착해도 시점과 정지 상태는 유지됩니다.');
  assert.ok(await p.locator('#stage image').evaluateAll(els => els.every(el => getComputedStyle(el).visibility === 'visible')));
  await p.unroute(photos);

  // 파일을 불러오지 못하거나 Web Audio가 없어도 조작할 수 있고 원인을 알립니다.
  await p.route('**/sounds/**', r => r.abort());
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.reload();
  await sound.click();
  await wait(() => !!document.querySelector('.stage-notice').textContent);
  assert.equal(await pressed(sound), 'false');
  assert.match(await p.locator('.stage-notice').innerText(), /불러오지 못했습니다/);
  await p.addInitScript(() => { window.AudioContext = window.webkitAudioContext = undefined; });
  await p.reload();
  await sound.press('Enter');
  assert.equal(await pressed(sound), 'false');
  assert.equal(await pressed(hold), 'true');
  assert.match(await p.locator('.stage-notice').innerText(), /재생할 수 없습니다/);
  assert.deepEqual(errors, []);
  console.log('INTRO PLAYBACK OK');
} finally {
  await browser.close();
}
