import { deviceDatabase } from './device-db.js';
import { RECORDING_FINGERPRINTS } from './recording-fingerprints.js';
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
const levelKey = 'suneung-siljeon-exam-volume', legacyLevelKey = 'markingday-exam-volume';
const validLevel = value => value != null && /^\d{1,3}$/.test(value) && +value <= 100;
function readLevel() {
  try {
    const value = window.localStorage.getItem(levelKey) ?? window.localStorage.getItem(legacyLevelKey);
    if (validLevel(value)) return +value;
  } catch {}
  return null;
}
function writeLevel(value) {
  try { window.localStorage.setItem(levelKey, String(value)); } catch { return false; }
  // 이전 버전의 탭도 음소거/음량을 같은 값으로 읽도록 유지합니다.
  try { window.localStorage.setItem(legacyLevelKey, String(value)); } catch {}
  return true;
}

let db, opening, opened = false, initializing, queuedRefresh, recordingRevision = 0, recordingReadState = 'idle';
// 이미 읽힌 예전 저장소 응답이 최근 삭제/설정 변경을 덮어쓰지 않게 합니다.
function invalidateRecordingRead() { recordingRevision++; initializing = null; recordingReadState = 'idle'; }
// 같은 번호로 다시 가져온 파일도 이전에 디코딩한 음원과 다른 세대입니다.
export const recordingDecodeRevision = () => recordingRevision;
const observers = new Set();
export function onRecordingsChange(fn) { observers.add(fn); return () => observers.delete(fn); }
function notify(kind) { for (const fn of observers) { try { fn(kind); } catch {} } }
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
async function refresh(fromChangeMessage = false) {
  restoreLevel();
  const before = snapshot();
  if (!fromChangeMessage) invalidateRecordingRead();
  await prepareRecordings();
  // 다른 탭에서 같은 파일 번호를 다시 저장해도 이전 미리듣기 오류는 더 이상 유효하지 않습니다.
  // 단순 화면 복귀나 읽기 실패는 실제 교체를 확인했다는 뜻이 아닙니다.
  if (recordingReadState !== 'ready') return;
  if (before !== snapshot()) notify('recordings');
  else if (fromChangeMessage) notify('rechecked'); // 목록은 같아도 같은 번호의 파일이 교체되었을 수 있습니다.
}
// 이름 변경 전 열린 탭과 직전 새 이름의 탭 모두 같은 DB를 사용할 수 있습니다.
// 두 알림을 받아도 한 번만 확인하고, 수신한 알림을 다시 발송하지 않습니다.
const channels = [];
function queueRefresh() {
  // 디바운스 중에도 다른 탭에서 교체한 이전 음원은 재사용하지 않습니다.
  invalidateRecordingRead();
  if (queuedRefresh) return queuedRefresh;
  queuedRefresh = new Promise(ok => setTimeout(ok, 16)).then(() => {
    queuedRefresh = null; // a later real change may arrive during the read
    return refresh(true);
  });
  return queuedRefresh;
}
function storageLevel(e) {
  if (edited || ![levelKey, legacyLevelKey].includes(e.key)) return;
  if (!validLevel(e.newValue)) { restoreLevel(); return; }
  try {
    // 오래된 storage 이벤트는 최신 저장값을 되돌리지 않습니다.
    if (window.localStorage.getItem(e.key) !== e.newValue) return;
    const other = e.key === levelKey ? legacyLevelKey : levelKey;
    if (window.localStorage.getItem(other) !== e.newValue) window.localStorage.setItem(other, e.newValue);
  } catch {}
  const value = +e.newValue;
  if (value !== volume) { volume = value; notify('volume'); }
}
if (typeof window !== 'undefined') {
  for (const name of ['suneung-siljeon-exam-audio', 'markingday-exam-audio']) {
    try {
      const channel = new BroadcastChannel(name);
      channel.onmessage = e => e?.data === 'changed' ? queueRefresh() : undefined;
      channels.push(channel);
    } catch {}
  }
  window.addEventListener?.('storage', storageLevel);
  document.addEventListener('visibilitychange', () => {
    // 숨어 있는 동안 연결이 끊겼어도 다음 타종 전에 미리 다시 엽니다.
    if (document.visibilityState === 'visible') opened ? refresh() : restoreLevel();
  });
}
const available = new Set();
let originals = true, volume = readLevel() ?? 85, edited = false;
const limit = v => Math.max(0, Math.min(100, Math.round(v)));
export const broadcastLevel = () => volume;
export const preferOriginals = () => originals;
const archiveTracks = id => [...used].filter(n => id === 36921 ? n < 32 : id === 36922 && n >= 32);
// 대표 본령 파일이 손상되어 빠져도 정상적으로 남은 나머지 교시 녹음을 사용할 수 있습니다.
export const installed = id => archiveTracks(id).some(n => available.has(n));
export const archiveComplete = id => { const tracks = archiveTracks(id); return !!tracks.length && tracks.every(n => available.has(n)); };
export const hasRecording = track => !!track && available.has(track.n);
// 원본 일부를 가져와도 다른 과목에서 연습 방송이 사라지지 않도록 교시별로 판단합니다.
const subjectInstalled = key => Object.values(TRACKS[key] || {}).some(n => available.has(n));

