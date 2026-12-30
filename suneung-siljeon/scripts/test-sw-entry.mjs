// 실제 새 워커가 설치돼도 재방문한 로그인 화면이 저절로 닫히지 않아야 합니다.
import assert from 'node:assert/strict';
import { waitForWaitingWorker } from './wait-sw.mjs';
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
const previous = revision + '-entry-test-old';
const srv = createServer(async (req, res) => {
  try {
    const name = decodeURIComponent(new URL(req.url, 'http://local').pathname), file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep)) throw Error('outside');
    let body = name === '/sw.js' ? (old ? worker.replace(`'${revision}'`, `'${previous}'`) : worker) : await readFile(file);
    if (name === '/js/config.js') body = "export const CONFIG={ SUPABASE_URL:'https://fixture.invalid', SUPABASE_ANON_KEY:'fixture' };";
    if (name === '/' || name === '/index.html') body = body.toString().replace('</head>', `<meta name="test-build" content="${old ? 'old' : 'new'}"></head>`);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route('**/*', r => {
    if (r.request().url().startsWith(base)) return r.continue();
    if (!r.request().url().startsWith('https://esm.sh/@supabase/')) return r.abort();
    return r.fulfill({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' },
      body: 'export const createClient=()=>({auth:{onAuthStateChange(){},async getSession(){return {data:{session:null}}}}})' });
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(18000);
  const target = base + '?practice=kor&omr=pdf#setup';
  const marker = 'meta[name=test-build]';
  await p.goto(target);
  await p.waitForSelector('#auth');
  await p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await p.goto('about:blank');
  old = false;
  let loads = 0;
  p.on('load', () => loads++);
  await p.goto(target);
  await p.waitForSelector('#auth');
  await p.focus('#auth input[name=email]');
  await waitForWaitingWorker(p);
  // 이전 버전의 시작 요청과 다른 탭에서의 적용 요청을 모두 받은 경우입니다.
  await p.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    reg.waiting.postMessage({ type: 'md-check-update' });
    reg.waiting.postMessage({ type: 'md-check-update', afterTask: true });
  });
  await p.waitForTimeout(1750);
  assert.equal(loads, 1, '로그인 도중 문서를 다시 엶');
  assert.equal(await p.locator(marker).getAttribute('content'), 'old');
  assert.equal(await p.evaluate(() => document.activeElement.name), 'email');
  assert.equal(await p.evaluate(() => sessionStorage.getItem('md.reloadAt')), null);
  assert.equal(new URL(p.url()).search, '?practice=kor&omr=pdf');
  assert.equal(await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting?.state), 'installed');
  await p.evaluate(() => { location.hash = 'welcome'; });
  await p.waitForFunction(() => document.querySelector('meta[name=test-build]')?.content === 'new');
  await p.waitForLoadState();
  assert.equal(loads, 2);
  assert.equal(await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting), null);
  assert.deepEqual(errors, []);
  await ctx.setOffline(true);
  const paper = await p.goto(base + 'paper-trial.html');
  assert.equal(paper?.fromServiceWorker(), true);
  assert.equal(paper.status(), 200);
  assert.equal(await p.evaluate(key => caches.has(key), previous + '-core'), false);
  assert.deepEqual(errors, []);
  console.log('SW ENTRY OK · 로그인과 이동 정보 유지, 안전한 화면에서 한 번 적용, 오프라인 재방문');
} finally { await browser.close(); srv.close(); }
