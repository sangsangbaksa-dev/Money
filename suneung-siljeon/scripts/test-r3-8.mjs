// node suneung-siljeon/scripts/test-r3-8.mjs
// 방송 저장소 열기가 응답하지 않을 때 기다림이 풀리는지, 다른 탭의 저장소 교체를 화면에 알리는지 메모리에서 확인합니다.
import assert from 'node:assert/strict';

const stored = new Map([[5, new ArrayBuffer(40)]]);
const reqs = [];
let hang = true;
const later = fn => setTimeout(fn, 0);
globalThis.indexedDB = {
  databases: async () => [], // 이름 고르기(device-db.js)는 test-lane-8이 봅니다
  open() {
    const conn = {
      closed: false,
      close() { this.closed = true; },
      transaction() {
        const tx = { objectStore: () => ({
          getAllKeys: () => ({ result: [...stored.keys()] }),
          get: k => ({ result: stored.get(k) }),
          put: (v, k) => stored.set(k, v),
          delete: k => stored.delete(k),
        }) };
        later(() => tx.oncomplete?.());
        return tx;
      },
    };
    const req = { result: conn };
    reqs.push(req);
    // 사파리처럼 첫 요청은 아무 답이 없습니다.
    if (!hang) later(() => req.onsuccess());
    return req;
  },
};
const memory = new Map();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
globalThis.window = Object.assign(new EventTarget(), {
  localStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) },
});
globalThis.BroadcastChannel = class { postMessage() {} };

// 시간 제한(8초)을 기다리지 않도록 이 테스트에서만 타이머를 바로 실행합니다.
const realTimeout = setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms > 1000 ? 5 : ms, ...a);

const rec = await import('../public/js/lib/exam-recordings.js');
const track = rec.recordingFor('kor', 'start');

// 열기 요청이 끝내 답하지 않아도 저장 작업은 실패로 끝나고 화면이 계속 기다리지 않습니다.
await assert.rejects(rec.selectOriginals(true), /방송 저장소를 열지 못했습니다/);
await rec.prepareRecordings();
assert.equal(rec.hasRecording(track), false);

// 다음 요청은 새로 열어 녹음을 읽습니다.
hang = false;
await rec.prepareRecordings();
assert.ok(rec.hasRecording(track));
assert.equal(reqs.length, 3);

// 늦게 도착한 첫 연결은 닫고 연결을 하나만 남깁니다.
reqs[0].onsuccess();
assert.ok(reqs[0].result.closed);
assert.equal(reqs[2].result.closed, false);

// 다른 탭이 저장소를 지우거나 바꾸면 녹음이 없어진 것을 화면에 알립니다.
const seen = [];
rec.onRecordingsChange(kind => seen.push(kind));
reqs[2].result.onversionchange();
assert.deepEqual(seen, ['recordings']);
assert.equal(rec.hasRecording(track), false);
assert.ok(reqs[2].result.closed);

globalThis.setTimeout = realTimeout;
console.log('test-r3-8 ok');
