// 실제 서비스 워커가 이미지·효과음을 저장하고 이전 버전으로 돌아갈 때까지 로컬에서 확인합니다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const photos = ['watch', 'paper', 'hand', 'proctor'].map(name => '/img/exam-' + name + '.webp');
photos.push('/img/mascot/mark-256.webp');
const sounds = ['proctor-sign', 'step1', 'step2', 'step3', 'step4'].map(name => '/sounds/' + name + '.mp3');
let release = 10, bad = sounds[0], resume, online = true, videoRequests = 0;
const delay = new Promise(resolve => { resume = resolve; });
const server = createServer(async (req, res) => {
  if (!online) return res.destroy();
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    // 전체를 내려받은 뒤 같은 URL의 일부만 요청하는 동영상 탐색을 흉내 냅니다.
    if (url === '/media/synthetic-range.mp4') {
      videoRequests++;
      const partial = req.headers.range === 'bytes=32-47';
      if (partial) res.setHeader('Content-Range', 'bytes 32-47/256');
      res.writeHead(partial ? 206 : 200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' });
      res.end(Buffer.alloc(partial ? 16 : 256));
      return;
    }
    const file = path.resolve(root, '.' + (url === '/' ? '/index.html' : url));
    if (!file.startsWith(root)) throw Error();
    if (url === photos[2]) await delay;
    let body = await readFile(file), type = types[path.extname(file)] || 'application/octet-stream';
    if (url === '/js/config.js') body = 'export const CONFIG={};';
    if (url === '/sw.js') body = body.toString().replace(/suneung-siljeon-v\d+/, 'suneung-siljeon-v' + release);
    if (url === bad && bad === '/js/main.js') {
      res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return;
    }
    if (url === bad) {
      type = release === 12 ? 'image/webp' : 'text/html';
      body = '<!doctype html><title>Image unavailable</title>';
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Release': String(release) });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});

// 등록 시도 자체가 아니라 해당 작업자의 설치 실패 또는 활성화까지 기다립니다.
async function update() {
  const reg = await navigator.serviceWorker.getRegistration();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('서비스 워커 전환 시간 초과')), 45000);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker.addEventListener('statechange', () => {
        if (!['redundant', 'activated'].includes(worker.state)) return;
        clearTimeout(timer);
        resolve(worker.state);
      });
    }, { once: true });
    reg.update().catch(reject);
  });
}

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 360, height: 760 }, reducedMotion: 'reduce' });
  await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(base + 'intro.html', { waitUntil: 'domcontentloaded' });
  // 시험 중 사용하는 사진을 받지 않아도 첫 화면의 답안지는 독립적으로 그려집니다.
  await p.waitForSelector('#stage #paper-note');
  assert.equal(await p.locator('.answer-stroke[stroke-dashoffset="0.000"]').count(), 6);
  assert.equal(await p.locator('#stage image,video,[data-scene]').count(), 0);
  resume();
  await p.waitForLoadState('load');
  await p.click('.guide-links a[href="#price"]');
  await p.click('#offline summary');
  const save = async () => {
    await p.click('#offline button');
    await p.waitForFunction(() => !document.querySelector('#offline button').disabled);
    return p.locator('#offline [role=status]').textContent();
  };
  bad = '/js/main.js';
  const firstTry = Date.now();
  assert.match(await save(), /다시 받아/);
  assert.ok(Date.now() - firstTry < 15000, '첫 설치 실패를 기다리지 않고 표시합니다.');
  assert.equal(await p.evaluate(async () => (await caches.keys()).some(k => k.endsWith('-core'))), false);
  bad = sounds[0];
  assert.match(await save(), /일부 소리/);
  bad = '';
  assert.match(await save(), /준비됐습니다/);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(videoRequests, 0, '직접 재생하기 전에 동영상을 내려받았습니다.');
  const range = await p.evaluate(async () => {
    const url = '/media/synthetic-range.mp4';
    await (await fetch(url)).arrayBuffer();
    const part = await fetch(url, { headers: { Range: 'bytes=32-47' } });
    return [part.status, part.headers.get('Content-Range'), (await part.arrayBuffer()).byteLength, !!await caches.match(url)];
  });
  assert.deepEqual(range, [206, 'bytes 32-47/256', 16, false], '동영상은 앱에 저장하지 않고 요청한 구간만 받습니다.');
  const versions = () => p.evaluate(async urls => {
    const core = (await caches.keys()).filter(k => k.endsWith('-core'));
    const tags = await Promise.all(urls.map(async url => (await fetch(url + '?test=motion')).headers.get('X-Release')));
    return { core, tags };
  }, photos);
  const snapshot = n => ({ core: ['suneung-siljeon-v' + n + '-core'], tags: photos.map(() => String(n)) });
  assert.deepEqual(await versions(), snapshot(10));

  // 잘못된 손 사진 한 장 때문에 정상 설치본을 잃지 않아야 합니다.
  bad = photos[2];
  for (const version of [11, 12]) {
    release = version;
    assert.equal(await p.evaluate(update), 'redundant', 'v' + release + ' 오류 본문을 WebP로 저장하고 새 워커를 활성화했습니다.');
    assert.deepEqual(await versions(), snapshot(10));
  }

  // 같은 버전 설치를 재시도하고 정상본이 설치되면 더 낮은 버전으로도 전환할 수 있습니다.
  bad = '';
  assert.equal(await p.evaluate(update), 'activated');
  assert.deepEqual(await versions(), snapshot(12));
  release = 9;
  assert.equal(await p.evaluate(update), 'activated');
  assert.deepEqual(await versions(), snapshot(9));

  online = false;
  await ctx.unrouteAll({ behavior: 'wait' });
  await ctx.setOffline(true);
  assert.equal(await p.evaluate(() => navigator.onLine), false);
  await p.goto(base + 'intro.html?from=offline');
  await p.waitForSelector('#stage #sheet-pen', { state: 'attached' });
  await p.evaluate(async ({ photos, sounds }) => {
    await Promise.all(photos.map(src => { const img = new Image(); img.src = src + '?cached'; return img.decode(); }));
    const ac = new OfflineAudioContext(1, 1, 44100);
    for (const url of sounds) {
      const res = await fetch(url + '?cached');
      if (!res.ok || !(await ac.decodeAudioData(await res.arrayBuffer())).duration) throw Error(url);
    }
  }, { photos, sounds });
  await p.locator('#stage-hold').click();
  assert.equal(await p.locator('#stage-hold').getAttribute('data-action'), 'pause');
  assert.deepEqual(await versions(), snapshot(9));
  assert.deepEqual(errors, []);
  console.log('MOTION OFFLINE OK · 정지 화면, 효과음 복구, 영상 구간 요청, 오류 2종 거부, 재시도, 이전 버전 전환, 오프라인 디코딩');
} finally {
  resume();
  await browser.close();
  server.close();
}