// 사파리는 백그라운드에서 저장소 연결을 끊기도 합니다. 끊긴 연결은 버리고 다음 요청에서 다시 엽니다.
function forget(conn) {
  if (db !== conn) return;
  db = null;
  // 읽는 중이면 그 읽기가 스스로 실패를 알립니다. 이미 읽은 목록만 다시 확인하게 합니다.
  if (recordingReadState === 'ready') invalidateRecordingRead();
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
    deviceDatabase('-exam-audio').then(name => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips');
      req.onsuccess = () => {
        const conn = req.result;
        // 늦게 열린 연결은 그사이 다시 연 연결이 있으면 닫아 하나만 남깁니다.
        if (db && db !== conn) { try { conn.close(); } catch {} return end(ok, db); }
        conn.onversionchange = () => {
          const had = available.size;
          forget(conn); invalidateRecordingRead(); available.clear();
          if (had) notify('recordings');
        };
        conn.onclose = () => forget(conn);
        opened = true;
        end(ok, db = conn);
      };
      req.onerror = () => end(fail, req.error);
      req.onblocked = () => end(fail, new Error('다른 탭에서 방송 저장소를 사용 중입니다.'));
    }).catch(e => end(fail, e));
  }).finally(() => { opening = null; });
}
// 끊긴 연결로 요청이 실패하면 새 연결로 한 번만 다시 합니다. 화면 복귀 직후의 타종도 녹음으로 울립니다.
// 저장은 시작하지 못한 경우에만 다시 합니다.
async function withStore(mode, work) {
  for (let again = true; ; again = false) {
    const conn = await open();
    let begun = false;
    try {
      return await new Promise((ok, fail) => { const tx = conn.transaction('clips', mode); begun = true; work(tx, ok, fail); });
    } catch (e) {
      forget(conn);
      if (!again || (begun && mode === 'readwrite')) throw e;
    }
  }
}
export function prepareRecordings() {
  if (initializing) return initializing;
  const revision = recordingRevision; recordingReadState = 'checking';
  const read = withStore('readonly', (tx, ok, fail) => {
    const clips = tx.objectStore('clips');
    const keys = clips.getAllKeys(), level = clips.get('volume');
    tx.oncomplete = () => {
      if (revision !== recordingRevision) { ok(prepareRecordings()); return; }
      available.clear();
      for (const n of keys.result) if (used.has(n)) available.add(n);
      originals = !keys.result.includes('practice');
      restoreLevel(level.result); recordingReadState = 'ready';
      ok(); notify('status');
    };
    tx.onabort = () => fail(tx.error);
  }).catch(() => { if (initializing === read) { initializing = null; recordingReadState = 'unavailable'; notify('status'); } });
  initializing = read;
  return read;
}

// 녹음 전체를 다시 저장하지 않고 설정한 항목만 한 트랜잭션으로 갱신합니다.
async function update(change) {
  await withStore('readwrite', (tx, ok, fail) => {
    tx.oncomplete = ok;
    tx.onabort = () => fail(tx.error);
    change(tx.objectStore('clips'));
  });
  invalidateRecordingRead();
  for (const channel of channels) { try { channel.postMessage('changed'); } catch {} }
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
  notify('recordings');
}
export async function forgetRecordings() {
  await update(clips => {
    for (const n of used) clips.delete(n);
    clips.delete('practice');
  });
  available.clear(); originals = true;
  notify('recordings');
}

// 선택한 교시의 녹음이 있을 때는 그 자료에 없는 보조 안내를 다른 목소리로 읽지 않습니다.
// 미리듣기 안내는 원본 미설치, 기기에 보관만 함, 해당 안내 부재를 구분합니다.
export function originalAvailability(key, entry, { storedOnly = false } = {}) {
  const track = recordingFor(key, entry?.id);
  if (!entry || !track || key === 'naesin' || (key === 'eng' && entry.id === 'start')) return 'cue';
  if (!subjectInstalled(key)) return recordingReadState === 'ready' ? 'archive' : recordingReadState === 'unavailable' ? 'storage' : 'checking';
  if (!originals && !storedOnly) return 'disabled';
  return hasRecording(track) ? 'ready' : 'incomplete';
}
export function broadcastSource(key, entry, voice = 'on') {
  if (voice === 'off' || !entry || (key === 'eng' && entry.id === 'start')) return 'none';
  if (voice === 'bell' && !entry.bell) return 'none';
  if (key !== 'naesin' && originals && subjectInstalled(key)) {
    const track = recordingFor(key, entry.id);
    if (!track) return 'none';
    if (!hasRecording(track)) return voice !== 'original' && entry.bell ? 'bell' : 'none';
    if (voice === 'bell' && !track.bellEnd) return 'bell';
    return 'recording';
  }
  // 원본만 선택하면 미설치 교시의 합성 방송·타종을 재생하지 않습니다.
  return voice === 'original' ? 'none' : voice === 'bell' ? 'bell' : 'practice';
}

