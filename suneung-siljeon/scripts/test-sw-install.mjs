// 실제 배포나 서버 캐시는 건드리지 않고 워커 설치의 MIME 검사와 버전별 캐시를 확인합니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const webp = readFileSync(new URL('../public/img/mascot/think-128.webp', import.meta.url));
function harness(bad, capacity = Infinity, replacement) {
  const old = new Map([['https://example.test/index.html', 'old HTML'], ['https://example.test/js/main.js', 'old JS']]);
  const buckets = new Map([['suneung-siljeon-v-old-core', old]]), handlers = {};
  const cache = name => {
    if (!buckets.has(name)) buckets.set(name, new Map());
    const m = buckets.get(name);
    return { put: async (key, res) => { if (name.endsWith('-core') && capacity-- <= 0) throw new Error('quota'); m.set(typeof key === 'string' ? key : key.url, await res.text()); }, match: async () => undefined };
  };
  let skipped = 0;
  const self = { registration: {}, addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting: async () => { skipped++; } };
  const response = url => {
    const p = new URL(typeof url === 'string' ? url : url.url).pathname;
    if (p === bad && replacement) return replacement();
    if (p !== bad && p.endsWith('.webp')) return new Response(webp, { headers: { 'Content-Type': 'image/webp' } });
    const type = p === bad ? 'text/html' : p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.html') ? 'text/html' : p.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream';
    return new Response(p, { status: 200, headers: { 'Content-Type': type } });
  };
  runInNewContext(code, { self, location: new URL('https://example.test/sw.js'), URL, Request, Response, fetch: async url => response(url), caches: { has: async name => buckets.has(name), open: async name => cache(name), delete: async name => buckets.delete(name) }, Promise, console });
  const install = () => { let p; handlers.install({ waitUntil(v) { p = v; } }); return p; };
  return { install, buckets, skipped: () => skipped };
}
const bad = harness('/js/main.js');
await assert.rejects(bad.install(), /incomplete core version.*js\/main.js/);
assert.equal(bad.skipped(), 0, 'JS 대신 200 HTML이 와도 새 워커를 활성화하면 안 됩니다.');
for (const name of ['watch', 'hand', 'paper', 'proctor']) {
  const path = '/img/exam-' + name + '.webp';
  for (const [type, bytes] of [
    ['text/html', webp], ['image/webp', '<!doctype html><title>Unavailable</title>'],
    ['image/webp', webp.subarray(0, 40)], ['image/webp', ''],
  ]) {
    const broken = harness(path, Infinity, () => new Response(bytes, { headers: { 'Content-Type': type } }));
    await assert.rejects(broken.install(), e => e.message.includes(path.slice(1)), path);
    assert.equal(broken.skipped(), 0);
    assert.deepEqual([...broken.buckets.keys()].filter(k => k.endsWith('-core')), ['suneung-siljeon-v-old-core']);
    assert.equal(broken.buckets.get('suneung-siljeon-v-old-core').get('https://example.test/index.html'), 'old HTML');
  }
}
// 장식 그림은 손상된 응답을 버리되, 이것만으로 시험 앱 업데이트가 막히면 안 됩니다.
const decoration = '/img/mascot/mark-256.webp';
for (const replacement of [
  () => new Response('not found', { status: 404 }),
  () => new Response('unavailable', { headers: { 'Content-Type': 'text/html' } }),
  () => new Response(webp.subarray(0, 34), { headers: { 'Content-Type': 'image/webp' } }),
  () => Promise.reject(new Error('network offline')),
]) {
  const partial = harness(decoration, Infinity, replacement);
  await partial.install();
  assert.equal(partial.skipped(), 1);
  assert.ok(![...partial.buckets.values()].some(files => files.has('https://example.test' + decoration)));
}
const normal = harness('');
await normal.install();
assert.equal(normal.skipped(), 1);
const core = [...normal.buckets.entries()].find(([n]) => n.endsWith('-core') && n !== 'suneung-siljeon-v-old-core')[1];
assert.equal(core.get('https://example.test/js/main.js'), '/js/main.js');
assert.ok(core.has('https://example.test/index.html'));
assert.ok(core.has('https://example.test/2028.html'));
assert.equal(core.get('https://example.test' + decoration), webp.toString());
assert.equal(core.get('https://example.test/img/exam-watch.webp'), webp.toString(), '검사해도 원래 응답 본문이 남아야 합니다.');
const quota = harness('', 40);
await assert.rejects(quota.install(), /quota/);
assert.equal(quota.skipped(), 0);
assert.ok(![...quota.buckets.keys()].some(n => n.endsWith('-core') && n !== 'suneung-siljeon-v-old-core'));
assert.deepEqual([...quota.buckets.get('suneung-siljeon-v-old-core').values()], ['old HTML', 'old JS']);
// 오프라인에서 약관·개인정보 처리방침·학원 소개를 열면 앱 화면 대신 그 문서가 나옵니다. 연결되면 서버 문서를 먼저 씁니다.
{
  const handlers = {}, stored = new Map(); let online = true;
  const at = req => (typeof req === 'string' ? req : req.url).split('#')[0];
  const caches = {
    has: async name => [...stored.keys()].some(key => key.startsWith(name + ' ')),
    open: async name => ({ match: async () => undefined, put: async (key, res) => { stored.set(name + ' ' + at(key), await res.text()); } }),
    match: async (req, { cacheName }) => { const hit = stored.get(cacheName + ' ' + at(req)); return hit === undefined ? undefined : new Response(hit); },
    delete: async () => true,
  };
  const modes = new Set();
  const get = async req => {
    if (!online) throw new TypeError('offline');
    const p = new URL(at(req)).pathname; if (req.cache) modes.add(req.cache);
    if (p.endsWith('.webp')) return new Response(webp, { headers: { 'Content-Type': 'application/octet-stream' } });
    const type = p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.html') ? 'text/html' : 'audio/mpeg';
    return new Response((stored.size ? 'server ' : '') + p, { status: 200, headers: { 'Content-Type': type } });
  };
  const self = { registration: {}, addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting: async () => {} };
  runInNewContext(code, { self, location: new URL('https://example.test/sw.js'), URL, Request, Response, fetch: get, caches, Promise, console });
  let done; handlers.install({ waitUntil(v) { done = v; } }); await done;
  assert.ok(!modes.has('reload'), '바뀌지 않은 파일까지 새 버전마다 다시 내려받으면 안 됩니다.');
  const open = async p => { let r; handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://example.test' + p }, respondWith(v) { r = v; }, waitUntil() {} }); return (await r).text(); };
  assert.equal(await open('/terms.html'), 'server /terms.html');
  online = false;
  for (const p of ['/terms.html', '/privacy.html', '/academy.html']) assert.ok((await open(p + '?from=home')).endsWith(p), p + ' 대신 다른 화면이 열림');
  assert.ok((await open('/none.html')).endsWith('/index.html'), '저장하지 않은 주소는 앱 화면');
  assert.ok([...stored.keys()].some(k => k.endsWith('/css/legal.css')), '약관 화면의 모양 파일도 저장');
}
// 사진으로 읽은 결과를 확인하는 동안에는 새 버전이 화면을 다시 열어 결과를 지우면 안 됩니다.
{
  const src = f => readFileSync(new URL('../public/js/' + f, import.meta.url), 'utf8'), main = src('main.js');
  const read = main.match(/const READ = '([^']+)'/)?.[1].split(', ') || [];
  assert.deepEqual(read, ['.scanrev', '.acscan[data-k]', '#acscanl .acload']);
  assert.match(main, /const inProgress = [^;]*querySelector\([^;]*\+ READ\)/, '업데이트 전 확인에 READ가 들어가야 합니다.');
  assert.match(src('exam/scan.js'), /class="card form scanrev"/);
  for (const re of [/id="acscanl"/, /class="acscan\$\{[^}]*\}" data-k=/, /out\.innerHTML = `<div class="card acload">/]) assert.match(src('views/academy-sheet.js'), re);
}
console.log('SW INSTALL OK · 오류 HTML 거부, 파일 모두 준비 후 활성화');
