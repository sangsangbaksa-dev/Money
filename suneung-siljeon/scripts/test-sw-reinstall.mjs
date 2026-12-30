// 같은 버전의 설치를 도중에 끊어도 이미 쓰던 시험 화면과 시간표는 열려야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const types = {
  '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.webmanifest':'application/manifest+json', '.json':'application/json', '.png':'image/png',
  '.webp':'image/webp', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.woff2':'font/woff2',
  '.mp3':'audio/mpeg', '.wav':'audio/wav', '.pdf':'application/pdf', '.wasm':'application/wasm',
};
const fetched = [], writes = [], errors = [];
let offline = false, interrupt = false;
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (offline) { res.destroy(); return; }
  if (req.method !== 'GET' || pathname.startsWith('/api/')) {
    writes.push(req.method + ' ' + pathname);
    res.writeHead(405).end();
    return;
  }
  if (pathname === '/trial.html') {
    res.writeHead(200, {'content-type':'text/html;charset=UTF-8', 'cache-control':'no-store'});
    res.end('<!doctype html><meta charset="utf-8"><title>설치 확인</title>');
    return;
  }
  if (pathname === '/extra-test.js') {
    fetched.push(pathname);
    res.writeHead(503).end('not available');
    return;
  }
  try {
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
    if (!file.startsWith(root + path.sep)) throw Error();
    let body = await readFile(file);
    if (interrupt) {
      // 워커 파일은 바꾸고 저장소 이름은 유지한다. 새로 추가한 필수 파일만 실패한다.
      if (pathname === '/sw.js') body = Buffer.from(body.toString() + '\nFILES.push("extra-test.js");\n');
      if (pathname === '/2028.html') body = Buffer.from('<!doctype html><title>부분 변경</title>');
      if (['/index.html','/2028.html'].includes(pathname)) fetched.push(pathname);
    }
    res.writeHead(200, {'content-type':types[path.extname(file)] || 'application/octet-stream',
      'content-length':body.length, 'cache-control':'no-cache'});
    res.end(body);
  } catch { res.writeHead(404).end(); }
});

await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = 'http://127.0.0.1:' + server.address().port;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({args:['--mute-audio',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
try {
  const context = await browser.newContext({viewport:{width:375, height:832}, serviceWorkers:'allow'});
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + '/trial.html');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const snapshot = () => page.evaluate(async () => {
    const key = (await caches.keys()).find(k => k.endsWith('-core'));
    if (!key) return null;
    const cache = await caches.open(key), time = await cache.match('/2028.html');
    const entries = (await cache.keys()).map(r => new URL(r.url).pathname).sort();
    return { key, entries, timetable:(await time?.text())?.includes('agenda-list') };
  });
  const original = await snapshot();
  assert.ok(original?.timetable && original.entries.includes('/index.html'));
  interrupt = true;
  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('두 번째 설치가 끝나지 않았습니다')), 18000);
      registration.addEventListener('updatefound', () => {
        const next = registration.installing;
        const watch = () => {
          if (!['redundant','activated','installed'].includes(next.state)) return;
          clearTimeout(timer);
          resolve(next.state);
        };
        next.addEventListener('statechange', watch);
        watch();
      }, {once:true});
      registration.update().catch(reject);
    });
  });
  assert.equal(state, 'redundant');
  assert.deepEqual(fetched, ['/extra-test.js'], '기존 페이지를 덮어쓰지 않고 빠진 파일만 요청합니다.');
  assert.deepEqual(await snapshot(), original);
  offline = true;
  await context.setOffline(true);
  const response = await page.goto(url + '/2028.html?range=fourth&start=19%3A00');
  assert.equal(response.fromServiceWorker(), true);
  await page.waitForSelector('#agenda-list');
  assert.equal(await page.locator('#plan-end').textContent(), '21:20');
  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  console.log('SW REINSTALL OK · 같은 버전 설치 실패 시 기존 저장본으로 오프라인 시간표 표시');
} finally {
  await browser.close();
  server.close();
}
