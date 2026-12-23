// 경남교육청 2021학년도 방송 시나리오. 원본은 사용자가 선택한 기기의 IndexedDB에만 보관합니다.
// https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1
export const ARCHIVES = [
  { label: '1~4교시', id: 36921, size: 20707007, hash: '482e6eeb4e94d6e1aac5de23a29c707eb256e50e697bb5cb8554b79bfa47c939' },
  { label: '5교시', id: 36922, size: 3248894, hash: 'b01087944feecd65a7092f272a791635281fa691edebde72a08bd5efb3aa287f' },
];

// 옛 시간표와 선택과목 안내를 제외하고, 교시 안내와 현재에도 맞는 배부·필기 종료 문장이 끝나는 무음에서 끊습니다.
// 시간은 압축을 풀고 MP3를 디코딩한 뒤의 초 단위. 3교시 본령은 듣기 음원이므로 이 자료에 없습니다.
const TRACKS = {
  kor:   { in: 2, pre: 3, ready: 4, start: 5, w10: 6, end: 7 },
  math:  { in: 8, pre: 9, ready: 10, start: 11, w10: 12, end: 13 },
  eng:   { in: 14, pre: 15, ready: 16, w10: 17, end: 18 },
  hist:  { in: 19, pre: 20, ready: 21, start: 22, w5: 23, end: 24 },
  tam1:  { ready: 25, start: 26, w5: 27, end: 28 },
  tam2:  { ready: 25, start: 29, w5: 30, end: 31 },
  lang2: { in: 32, pre: 33, ready: 34, start: 35, w10: 36, end: 37 },
};
const used = new Set(Object.values(TRACKS).flatMap(x => Object.values(x)));
const stopAt = { pre: 14.45, ready: 11.3, start: 8.9, end: 9.2 };
// 2·3교시는 예비령 뒤의 구 응시 확인 문단을 건너뛰고 배부 안내부터 이어 듣습니다.
const parts = { 9: [23.65, 42.94], 15: [24.07, 43.08] };
const exceptions = {
  2: 12.65, 3: 33.45, 4: 24.55, 7: 20.1, 10: 24.95, 13: 20.18, 16: 24.54, 18: 20.38,
  20: 25.4, 21: 25.45, 24: 21.6, 25: 12, 28: 21.4, 31: 21.07, 33: 27.75, 34: 22.8, 37: 22.7,
};
const hornEnd = { pre: 11.3, ready: 8.6, start: 4.65, end: 6.05 };
export function recordingFor(key, id) {
  const n = TRACKS[key]?.[id];
  return n && { n, until: exceptions[n] || stopAt[id], bellEnd: hornEnd[id], next: parts[n] };
}

// 앱을 열자마자 본령이 울려도 음소거가 먼저 적용되도록 음량만 기기에서 바로 읽습니다.
const levelKey = 'markingday-exam-volume';
function readLevel() {
  try {
    const value = window.localStorage.getItem(levelKey);
    if (value != null && /^\d{1,3}$/.test(value) && +value <= 100) return +value;
  } catch {}
  return null;
}
function writeLevel(value) {
  try { window.localStorage.setItem(levelKey, String(value)); return true; } catch { return false; }
}

