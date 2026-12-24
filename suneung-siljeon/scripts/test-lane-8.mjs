// node suneung-siljeon/scripts/test-lane-8.mjs
// 방송 녹음 저장소(IndexedDB) 연결이 끊긴 뒤에도 다시 열어 녹음을 읽는지 메모리에서 확인합니다.
import assert from 'node:assert/strict';

const stored = new Map([[5, new ArrayBuffer(40)], ['volume', 40]]);
const conns = [];
let opens = 0, lost = false, mute = false;
const later = fn => setTimeout(fn, 0);
globalThis.indexedDB = {
  databases: async () => [],
  open() {
    opens++;
    if (mute) return {};
    const conn = {
      closed: false,
      close() { this.closed = true; },
      transaction(name, mode) {
        // 사파리가 연결을 끊은 뒤처럼, 끊긴 연결로 만든 트랜잭션은 바로 실패합니다.
        if (lost || this.closed) throw Object.assign(Error('connection lost'), { name: 'InvalidStateError' });
        const tx = { objectStore: () => ({
          getAllKeys: () => ({ result: [...stored.keys()] }),
          get(k) { const req = { result: stored.get(k) }; later(() => req.onsuccess?.()); return req; },
          put: (v, k) => stored.set(k, v),
          delete: k => stored.delete(k),
        }) };
        later(() => later(() => tx.oncomplete?.()));
        return tx;
      },
    };
    conns.push(conn);
    const req = { result: conn };
    later(() => req.onsuccess());
    return req;
  },
};
const memory = new Map();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
globalThis.window = Object.assign(new EventTarget(), {
  localStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
});
let channel;
globalThis.BroadcastChannel = class { constructor() { channel = this; } postMessage() {} };

const rec = await import('../public/js/lib/exam-recordings.js');
const track = rec.recordingFor('kor', 'start');

// 화면이 열리며 동시에 여러 곳에서 저장소를 열어도 연결은 하나입니다.
await Promise.all([rec.prepareRecordings(), rec.selectOriginals(true), rec.recordingBytes(track)]);
assert.equal(opens, 1);
assert.ok(rec.hasRecording(track));
assert.equal(rec.broadcastLevel(), 40);

// 저장소가 계속 실패하면 새 연결로 한 번만 다시 해 보고 끝냅니다. 실패한 연결은 남기지 않습니다.
await rec.prepareRecordings();
lost = true;
assert.equal(await rec.recordingBytes(track).catch(() => null), null);
assert.equal(opens, 2);
assert.ok(conns.every(c => c.closed));
lost = false;
assert.equal((await rec.recordingBytes(track)).byteLength, 40);
assert.equal(opens, 3);

// 연결만 끊긴 경우에는 첫 요청에서 바로 새 연결로 녹음을 읽습니다. 화면 복귀 직후의 타종도 놓치지 않습니다.
conns.at(-1).closed = true;
assert.equal((await rec.recordingBytes(track)).byteLength, 40);
assert.equal(opens, 4);

// 화면 복귀 때 녹음 목록 확인이 실패해도 다음 확인은 새 연결로 다시 읽습니다.
lost = true;
document.dispatchEvent(new Event('visibilitychange'));
await new Promise(resolve => setTimeout(resolve, 30));
assert.equal(opens, 5);
lost = false;
stored.delete(5);
await rec.prepareRecordings();
assert.equal(opens, 6);
assert.equal(rec.hasRecording(track), false);

// 브라우저가 연결을 닫았다고 알리면(close 이벤트) 저장도 새 연결로 합니다.
conns.at(-1).onclose();
await rec.selectOriginals(false);
assert.equal(opens, 7);
assert.equal(stored.get('practice'), true);
assert.equal(rec.preferOriginals(), false);
// 다른 탭의 알림으로 다시 읽을 때 같은 녹음 목록이 다른 순서로 와도 변경으로 알리지 않습니다.
stored.set(5, new ArrayBuffer(40)); stored.set(2, new ArrayBuffer(40));
await rec.prepareRecordings();
const reordered = [...stored]; stored.clear();
for (const [k, v] of reordered.reverse()) stored.set(k, v);
const seen = [];
const off = rec.onRecordingsChange(kind => seen.push(kind));
await channel.onmessage();
off();
assert.deepEqual(seen.filter(kind => kind === 'recordings'), []);

// 열기 요청에 답이 없으면 8초 뒤 끝내고, 다음 요청에서 새로 엽니다.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms) => realTimeout(fn, ms === 8000 ? 20 : ms);
conns.at(-1).onclose(); mute = true;
await assert.rejects(rec.selectOriginals(true), /열지 못했습니다/);
mute = false;
await rec.selectOriginals(true);
assert.equal(stored.has('practice'), false);
globalThis.setTimeout = realTimeout;

// ── 옛 이름과 새 이름의 기기 저장소 고르기 ──
async function pick(contents, { databases = 'ok' } = {}) {
  const dbs = new Map(Object.entries(contents)), created = [];
  const listing = { ok: async () => [...dbs.keys()].map(name => ({ name })), fail: async () => { throw Error('unknown'); }, silent: () => new Promise(() => {}) }[databases];
  globalThis.indexedDB = {
    ...(listing && { databases: listing }),
    open(name) {
      const req = {};
      later(() => {
        if (!dbs.has(name)) {
          let aborted = false;
          req.transaction = { abort() { aborted = true; } };
          req.onupgradeneeded?.();
          if (aborted) return req.onerror?.();
          created.push(name); dbs.set(name, []);
        }
        req.result = { close() {}, objectStoreNames: ['s'], transaction() {
          const tx = { objectStore: () => ({ getAllKeys: () => ({ result: dbs.get(name) }) }) };
          later(() => tx.oncomplete()); return tx;
        } };
        req.onsuccess();
      });
      return req;
    },
  };
  const { deviceDatabase } = await import('../public/js/lib/device-db.js?' + Math.random());
  const name = await deviceDatabase('-exam-audio');
  assert.deepEqual(created, [], '확인하는 동안 빈 저장소를 만들지 않음');
  assert.equal(await deviceDatabase('-exam-audio'), name);
  return name;
}
const OLD = 'markingday-exam-audio', NEW = 'suneung-siljeon-exam-audio';
for (const databases of ['ok', 'missing', 'fail', 'silent']) {
  const by = { databases };
  assert.equal(await pick({}, by), NEW, databases);
  assert.equal(await pick({ [OLD]: [5] }, by), OLD, databases);
  assert.equal(await pick({ [NEW]: [5] }, by), NEW, databases + ': 새 저장소의 녹음이 빈 옛 저장소에 가려짐');
  assert.equal(await pick({ [OLD]: [5], [NEW]: [5, 7] }, by), OLD, databases);
  assert.equal(await pick({ [OLD]: ['volume'], [NEW]: [5] }, by), NEW, databases);
  assert.equal(await pick({ [OLD]: [], [NEW]: [] }, by), OLD, databases);
}
console.log('LANE 8 OK');
