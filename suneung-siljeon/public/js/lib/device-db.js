// 기존 기기는 대용량 파일을 복제하지 않고 원래 DB를 계속 사용합니다. 두 이름 모두 지우거나 옮기지 않습니다.
// 옛 DB에 녹음·시험지가 있으면 항상 옛것을, 옛것이 비어 있고 새 DB에만 자료가 있으면 새것을 고릅니다.
// 둘 다 없는 기기에서는 예전 탭이 나중에 열어도 같은 저장소를 쓰도록 기존 이름을 사용합니다.
const chosen = new Map();
const SETTINGS = new Set(['volume', 'practice']); // 방송 저장소의 설정값. 사용자 자료로 세지 않습니다.

function within(promise, ms, message = 'timeout') {
  let timer;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(Error(message)), ms); })]).finally(() => clearTimeout(timer));
}
// DB를 새로 만들지 않고 살펴봅니다. 0 없음, 1 비어 있음, 2 사용자 자료 있음. 읽지 못하면 실패합니다.
function look(name) {
  return within(new Promise((ok, no) => {
    const req = indexedDB.open(name);
    let missing = false;
    // 버전 없이 열었는데 만들기가 시작되면 없던 DB입니다. 취소하면 빈 DB도 남지 않습니다.
    req.onupgradeneeded = () => { missing = true; req.transaction.abort(); };
    req.onerror = () => missing ? ok(0) : no(req.error);
    req.onsuccess = () => {
      const db = req.result, store = db.objectStoreNames[0];
      if (!store) { db.close(); return ok(0); }
      try {
        const tx = db.transaction(store), keys = tx.objectStore(store).getAllKeys();
        tx.oncomplete = () => { db.close(); ok(keys.result.some(k => !SETTINGS.has(k)) ? 2 : 1); };
        tx.onabort = () => { db.close(); no(tx.error); };
      } catch (e) { db.close(); no(e); }
    };
  }), 2000);
}

export async function deviceDatabase(suffix = '') {
  if (chosen.has(suffix)) return chosen.get(suffix);
  const legacy = 'markingday' + suffix, name = 'suneung-siljeon' + suffix;
  const use = db => { chosen.set(suffix, db); return db; };
  let names;
  // 목록을 지원하지 않거나 답하지 않는 브라우저에서는 두 DB를 직접 열어 봅니다.
  try { names = (await within(indexedDB.databases(), 1500)).map(db => db.name); } catch {}
  if (names && !names.includes(legacy)) return use(names.includes(name) ? name : legacy);
  if (names && !names.includes(name)) return use(legacy);
  try {
    const [old, now] = await Promise.all([look(legacy), look(name)]);
    return use((!old && now > 0) || (old === 1 && now === 2) ? name : legacy);
  } catch { return legacy; } // 확인하지 못했을 때는 기존 자료 접근을 우선하고, 다음에 다시 확인합니다.
}

// 파일 종류마다 연결 하나만 유지합니다. 백그라운드에서 연결이 끊기면 다음 요청에서 다시 엽니다.
export function deviceStore({ suffix = '', store, timeout, blocked, onOpen, onClose, onVersion }) {
  let db, opening;
  function forget(conn) {
    if (db !== conn) return;
    db = null;
    onClose?.();
    try { conn.close(); } catch {}
  }
  async function connect() {
    const name = await deviceDatabase(suffix);
    return new Promise((ok, fail) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(store);
      req.onsuccess = () => {
        const conn = req.result;
        // 시간 초과 뒤 늦게 열린 연결이 이미 다시 연 연결을 대체하지 않게 합니다.
        if (db && db !== conn) { try { conn.close(); } catch {} return ok(db); }
        conn.onversionchange = () => { forget(conn); onVersion?.(); };
        conn.onclose = () => forget(conn);
        db = conn;
        onOpen?.();
        ok(conn);
      };
      req.onerror = () => fail(req.error);
      req.onblocked = () => fail(new Error(blocked));
    });
  }
  function open() {
    if (db) return Promise.resolve(db);
    return opening ||= within(connect(), 8000, timeout).finally(() => { opening = null; });
  }
  return { open, forget };
}
