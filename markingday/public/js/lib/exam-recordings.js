// 경남교육청 2021학년도 방송 시나리오. 원본은 사용자가 선택한 기기의 IndexedDB에만 보관합니다.
// https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1
export const ARCHIVES = [
  { label: '1~4교시', id: 36921, size: 20707007, hash: '482e6eeb4e94d6e1aac5de23a29c707eb256e50e697bb5cb8554b79bfa47c939' },
  { label: '5교시', id: 36922, size: 3248894, hash: 'b01087944feecd65a7092f272a791635281fa691edebde72a08bd5efb3aa287f' },
];

// 파일의 옛 시각은 사용하지 않습니다. 첫 문장이 끝나는 무음에서 잘라 당시 선택과목·방역·회수 지침이 섞이지 않게 합니다.
// 시간은 압축을 풀고 MP3를 디코딩한 뒤의 초 단위. 3교시 본령은 듣기 음원이므로 이 자료에 없습니다.
const TRACKS = {
  kor:   { pre: 3, ready: 4, start: 5, w10: 6, end: 7 },
  math:  { pre: 9, ready: 10, start: 11, w10: 12, end: 13 },
  eng:   { pre: 15, ready: 16, w10: 17, end: 18 },
  hist:  { pre: 20, ready: 21, start: 22, w5: 23, end: 24 },
  tam1:  { ready: 25, start: 26, w5: 27, end: 28 },
  tam2:  { ready: 25, start: 29, w5: 30, end: 31 },
  lang2: { pre: 33, ready: 34, start: 35, w10: 36, end: 37 },
};
const used = new Set(Object.values(TRACKS).flatMap(x => Object.values(x)));
const stopAt = { pre: 14.45, ready: 11.3, start: 8.9, end: 9.2 };
const exceptions = { 24: 10.3, 25: 12, 28: 10.9, 31: 10.8 };
const hornEnd = { pre: 11.3, ready: 8.6, start: 4.65, end: 6.05 };
export function recordingFor(key, id) {
  const n = TRACKS[key]?.[id];
  return n && { n, until: exceptions[n] || stopAt[id], bellEnd: hornEnd[id] };
}

let db, initializing;
const available = new Set();
async function open() {
  if (!db) db = await new Promise((ok, fail) => {
    const req = indexedDB.open('markingday-exam-audio', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('clips');
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); db = null; initializing = null; available.clear(); };
      ok(req.result);
    };
    req.onerror = () => fail(req.error);
  });
  return db;
}
export function prepareRecordings() {
  return initializing ||= open().then(conn => new Promise((ok, fail) => {
    const req = conn.transaction('clips').objectStore('clips').getAllKeys();
    req.onsuccess = () => { for (const n of req.result) available.add(n); ok(); };
    req.onerror = () => fail(req.error);
  })).catch(() => { initializing = null; });
}
export const installed = id => available.has(id === 36921 ? 5 : 35);
export const hasRecording = track => !!track && available.has(track.n);
export async function recordingBytes(track) {
  await prepareRecordings();
  if (!hasRecording(track)) return null;
  return new Promise((ok, fail) => {
    const req = db.transaction('clips').objectStore('clips').get(track.n);
    req.onsuccess = () => ok(req.result);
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
      const raw = new Blob([data.slice(start, end)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const mp3 = await new Response(raw).arrayBuffer();
      if (mp3.byteLength !== u32(i + 22)) throw Error('녹음을 읽을 수 없습니다.');
      clips.set(n, mp3);
    }
    i = end;
  }
  if (!clips.has(pack.id === 36921 ? 5 : 35)) throw Error('본령 녹음을 찾을 수 없습니다.');
  return clips;
}

export async function importRecordings(files) {
  const clips = new Map();
  for (const f of files) for (const [n, data] of await unpack(f)) clips.set(n, data);
  const conn = await open();
  await new Promise((ok, fail) => {
    const tx = conn.transaction('clips', 'readwrite');
    tx.oncomplete = ok;
    tx.onabort = () => fail(tx.error);
    for (const [n, data] of clips) tx.objectStore('clips').put(data, n);
  });
  for (const n of clips.keys()) available.add(n);
  return clips.size;
}
