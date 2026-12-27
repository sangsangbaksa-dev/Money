// node suneung-siljeon/scripts/test-lane-8.mjs
// 방송 녹음·시험지 저장소(IndexedDB) 연결이 끊긴 뒤에도 다시 열어 읽고 저장하는지 메모리에서 확인합니다.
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
const channels = new Map();
globalThis.BroadcastChannel = class { constructor(name) { channels.set(name, this); } postMessage() {} };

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
const first = channels.get('suneung-siljeon-exam-audio').onmessage({data:'changed'});
const second = channels.get('markingday-exam-audio').onmessage({data:'changed'});
assert.equal(first, second, '동시에 받은 두 이름의 알림은 한 번만 읽어야 함');
await first;
off();
assert.deepEqual(seen.filter(kind => kind === 'recordings'), []);
assert.deepEqual(seen.filter(kind => kind === 'rechecked'), ['rechecked'], '중복 알림은 한 번만 재확인');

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
  assert.equal(await pick({}, by), OLD, databases + ": 새 기기에서 이전 탭과 같은 DB 사용");
  assert.equal(await pick({ [OLD]: [5] }, by), OLD, databases);
  assert.equal(await pick({ [NEW]: [5] }, by), NEW, databases + ': 새 저장소의 녹음이 빈 옛 저장소에 가려짐');
  assert.equal(await pick({ [OLD]: [5], [NEW]: [5, 7] }, by), OLD, databases);
  assert.equal(await pick({ [OLD]: ['volume'], [NEW]: [5] }, by), NEW, databases);
  assert.equal(await pick({ [OLD]: [], [NEW]: [] }, by), OLD, databases);
}
// ── 시험지 저장소(paper.js): 끊긴 연결 다시 열기, 저장 공간 부족 ──
{
  const papers = new Map(), links = [];
  let mode = 'ok', tries = 0, full = false;
  globalThis.indexedDB = {
    databases: async () => [],
    open() {
      tries++;
      const req = {};
      if (mode === 'silent') return req;
      if (mode === 'fail') { later(() => { req.error = Error('open failed'); req.onerror(); }); return req; }
      const link = { closed: false, close() { this.closed = true; }, transaction() {
        if (this.closed) throw Object.assign(Error('connection lost'), { name: 'InvalidStateError' });
        const tx = { abort() { this.stopped = true; later(() => tx.onabort()); } }, draft = new Map(papers);
        const run = (work, writes) => {
          const r = {};
          later(() => {
            if (writes && full) { tx.stopped = true; tx.error = Object.assign(Error('quota'), { name: 'QuotaExceededError' }); return tx.onabort(); }
            r.result = work(); r.onsuccess?.();
            later(() => { if (tx.stopped) return; papers.clear(); for (const e of draft) papers.set(...e); tx.oncomplete(); });
          });
          return r;
        };
        tx.objectStore = () => ({ get: k => run(() => draft.get(k)), getAllKeys: () => run(() => [...draft.keys()]), put: (v, k) => run(() => { draft.set(k, v); }, true), delete: k => run(() => { draft.delete(k); }), clear: () => run(() => draft.clear()) });
        return tx;
      } };
      links.push(link); req.result = link;
      later(() => req.onsuccess());
      return req;
    },
  };
  const P = await import('../public/js/lib/paper.js');
  const pdf = name => ({ kind: 'pdf', name, pages: 1 });
  const link = (id, rec, commit = () => true, rollback = () => true) => P.saveLinkedPaper(id, rec, () => true, commit, rollback);

  // 처음 열기에 실패하면 이번 저장은 메모리에 두고, 다음 요청에서 다시 열어 기기에 저장합니다.
  mode = 'fail';
  assert.equal(await P.savePaper('a', pdf('a1')), false);
  assert.equal((await P.loadPaper('a')).name, 'a1');
  assert.equal(papers.size, 0);
  mode = 'ok';
  assert.equal(await P.savePaper('a', pdf('a2')), true, '처음 열기에 실패한 뒤 시험지를 계속 저장하지 못함');
  assert.equal(papers.get('a').name, 'a2');

  // 여러 곳에서 함께 써도 연결은 하나입니다.
  await Promise.all([P.loadPaper('a'), P.paperCount(), P.savePaper('b', pdf('b1'))]);
  assert.equal(links.length, 1);

  // 백그라운드에서 연결이 끊겨도 불러오기·저장·연결·삭제가 첫 요청에서 다시 됩니다.
  links.at(-1).closed = true;
  assert.equal((await P.loadPaper('a'))?.name, 'a2', '연결이 끊긴 뒤 시험지를 불러오지 못함');
  links.at(-1).closed = true;
  assert.equal(await P.savePaper('b', pdf('b2')), true);
  links.at(-1).closed = true;
  let commits = 0;
  assert.deepEqual(await link('c', pdf('c1'), () => { commits++; return true; }), { ok: true, kept: true });
  assert.equal(commits, 1);
  links.at(-1).onclose();
  await P.delPaper('b');
  assert.deepEqual([...papers.keys()].sort(), ['a', 'c']);
  assert.equal(links.length, 5);
  assert.ok(links.slice(0, -1).every(x => x.closed));

  // 다른 탭이 저장소를 바꾸려고 하면 연결을 놓아주고, 다음 요청에서 다시 엽니다.
  links.at(-1).onversionchange();
  assert.ok(links.at(-1).closed);
  assert.equal(await P.paperCount(), 2);
  assert.equal(links.length, 6);

  // 저장 공간이 부족하면 기존 파일은 그대로 두고, 새 시험지는 이 탭에서 계속 볼 수 있습니다.
  full = true;
  assert.deepEqual(await link('a', pdf('a3')), { ok: true, kept: false });
  assert.equal(await P.savePaper('d', pdf('d1')), false);
  assert.equal(papers.get('a').name, 'a2');
  assert.equal((await P.loadPaper('a')).name, 'a3');
  assert.equal((await P.loadPaper('d')).name, 'd1');
  full = false;
  assert.deepEqual(await link('a', pdf('a4')), { ok: true, kept: true });
  assert.equal(papers.get('a').name, 'a4');
  // 시험지 설명을 저장하지 못하면 파일 변경도 취소합니다.
  assert.deepEqual(await link('a', pdf('a5'), () => false), { ok: false });
  assert.equal((await P.loadPaper('a')).name, 'a4');

  // 열기에 답이 없으면 8초 뒤 끝내고, 다음 요청에서 새로 엽니다.
  links.at(-1).onversionchange(); mode = 'silent';
  globalThis.setTimeout = (fn, ms) => realTimeout(fn, ms === 8000 ? 20 : ms);
  assert.equal(await P.loadPaper('a'), undefined);
  globalThis.setTimeout = realTimeout; mode = 'ok';
  assert.equal((await P.loadPaper('a')).name, 'a4');

  // 로그아웃할 때 연결이 끊겨 있어도 기기의 시험지 파일을 지웁니다.
  links.at(-1).closed = true;
  await P.wipePapers();
  assert.equal(papers.size, 0);
}
console.log('LANE 8 OK');
