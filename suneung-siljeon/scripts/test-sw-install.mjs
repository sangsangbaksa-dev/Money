// 실제 배포나 서버 캐시는 건드리지 않고 워커 설치의 MIME 검사와 버전별 캐시를 확인합니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function harness(bad, capacity = Infinity) {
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
    const type = p === bad ? 'text/html' : p.endsWith('.js') ? 'application/javascript' : p.endsWith('.css') ? 'text/css' : p.endsWith('.html') ? 'text/html' : p.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream';
    return new Response(p, { status: 200, headers: { 'Content-Type': type } });
  };
  runInNewContext(code, { self, location: new URL('https://example.test/sw.js'), URL, Request, Response, fetch: async url => response(url), caches: { open: async name => cache(name), delete: async name => buckets.delete(name) }, Promise, console });
  const install = () => { let p; handlers.install({ waitUntil(v) { p = v; } }); return p; };
  return { install, buckets, skipped: () => skipped };
}
const bad = harness('/js/main.js');
await assert.rejects(bad.install(), /incomplete core version.*js\/main.js/);
assert.equal(bad.skipped(), 0, 'JS 대신 200 HTML이 와도 새 워커를 활성화하면 안 됩니다.');
const normal = harness('');
await normal.install();
assert.equal(normal.skipped(), 1);
const core = [...normal.buckets.entries()].find(([n]) => n.endsWith('-core') && n !== 'suneung-siljeon-v-old-core')[1];
assert.equal(core.get('https://example.test/js/main.js'), '/js/main.js');
assert.ok(core.has('https://example.test/index.html'));
assert.ok(core.has('https://example.test/2028.html'));
const quota = harness('', 40);
await assert.rejects(quota.install(), /quota/);
assert.equal(quota.skipped(), 0);
assert.ok(![...quota.buckets.keys()].some(n => n.endsWith('-core') && n !== 'suneung-siljeon-v-old-core'));
assert.deepEqual([...quota.buckets.get('suneung-siljeon-v-old-core').values()], ['old HTML', 'old JS']);
console.log('SW INSTALL OK · 오류 HTML 거부, 파일 모두 준비 후 활성화');
