// 같은 기기에서 열리는 시험지와 녹음 저장소. 임시 연결만 사용합니다.
import assert from 'node:assert/strict';
import { deviceStore } from '../public/js/lib/device-db.js';

const requests = [], events = [];
globalThis.indexedDB = {
  databases: async () => [],
  open(name, version) {
    const result = { closed: false, close() { this.closed = true; }, createObjectStore(key) { this.key = key; } };
    const req = { result, name, version };
    requests.push(req);
    return req;
  },
};
const next = async () => {
  await new Promise(resolve => setImmediate(resolve));
  return requests.at(-1);
};
const db = deviceStore({
  store: 'pages', timeout: 'late', blocked: 'busy',
  onOpen: () => events.push('open'), onClose: () => events.push('close'), onVersion: () => events.push('version'),
});
const pending = db.open();
assert.equal(pending, db.open(), '동시에 연결할 때는 한 번만 엽니다');
const first = await next();
assert.equal(requests.length, 1);
first.onupgradeneeded();
first.onsuccess();
const existing = await pending;
assert.equal(existing.key, 'pages');
assert.equal(existing, await db.open());
existing.onclose();
assert.ok(existing.closed);

const busy = db.open(), old = await next();
old.onblocked();
await assert.rejects(busy, /busy/);
const retry = db.open(), newer = await next();
newer.onsuccess();
old.onsuccess();
assert.ok(old.result.closed, '다른 탭 때문에 늦게 열린 연결은 즉시 반납');
assert.equal(await retry, newer.result);
db.forget(existing);
assert.equal(await db.open(), newer.result);
newer.result.onversionchange();
assert.deepEqual(events, ['open', 'close', 'open', 'close', 'version']);

const original = globalThis.setTimeout;
let timeout;
try {
  globalThis.setTimeout = (fn, ms, ...args) => ms === 8000 ? (timeout = fn, undefined) : original(fn, ms, ...args);
  const slow = db.open(), delayed = await next();
  timeout();
  await assert.rejects(slow, /late/);
  const fresh = db.open(), current = await next();
  current.onsuccess();
  delayed.onsuccess();
  assert.ok(delayed.result.closed);
  assert.equal(await fresh, current.result);
} finally { globalThis.setTimeout = original; }
console.log('DEVICE STORE OK · 동시 연결, 닫힘, 차단, 지연 연결, 버전 변경');
