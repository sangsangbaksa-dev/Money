// node scripts/test-trial.mjs
// 공개 체험의 시간·공유·소리 정리를 검사합니다. 외부 요청, 실제 클립보드와 오디오 출력은 차단합니다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { drawCode } from '../public/intro/qr.js';
import { after, test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const cardReady = trial => trial.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
const browser = await chromium.launch({
  args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
});
after(() => browser.close());

const check = (label, run) => test(label, async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(15000);
  const errors = [], audio = [];
  try {
    await ctx.routeWebSocket('**/*', ws => ws.close());
    await ctx.route('**/*', r => {
      const { origin, pathname } = new URL(r.request().url());
      const file = path.resolve(root, '.' + pathname);
      if (origin !== base || !file.startsWith(root) || !/\.(html|css|js|mp3|svg|webp)$/.test(file) || r.request().method() !== 'GET') return r.abort();
      if (pathname.endsWith('.mp3')) audio.push(pathname);
      return r.fulfill({ path: file });
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        async writeText(s) { if (window.deny) throw new Error('denied'); window.copied = s; }
      } });
    });
    await p.goto(base + '/intro.html?set=321&subject=tam2&ref=private#trial');
    const trial = p.locator('#ss-trial[open]');
    await trial.waitFor();
    assert.deepEqual(audio, []);
    await run(p, trial, name => trial.locator(`[data-act="${name}"]`).click());
    assert.deepEqual(errors, []);
    assert.deepEqual(await p.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]), []);
  } finally { await ctx.close(); }
});

check('숫자 키로 입력·취소하고 30초가 지나면 남은 칸은 빈칸으로 채점합니다.', async (p, trial, click) => {
  await p.clock.install();
  await click('sound'); await click('start');
  const keys = await trial.locator('.tr-row b').allTextContents();
  for (const key of keys.slice(0, 3)) await p.keyboard.press(key);
  await p.keyboard.press('Backspace');
  await p.clock.fastForward(31000);
  assert.equal(await trial.locator('.tr-points b').textContent(), '2');
  assert.deepEqual(await trial.locator('dd').allTextContents(), ['0개', '8개', '30.0초']);
  await click('retry');
  assert.deepEqual(await trial.locator('.tr-row b').allTextContents(), keys);
});

check('링크에는 세트와 과목만 남기고, 같은 점수·시간이면 다른 답을 골라도 같은 PNG를 저장합니다.', async (p, trial, click) => {
  await p.clock.install({ time: new Date('2026-12-01T08:00:00Z') });
  await p.clock.pauseAt(new Date('2026-12-01T08:01:00Z'));
  await click('sound');
  const image = async n => {
    await click(n === 1 ? 'start' : 'retry');
    const answer = +await trial.locator('.tr-row b').first().textContent();
    await p.keyboard.press(String((answer + n - 1) % 5 + 1));
    await p.clock.fastForward(5000);
    await click('finish');
    await cardReady(trial);
    const [download] = await Promise.all([p.waitForEvent('download'), click('save')]);
    return buffer(await download.createReadStream());
  };
  const first = await image(1);
  assert.equal(first.readUInt32BE(16), 1080);
  assert.equal(first.readUInt32BE(20), 1350);
  assert.ok(first.equals(await image(2)));
  assert.equal(await p.evaluate(() => window.copied), undefined);
  const url = base + '/intro.html?set=321&subject=tam2#trial';
  await click('copy');
  assert.equal(await p.evaluate(() => window.copied), url);
  await p.evaluate(() => { window.deny = true; });
  await click('copy');
  assert.equal(await trial.locator('input:visible').inputValue(), url);
});

// 표준 바이트 모드 5-M, 마스크 0으로 독립 생성한 37×37 모듈을 비교합니다.
test('도전과 시간표 이미지의 QR에 같은 세트·시각을 담습니다.', () => {
  const cases = [
    ['intro.html?set=321&subject=tam2#trial', '012c380c22bd6a1421dffde8b9a47a46640970fadec6f35ce43b0b5727df0efb'],
    ['2028.html?range=fourth&start=19%3A00', 'fcc4fdf0cca92a1ac5522c83604da2011feb4a3f6278d94f305dd3ec44509c95'],
  ];
  for (const [route, expected] of cases) {
    const cells = new Uint8Array(37 * 37);
    drawCode({
      fillRect(x, y, w, h) {
        if (this.fillStyle === '#fff') return assert.deepEqual([x, y, w, h], [0, 0, 45, 45]);
        assert.ok(x >= 4 && x < 41 && y >= 4 && y < 41 && w === 1 && h === 1);
        cells[(y - 4) * 37 + x - 4] = 1;
      }
    }, 0, 0, 1, route);
    assert.equal(createHash('sha256').update(cells).digest('hex'), expected);
  }
});

