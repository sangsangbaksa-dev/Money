// 실제 서비스 워커 두 버전으로 공개 도전 중 새 버전이 기다렸다가 적용되는지 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let old = true;
const worker = await readFile(path.join(root, 'sw.js'), 'utf8');
const revision = worker.match(/const V = '(suneung-siljeon-v\d+)'/)[1];
const previous = revision + '-guest-test-old';
const srv = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw Error('outside');
    let body = name === '/sw.js' ? (old ? worker.replace(`'${revision}'`, `'${previous}'`) : worker) : await readFile(file);
    if (name === '/2028.html') body = body.toString().replace('</head>', `<meta name="test-build" content="${old ? 'old' : 'new'}"></head>`);
    if (name === '/intro/plan.js') body = body.toString() + `\n// test-build:${old ? 'old' : 'new'}\n`;
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(base + 'intro.html?set=2028&subject=kor');
  await p.click('#offline summary'); await p.click('#offline button');
  await p.waitForFunction(() => navigator.serviceWorker.controller && !document.querySelector('#offline button').disabled);
  await p.evaluate(() => { window.controllerChanges = 0; navigator.serviceWorker.addEventListener('controllerchange', () => window.controllerChanges++); });
  assert.ok(await p.evaluate(n => caches.has(n + '-core'), previous));
  await p.click('#ambience summary'); await p.click('#ambient');
  await p.waitForFunction(() => document.querySelector('#ambient').getAttribute('aria-pressed')==='true');
  old = false;
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting, null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => window.controllerChanges), 0);
  assert.equal(await p.getAttribute('#ambient','aria-pressed'), 'true');
  // 새 배포 뒤에도 이전 워커가 관리하는 창은 이전 HTML·스크립트만 함께 써야 합니다.
  const other = await ctx.newPage();
  await other.goto(base + '2028.html');
  assert.equal(await other.locator('meta[name=test-build]').getAttribute('content'), 'old');
  const oldScript = await other.evaluate(async () => (await fetch('/intro/plan.js')).text());
  assert.ok(oldScript.includes('// test-build:old'));
  await other.close();
  await p.click('#ambient'); // 소리 듣기를 멈추면 새 워커를 적용합니다.
  await p.waitForFunction(() => window.controllerChanges === 1);
  assert.ok(await p.evaluate(n => caches.has(n + '-core'), revision));
  await ctx.unrouteAll({ behavior: 'wait' }); await ctx.setOffline(true);
  await p.goto(base + '2028.html?range=fourth&start=19%3A00');
  assert.equal(await p.inputValue('#day-start'), '19:00');
  assert.equal(await p.locator('meta[name=test-build]').getAttribute('content'), 'new');
  assert.ok((await p.evaluate(async () => (await fetch('/intro/plan.js')).text())).includes('// test-build:new'));
  await p.goto(base + 'invite.html?subject=math');
  await p.waitForURL('**/intro.html');
  await p.waitForSelector('#listen');
  await p.goto(base + 'intro.html?set=2028&subject=kor#trial');
  await p.waitForFunction(()=>location.hash === '');
  assert.equal(await p.locator('[data-trial], #ss-trial').count(),0);
  assert.deepEqual(errors, []);
  console.log('GUEST UPDATE OK · 소리 미리 듣기 중 대기, 중지 후 활성화, 오프라인 시간표와 소개');
} finally { await browser.close(); srv.close(); }
