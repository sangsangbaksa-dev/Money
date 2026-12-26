// 3D 펭귄: 되는 기기에서만 그림을 대신하고, 안 되면 그림이 그대로 남습니다. 시험 화면에는 나오지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async ({ calm = false, broken = false, save = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: calm ? 'reduce' : 'no-preference' }), hits = [], errors = [];
  await ctx.addInitScript(save => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); if (save) Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true, addEventListener() {} }) }); localStorage.setItem('md.seenWelcome', 'true'); }, save);
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url()); if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (u.pathname.includes('/vendor/three/')) { hits.push(u.pathname); if (broken) return r.abort(); }
    return r.fulfill({ path: path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname)) }).catch(() => r.fulfill({ status: 404, body: '' }));
  });
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto('http://localhost/#home'); await p.waitForSelector('.start-buddy img', { state: 'attached' });
  return { ctx, p, hits, errors };
};
try {
  let { ctx, p, hits, errors } = await open();
  await p.waitForSelector('.start-buddy canvas.m3d', { timeout: 20000 });
  assert.equal(await p.locator('.start-buddy img').evaluate(i => i.style.visibility), 'hidden');
  assert.equal(await p.locator('canvas.m3d').getAttribute('aria-hidden'), 'true');
  // 누르면 뛰어도 화면이 밀리지 않고, 시험 화면으로 가면 사라집니다
  await p.locator('canvas.m3d').click(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.evaluate(async () => (await import('/js/exam/session.js')).startRun('suneung', { sys: 'y28', scope: 'one', subject: 'kor', prep: '0', omr: 'digital', noise: 'off', voice: 'off' }));
  await p.waitForSelector('#omr .sheet'); assert.equal(await p.locator('canvas.m3d').count(), 0); assert.deepEqual(errors, []); await ctx.close();
  for (const [name, o, loads] of [['움직임 줄이기', { calm: true }, 0], ['데이터 절약', { save: true }, 0], ['내려받기 실패', { broken: true }, 1]]) {
    ({ ctx, p, hits, errors } = await open(o)); await p.waitForTimeout(3200);
    assert.equal(await p.locator('canvas.m3d').count(), 0, name); assert.notEqual(await p.locator('.start-buddy img').evaluate(i => getComputedStyle(i).visibility), 'hidden', name);
    assert.equal(hits.length > 0, loads > 0, name + ' 내려받기'); assert.deepEqual(errors, [], name); await ctx.close();
  }
  console.log('MASCOT OK · 3D 표시, 시험 화면 제외, 그림 대체 3가지');
} finally { await browser.close(); }