let db, opening, initializing, channel;
const observers = new Set();
export function onRecordingsChange(fn) { observers.add(fn); return () => observers.delete(fn); }
function notify(kind) { for (const fn of observers) fn(kind); }
function restoreLevel(legacy) {
  if (edited) return;
  let value = readLevel();
  if (value == null && Number.isFinite(legacy)) {
    value = limit(legacy);
    writeLevel(value);
  }
  if (value == null || value === volume) return;
  volume = value;
  notify('volume');
}
// 불러온 순서와 저장소에서 다시 읽은 순서가 달라도 같은 목록이면 변경으로 보지 않습니다.
const snapshot = () => [originals, ...[...available].sort((a, b) => a - b)].join();
async function refresh() {
  restoreLevel();
  const before = snapshot();
  initializing = null;
  await prepareRecordings();
  if (before !== snapshot()) notify('recordings');
}
// 같은 기기의 다른 탭에서 녹음을 지우거나 방송 설정을 바꾼 경우에도 적용합니다.
if (typeof window !== 'undefined') {
  try {
    channel = new BroadcastChannel('markingday-exam-audio');
    channel.onmessage = refresh;
  } catch {}
  window.addEventListener?.('storage', e => { if (e.key === levelKey) restoreLevel(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') db ? refresh() : restoreLevel();
  });
}
const available = new Set();
let originals = true, volume = readLevel() ?? 85, edited = false;
const limit = v => Math.max(0, Math.min(100, Math.round(v)));
export const broadcastLevel = () => volume;
export const preferOriginals = () => originals;
export const installed = id => available.has(id === 36921 ? 5 : 35);
export const hasRecording = track => !!track && available.has(track.n);

// 사파리는 백그라운드에서 저장소 연결을 끊기도 합니다. 끊긴 연결은 버리고 다음 요청에서 다시 엽니다.
function forget(conn) {
  if (db !== conn) return;
  db = null; initializing = null;
  try { conn.close(); } catch {}
}
// 동시에 여러 곳에서 열어도 연결은 하나만 만듭니다.
// 사파리는 열기 요청에 끝내 답하지 않기도 합니다. 기다림을 끝내고 다음 요청에서 새로 엽니다.
function open() {
  if (db) return Promise.resolve(db);
  return opening ||= new Promise((ok, fail) => {
    let settled = false;
    const end = (fn, value) => { if (!settled) { settled = true; clearTimeout(timer); fn(value); } };
    const timer = setTimeout(() => end(fail, new Error('방송 저장소를 열지 못했습니다. 잠시 후 다시 시도해 주세요.')), 8000);
    const req = indexedDB.open('markingday-exam-audio', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('clips');
    req.onsuccess = () => {
      const conn = req.result;
      // 늦게 열린 연결은 그사이 다시 연 연결이 있으면 닫아 하나만 남깁니다.
      if (db && db !== conn) { try { conn.close(); } catch {} return end(ok, db); }
      conn.onversionchange = () => {
        const had = available.size;
        forget(conn); available.clear();
        if (had) notify('recordings');
      };
      conn.onclose = () => forget(conn);
      end(ok, db = conn);
    };
    req.onerror = () => end(fail, req.error);
    req.onblocked = () => end(fail, new Error('다른 탭에서 방송 저장소를 사용 중입니다.'));
  }).finally(() => { opening = null; });
}
// 연결이 끊겨 요청이 실패하면 그 연결을 버립니다. 같은 실패가 새로고침 전까지 반복되지 않습니다.
async function withStore(mode, work) {
  const conn = await open();
  try {
    return await new Promise((ok, fail) => work(conn.transaction('clips', mode), ok, fail));
  } catch (e) { forget(conn); throw e; }
}
export function prepareRecordings() {
  return initializing ||= withStore('readonly', (tx, ok, fail) => {
    const clips = tx.objectStore('clips');
    const keys = clips.getAllKeys(), level = clips.get('volume');
    tx.oncomplete = () => {
      available.clear();
      for (const n of keys.result) if (used.has(n)) available.add(n);
      originals = !keys.result.includes('practice');
      restoreLevel(level.result);
      ok();
    };
    tx.onabort = () => fail(tx.error);
  }).catch(() => { initializing = null; });
}

// 녹음 전체를 다시 저장하지 않고 설정한 항목만 한 트랜잭션으로 갱신합니다.
async function update(change) {
  await withStore('readwrite', (tx, ok, fail) => {
    tx.oncomplete = ok;
    tx.onabort = () => fail(tx.error);
    change(tx.objectStore('clips'));
  });
  channel?.postMessage('changed');
}
export function adjustLevel(level) {
  if (Number.isFinite(level)) { volume = limit(level); edited = true; }
}
export async function saveLevel() {
  const changing = volume;
  // 기기 저장소가 차단된 브라우저는 기존 녹음 저장소를 사용합니다.
  if (!writeLevel(changing)) {
    const saved = readLevel();
    // 읽기만 가능한 이전 값이 다음 실행에서 다시 적용된다면 화면에 저장 실패를 알립니다.
    if (saved != null && saved !== changing) throw Error('방송 음량을 저장하지 못했습니다.');
    if (saved == null) await update(clips => clips.put(changing, 'volume'));
  }
  if (changing === volume) edited = false;
}
export async function selectOriginals(on) {
  await update(clips => on ? clips.delete('practice') : clips.put(true, 'practice'));
  originals = on;
}
export async function forgetRecordings() {
  await update(clips => {
    for (const n of used) clips.delete(n);
    clips.delete('practice');
  });
  available.clear(); originals = true;
}

// 선택한 교시의 녹음이 있을 때는 그 자료에 없는 보조 안내를 다른 목소리로 읽지 않습니다.
export function broadcastSource(key, entry, voice = 'on') {
  if (voice === 'off' || !entry || (key === 'eng' && entry.id === 'start')) return 'none';
  if (voice === 'bell' && !entry.bell) return 'none';
  if (key !== 'naesin' && originals && installed(key === 'lang2' ? 36922 : 36921)) {
    const track = recordingFor(key, entry.id);
    if (!hasRecording(track)) return 'none';
    if (voice === 'bell' && !track.bellEnd) return 'bell';
    return 'recording';
  }
  return voice === 'bell' ? 'bell' : 'practice';
}

export async function recordingBytes(track) {
  await prepareRecordings();
  if (!hasRecording(track)) return null;
  return withStore('readonly', (tx, ok, fail) => {
    const req = tx.objectStore('clips').get(track.n);
    // 검증한 원본은 128 kbps입니다. 뒤에 수 분간 이어지는 옛 안내는 디코딩하지 않습니다.
    req.onsuccess = () => ok(req.result?.slice(0, ((track.next?.[1] || track.until || 12) + 1) * 16000));
    req.onerror = () => fail(req.error);
  });
}

// 확인한 원본 ZIP만 허용합니다. 이름의 숫자 세 자리만 읽으므로 한글 파일명 인코딩과 관계없습니다.
async function unpack(file) {
  const pack = ARCHIVES.find(a => a.size === file.size);
  if (!pack) throw Error('경남교육청의 2021학년도 방송 ZIP 원본을 선택해 주세요.');
  if (!globalThis.crypto?.subtle || !globalThis.DecompressionStream) throw Error('최신 브라우저에서 HTTPS로 접속해 주세요.');
  const data = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  if (Array.from(digest, v => v.toString(16).padStart(2, '0')).join('') !== pack.hash) {
    throw Error('원본과 다른 파일입니다. 교육청에서 다시 받아 주세요.');
  }
  const view = new DataView(data), u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
  const clips = new Map();
  for (let i = 0; u32(i) === 0x04034b50;) {
    const n = +String.fromCharCode(...new Uint8Array(data, i + 30, 3));
    const start = i + 30 + u16(i + 26) + u16(i + 28), end = start + u32(i + 18);
    if (used.has(n) && !(pack.id === 36922 && n === 31)) {
      const raw = new Blob([new Uint8Array(data, start, end - start)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const mp3 = await new Response(raw).arrayBuffer();
      if (mp3.byteLength !== u32(i + 22)) throw Error('녹음을 읽을 수 없습니다.');
      clips.set(n, mp3.slice(0, 45 * 16000));
    }
    i = end;
  }
  if (!clips.has(pack.id === 36921 ? 5 : 35)) throw Error('본령 녹음을 찾을 수 없습니다.');
  return clips;
}

export async function importRecordings(files) {
  if (!files.length || files.length > ARCHIVES.length) throw Error('방송 ZIP을 교시별로 하나씩 선택해 주세요.');
  const clips = new Map();
  for (const f of files) for (const [n, data] of await unpack(f)) clips.set(n, data);
  await update(os => {
    for (const [n, data] of clips) os.put(data, n);
    os.delete('practice');
  });
  for (const n of clips.keys()) available.add(n);
  originals = true;
  return clips.size;
}
