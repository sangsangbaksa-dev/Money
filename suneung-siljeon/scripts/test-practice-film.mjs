// 로컬 합성 환경에서 소개 영상의 요청 시점, 재생, 구간 이동, 연결 복구를 확인합니다.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitForWaitingWorker } from './wait-sw.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const film = '/media/practice-24.mp4', bytes = await readFile(path.join(root, film));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
let calls = 0, interrupt = false, nextVersion = false;
const server = createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (url === film) {
      calls++;
      if (interrupt) return res.destroy();
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      const start = range ? +range[1] : 0, end = Math.min(range?.[2] ? +range[2] : bytes.length - 1, bytes.length - 1);
      if (start > end) { res.writeHead(416); return res.end(); }
      if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.length);
      res.writeHead(range ? 206 : 200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store',
        'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
      return res.end(bytes.subarray(start, end + 1));
    }
    const file = path.resolve(root, '.' + (url === '/' ? '/index.html' : url));
    if (!file.startsWith(root)) throw Error();
    let body = url === '/js/config.js' ? 'export const CONFIG={};' : await readFile(file);
    if (url === '/sw.js' && nextVersion) body = body.toString().replace(/suneung-siljeon-v\d+/, 'suneung-siljeon-film-next');
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});

async function checkScreen(width, height) {
  const sw = width === 360, desktop = width === 1280;
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: sw ? 'dark' : 'light',
    isMobile: !desktop, hasTouch: !desktop, serviceWorkers: sw ? 'allow' : 'block', reducedMotion: desktop ? 'no-preference' : 'reduce' });
  try {
    await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    const p = await ctx.newPage(), errors = [], startCalls = calls;
    const pressed = id => p.locator(id).getAttribute('aria-pressed');
    const video = p.locator('#practice-video'), dialog = p.locator('#film-dialog'), open = p.locator('#film-open');
    const playing = () => p.waitForFunction(() => {
      const v = document.getElementById('practice-video');
      return !v.paused && v.currentTime > 0 && v.readyState >= 2;
    });
    const closed = async () => {
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await video.evaluate(v => v.paused && !v.hasAttribute('src')));
      assert.equal(await pressed('#stage-hold'), 'true');
      assert.equal(await pressed('#stage-sound'), 'false');
    };
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto(base + 'intro.html');
    await open.waitFor();
    assert.equal(await video.getAttribute('preload'), 'none');
    assert.equal(await open.getAttribute('aria-controls'), 'film-dialog');
    assert.equal(await video.getAttribute('aria-describedby'), 'film-text');
    if (sw) {
      await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
      await p.waitForFunction(() => !!navigator.serviceWorker.controller);
      await p.reload();
      await open.waitFor();
    }
    assert.equal(calls, startCalls, '첫 방문과 오프라인 설치 중 영상 요청 금지');
    if (desktop) {
      await p.click('#stage-sound');
      assert.equal(await pressed('#stage-sound'), 'true');
      await open.press('Enter');
    } else {
      await p.tap('#quick-listen');
      assert.equal(await pressed('#quick-listen'), 'true');
      await open.tap();
    }
    await dialog.waitFor();
    await playing();
    assert.ok(calls > startCalls);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'film-close');
    await p.waitForFunction(() => {
      const v = document.getElementById('practice-video');
      return !('webkitAudioDecodedByteCount' in v) || v.webkitAudioDecodedByteCount > 0;
    });
    for (const id of ['#quick-listen', '#stage-sound']) assert.equal(await pressed(id), 'false');
    assert.equal(await pressed('#stage-hold'), 'true');
    const details = await video.evaluate(v => {
      const rect = v.getBoundingClientRect();
      return { duration: v.duration, w: v.videoWidth, h: v.videoHeight, accessible: v.controls && v.playsInline,
        fits: rect.left >= -1 && rect.right <= innerWidth + 1 && rect.top >= -1 && rect.bottom <= innerHeight + 1 &&
          document.documentElement.scrollWidth <= innerWidth && v.closest('dialog').scrollWidth <= v.closest('dialog').clientWidth + 1 };
    });
    assert.ok(Math.abs(details.duration - 24) < .2);
    assert.equal(details.w / details.h, 16 / 9);
    assert.ok(details.accessible && details.fits, width + 'px 재생 화면');
    const steps = p.locator('[data-film-at]');
    assert.equal(await steps.count(), 5);
    if (desktop) await video.evaluate(v => { v.muted = true; });
    for (const i of [4, 1, 3, 2, 0]) {
      const btn = steps.nth(i), at = Number(await btn.getAttribute('data-film-at'));
      await btn.press('Enter');
      await p.waitForFunction(t => {
        const v = document.getElementById('practice-video');
        const active = document.querySelector('[data-film-at][aria-current="step"]');
        return active && Number(active.dataset.filmAt) === t && !v.seeking && Math.abs(v.currentTime - t) < 1.5;
      }, at);
    }
    if (sw) {
      // 영상을 보는 중에는 교체를 보류하고, 닫은 뒤 새 서비스 워커가 활성화됩니다.
      nextVersion = true;
      await p.evaluate(async () => {
        navigator.serviceWorker.addEventListener('controllerchange', () => { window.filmUpdated = true; }, { once: true });
        await (await navigator.serviceWorker.getRegistration()).update();
      });
      await waitForWaitingWorker(p);
      assert.equal(await p.evaluate(() => !!window.filmUpdated), false);
    }
    if (desktop) {
      await video.focus();
      await p.keyboard.press('Space');
      await p.waitForFunction(() => document.getElementById('practice-video').paused);
      assert.ok(await video.evaluate(v => v.muted), '장면을 옮겨도 선택한 음소거 상태를 유지합니다.');
      // 기본 동영상 컨트롤의 이동량은 브라우저마다 다릅니다.
      await p.keyboard.press('Home');
      await p.waitForFunction(() => document.getElementById('practice-video').currentTime === 0);
      await p.keyboard.press('ArrowRight');
      await p.waitForFunction(() => document.getElementById('practice-video').currentTime > 0);
      await p.keyboard.press('Space');
      await playing();
      await p.keyboard.press('Escape');
    } else await p.tap('#film-close');
    await closed();
    await p.waitForFunction(() => document.activeElement?.id === 'film-open');
    if (sw) {
      await p.waitForFunction(() => !!window.filmUpdated);
      assert.equal(await p.evaluate(async url => !!await caches.match(url), film), false);
      await ctx.setOffline(true);
      await open.tap();
      await p.locator('#film-retry').waitFor();
      assert.ok(await p.locator('#film-dialog details').evaluate(d => d.open));
      assert.match(await p.locator('#film-dialog [role=status]').textContent(), /인터넷/);
      assert.ok(await video.evaluate(v => v.paused));
      await ctx.setOffline(false);
      await p.tap('#film-retry');
      await playing();
      await p.tap('#film-close');
      await closed();
    }
    if (desktop) {
      const previous = calls;
      interrupt = true;
      await open.click();
      await p.locator('#film-retry').waitFor();
      assert.ok(calls > previous);
      assert.ok(await p.locator('#film-dialog details').evaluate(d => d.open));
      interrupt = false;
      await p.click('#film-retry');
      await playing();
      await p.goBack();
      await closed();
      assert.equal(p.url(), base + 'intro.html');
    }
    if (width === 768) {
      await open.tap();
      await p.locator('#film-dialog footer a').tap();
      await p.waitForSelector('#f [name=subject]');
      assert.equal(await p.inputValue('#f [name=subject]'), 'kor');
      assert.equal(await p.inputValue('#f [name=scope]'), 'one');
      assert.equal(await p.locator('#omr').count(), 0);
    }
    assert.deepEqual(errors, []);
  } finally { interrupt = false; await ctx.close(); }
}

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  for (const [w, h] of [[360, 760], [768, 900], [1280, 900]]) await checkScreen(w, h);
  console.log('PRACTICE FILM OK · 3개 화면, 재생·장면 이동, 소리·키보드, 연결 복구·SW 교체, 국어 설정');
} finally { await browser.close(); server.close(); }