export async function recordingBytes(track) {
  await prepareRecordings();
  if (!hasRecording(track)) return null;
  return withStore('readonly', (tx, ok, fail) => {
    const req = tx.objectStore('clips').get(track.n);
    // 검증한 원본은 128 kbps입니다. 뒤에 수 분간 이어지는 옛 안내는 디코딩하지 않습니다.
    req.onsuccess = () => ok(req.result?.slice(0, ((track.next?.[1] || track.until || 12) + 1) * 16000));
    req.onerror = () => fail(req.error);
    tx.onabort = () => fail(tx.error);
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

// 사용자가 직접 받은 MP3 폴더도 검증합니다. 파일명 대신 전체 원본의 크기와 SHA-256을 대조하므로
// 압축 해제 뒤 한글 파일명이 깨지거나 이름을 바꾸더라도 동일 원본만 저장합니다.
async function unpackDirectory(files, allowPartial = false) {
  const mp3 = [...files].filter(f => /\.mp3$/i.test(f.name));
  if (!mp3.length || mp3.length > 80) throw Error('교육청 원본 MP3를 1~80개 선택하거나 녹음 폴더를 선택해 주세요.');
  if (!globalThis.crypto?.subtle) throw Error('최신 브라우저에서 HTTPS로 접속해 주세요.');
  const clips = new Map();
  let unmatched = 0, unsupported = 0;
  const unverified = () => {
    if (!allowPartial) throw Error('교육청 원본과 다른 MP3가 포함되어 있습니다.');
    unmatched++;
  };
  for (const file of mp3) {
    const candidates = RECORDING_FINGERPRINTS.filter(row => row[2] === file.size);
    if (!candidates.length) { unverified(); continue; }
    let data, bytes;
    try { data = await file.arrayBuffer(); bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data)); }
    catch (e) { if (!allowPartial) throw e; unverified(); continue; }
    const hash = Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
    const row = candidates.find(r => r[3] === hash);
    if (!row) { unverified(); continue; }
    const [pack, n] = row;
    if (used.has(n) && !(pack === 36922 && n === 31)) clips.set(n, data.slice(0, 45 * 16000));
    else unsupported++;
  }
  // 원본의 일부 교시/안내만 있더라도 검증한 파일부터 보관합니다.
  // 추가 선택은 기존 원본을 지우지 않으며 미설치 안내는 원본 없음으로 표시합니다.
  if (!clips.size) throw Error('재생할 수 있는 원본 방송을 찾지 못했습니다.');
  return allowPartial ? { clips, unmatched, unsupported } : clips;
}
async function storeClips(clips) {
  await update(os => {
    for (const [n, data] of clips) os.put(data, n);
    os.delete('practice');
  });
  for (const n of clips.keys()) available.add(n);
  originals = true; notify('recordings');
  return clips.size;
}
export async function importRecordingFiles(files) {
  return storeClips(await unpackDirectory(files));
}
// 여러 폴더 파일 중 원본임을 확인할 수 없는 파일은 별도로 셉니다.
// 사용자가 검증한 파일만 저장한다고 명시적으로 선택하기 전에는 기존 원본도 수정하지 않습니다.
export async function importVerifiedRecordingFiles(files, confirmPartial) {
  const { clips, unmatched, unsupported } = await unpackDirectory(files, true);
  if (unmatched && (typeof confirmPartial !== 'function' || !await confirmPartial({ count: clips.size, unmatched, unsupported }))) {
    return { count: 0, unmatched, unsupported, cancelled: true };
  }
  return { count: await storeClips(clips), unmatched, unsupported, cancelled: false };
}
export async function importRecordings(files) {
  if (!files.length || files.length > ARCHIVES.length || new Set(files.map(f => f.size)).size !== files.length) {
    throw Error('방송 ZIP을 교시별로 하나씩 선택해 주세요.');
  }
  const clips = new Map();
  for (const f of files) for (const [n, data] of await unpack(f)) clips.set(n, data);
  return storeClips(clips);
}
