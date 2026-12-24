// node suneung-siljeon/scripts/test-lane-8.mjs
// 방송 녹음 저장소(IndexedDB) 연결이 끊긴 뒤에도 다시 열어 녹음을 읽는지 메모리에서 확인합니다.
import assert from 'node:assert/strict';

const stored = new Map([[5, new ArrayBuffer(40)], ['volume', 40]]);
const conns = [];
let opens = 0, lost = false;
const later = fn => setTimeout(fn, 0);
globalThis.indexedDB = {
  open() {
    opens++;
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

// 연결이 끊겨 한 번 실패하면 그 연결을 버리고, 다음 요청에서 새로 엽니다.
lost = true;
assert.equal(await rec.recordingBytes(track).catch(() => null), null);
assert.ok(conns[0].closed);
lost = false;
const bytes = await rec.recordingBytes(track);
assert.equal(bytes.byteLength, 40);
assert.equal(opens, 2);

// 화면 복귀 때 녹음 목록 확인이 실패해도 다음 확인은 새 연결로 다시 읽습니다.
lost = true;
document.dispatchEvent(new Event('visibilitychange'));
await new Promise(resolve => setTimeout(resolve, 20));
lost = false;
stored.delete(5);
await rec.prepareRecordings();
assert.equal(opens, 3);
assert.equal(rec.hasRecording(track), false);

// 브라우저가 연결을 닫았다고 알리면(close 이벤트) 저장도 새 연결로 합니다.
conns.at(-1).onclose();
await rec.selectOriginals(false);
assert.equal(opens, 4);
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
console.log('LANE 8 OK');