check('친구에게 QR을 보여 줄 때는 점수를 가리고, 같은 세트에서만 직전 기록을 비교합니다.', async (p, trial, click) => {
  await click('sound');
  await click('start');
  const keys = await trial.locator('.tr-row b').allTextContents();
  const run = async n => {
    for (const k of keys.slice(0, n)) await p.keyboard.press(k);
    await click('finish');
  };
  await run(9);
  assert.equal(await trial.locator('.tr-last').count(), 0);
  await click('qr');
  assert.ok(await trial.locator('canvas').isVisible());
  assert.equal(await trial.locator('.tr-result').count(), 0);
  await p.keyboard.press('Escape');
  assert.equal(await trial.locator('.tr-points b').textContent(), '9');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.act), 'qr');
  await click('qr'); await click('back');
  await click('retry'); await run(10);
  assert.match(await trial.locator('.tr-last').textContent(), /직전 9\/10.*1개 더 일치/);
  await click('change');
  await trial.locator('select').selectOption('kor');
  await click('start'); await run(1);
  assert.equal(await trial.locator('.tr-last').count(), 0);
});

check('점수가 달라도 친구용 PNG와 기기 공유 내용은 같고, 공유를 취소해도 복사하지 않습니다.', async (p, trial, click) => {
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'share', { async value(data) {
      if (window.shareError) throw new DOMException('공유 중단', window.shareError);
      window.shared = data;
    } });
  });
  await click('sound');
  const invite = async (action, count) => {
    await click(action);
    const keys = await trial.locator('.tr-row b').allTextContents();
    for (const key of keys.slice(0, count)) await p.keyboard.press(key);
    await click('finish');
    assert.equal(await trial.locator('.tr-points b').textContent(), String(count));
    await p.evaluate(() => { window.shared = null; });
    await click('share');
    const data = await p.evaluate(() => window.shared);
    assert.equal(data.url, base + '/intro.html?set=321&subject=tam2#trial');
    assert.deepEqual(Object.keys(data).sort(), ['text', 'title', 'url']);
    await click('qr');
    await cardReady(trial);
    const [download] = await Promise.all([p.waitForEvent('download'), click('invite-save')]);
    assert.equal(download.suggestedFilename(), 'suneung-siljeon-invite.png');
    await click('back');
    return { data, png: await buffer(await download.createReadStream()) };
  };
  const first = await invite('start', 1), second = await invite('retry', 10);
  assert.deepEqual(first.data, second.data);
  assert.ok(first.png.equals(second.png));
  await p.evaluate(() => { window.shareError = 'AbortError'; });
  await click('share');
  assert.equal(await trial.locator('input').isVisible(), false);
  assert.equal(await p.evaluate(() => window.copied), undefined);
  await p.evaluate(() => { window.shareError = 'NotAllowedError'; });
  await click('share');
  assert.equal(await trial.locator('input:visible').inputValue(), base + '/intro.html?set=321&subject=tam2#trial');
});

check('QR을 그릴 수 없어도 점수를 숨기고 같은 세트의 링크를 복사합니다.', async (p, trial, click) => {
  await click('sound'); await click('start'); await p.keyboard.press('1'); await click('finish');
  await p.evaluate(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await click('qr');
  assert.equal(await trial.locator('.tr-result, canvas:visible, [data-act="invite-save"]:visible').count(), 0);
  await click('copy');
  assert.equal(await p.evaluate(() => window.copied), base + '/intro.html?set=321&subject=tam2#trial');
});

check('준비 방송을 들으며 도전을 시작했다가 취소해도 예약한 책장 소리가 남지 않습니다.', async (p, trial, click) => {
  await p.evaluate(() => {
    const live = window.live = new Set(), start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      live.add(this);
      this.addEventListener('ended', () => live.delete(this));
      return start.apply(this, args);
    };
  });
  await click('preview');
  await p.waitForFunction(() => window.live.size === 1);
  await click('start');
  await p.waitForFunction(() => window.live.size >= 23);
  await p.keyboard.press('Escape');
  await trial.waitFor({ state: 'hidden' });
  await p.waitForFunction(() => !window.live.size);
  assert.equal(await p.evaluate(() => location.hash), '');
});
