import { deviceStore } from './device-db.js';
import { accountGuard, accountOwnerTag } from './account-task.js';
// 시험지 파일(PDF·사진): 서버에 올리지 않고 이 기기 안에서만 보관(IndexedDB)하고, pdf.js로 그려서
// 화면에서 풀기(필기)와 인쇄에 써요. pdf.js는 vendor/pdfjs 에 함께 넣어 두어 오프라인에서도 돼요.
const BASE = new URL('../../vendor/pdfjs/', import.meta.url).href;
export const PAPER_MAX = 60 * 1024 * 1024; // 기기에 보관할 시험지 파일 크기 한도
let libP = null;
export function pdfLib() {
  if (globalThis.__pdfjs) return Promise.resolve(globalThis.__pdfjs); // 테스트용
  libP ||= import(BASE + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs'; return m; }).catch(e => { libP = null; throw e; });
  return libP;
}

// ───── 보관 (IndexedDB, 없으면 이번 방문 동안만 메모리에) ─────
const ST = 'papers', mem = new Map(), initialOwner = accountOwnerTag();
// 한 교시 화면 OMR용 원본 한 부. 내신 시험 목록과 별도로 교체하며 로그아웃 시 함께 지웁니다.
export const TIMED_PAPER_SLOT = 'timed-exam-pdf-v1';
let legacyAllowed = true;
globalThis.addEventListener?.('md-wipe', () => { legacyAllowed = false; mem.clear(); });
const { open, forget } = deviceStore({ store: ST, timeout: 'paper storage timeout', blocked: 'paper storage blocked' });
// 끊긴 연결로 요청이 실패하면 새 연결로 한 번만 다시 합니다. 저장은 시작하지 못한 경우에만 다시 합니다.
// 저장소를 열 수 없으면 none()으로 메모리를 씁니다. 다음 요청에서는 다시 열어 봅니다.
async function withStore(mode, current, work, none) {
  for (let again = true; ; again = false) {
    const d = globalThis.indexedDB ? await open().catch(() => null) : null;
    if (!current()) throw new Error('paper account changed');
    if (!d) return none();
    let begun = false;
    try {
      return await new Promise((ok, fail) => { const tx = d.transaction(ST, mode); begun = true; work(tx, ok, fail); });
    } catch (e) {
      forget(d);
      if (!again || (begun && mode === 'readwrite')) throw e;
    }
  }
}
const op = (mode, fn, current = () => true) => withStore(mode, current, (t, res, rej) => {
  const r = fn(t.objectStore(ST));
  t.oncomplete = () => res(r?.result); t.onerror = t.onabort = () => rej(t.error || new Error('저장 공간에 쓸 수 없습니다'));
}, () => fn(null)?.result);
// 저장 공간이 모자라거나(큰 PDF·시크릿 모드) 쓰기가 막히면 이번 방문 동안만 메모리에 둬요.
// 기기에 남았으면 true, 메모리에만 있으면 false를 돌려줘요. 메모리 사본이 있으면 그게 가장 새것이에요.
export async function savePaper(id, rec, current = accountGuard()) {
  if (!current()) return false;
  const tagged = { ...rec, _mdOwner: accountOwnerTag() };
  let kept = false;
  try {
    await op('readwrite', s => { kept = !!s; return s ? s.put(tagged, id) : void mem.set(id, tagged); }, current);
    if (!current() || !kept) return false;
    mem.delete(id); return true;
  } catch { if (current()) mem.set(id, tagged); return false; }
}
// 같은 기기에서 다른 탭이 다음 시험을 시작할 수 있어 최근 사본의 대조와 연결을 한 트랜잭션에서 처리합니다.
export const linkTimedPaperResult=(match,result,current)=>
  updateTimedReview(rec=>!rec.review&&match(rec)?result:null,current);

export const updateTimedReview=(change,current)=>updateTimedCopy(rec=>{
  const review=change(rec);
  return review && {...rec,review};
},current);

export async function updateTimedCopy(change, current) {
  const id=TIMED_PAPER_SLOT, owner=accountOwnerTag();
  if (!current()||mem.has(id)) return false;
  return withStore('readwrite',current,(tx,resolve,reject)=>{
    const files=tx.objectStore(ST), read=files.get(id);
    let linked=false;
    read.onsuccess=()=>{
      const rec=read.result;
      if (!current()||mem.has(id)||!rec||rec._mdOwner!==owner) return;
      const next=change(rec);
      if (!next) return;
      files.put({...next,_mdOwner:owner},id);
      linked=true;
    };
    tx.oncomplete=()=>resolve(linked&&current());
    tx.onerror=tx.onabort=()=>reject(tx.error||new Error('문제지 연결 실패'));
  },()=>false);
}
// The random link identity is not a file hash or content. It is the same
// in the local record and its synced description, and changes on re-link.
const paperRevision=()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
const validRevision=v=>typeof v==='string'&&/^[a-z0-9-]{16,64}$/i.test(v);
export const paperInfo = rec => ({ kind: rec.kind, pages: rec.pages, name: String(rec.name || '').slice(0, 60), ...(validRevision(rec.revision)?{revision:rec.revision}:{}) });
export function paperInfoState(expected, rec) {
  if(!expected||!rec)return 'unverified';
  const actual=paperInfo(rec);
  if(expected.kind && expected.kind !== actual.kind ||
    Number.isFinite(+expected.pages) && +expected.pages > 0 && Number.isFinite(+actual.pages) && +expected.pages !== +actual.pages ||
    expected.name && String(expected.name).slice(0, 60) !== actual.name)return 'different';
  if(!validRevision(expected.revision)||!actual.revision)return 'unverified';
  return expected.revision===actual.revision?'same':'different';
}
export const paperInfoMismatch=(expected,rec)=>paperInfoState(expected,rec)==='different';
// 탭 안에서만 임시 보관한 파일의 정보도 화면에서는 정확히 보여 줍니다.
export function temporaryPaperInfo(id) {
  const rec = mem.get(id);
  return rec && rec._mdOwner === accountOwnerTag() ? paperInfo(rec) : null;
}
// 시험지와 OMR 설명을 함께 연결합니다. 파일 쓰기 트랜잭션이 아직 열려 있을 때
// OMR 설명 저장을 확인하여 실패하면 파일 변경까지 취소합니다. 기기 용량 부족으로
// 파일이 메모리에만 남는 경우에는 이전 영속 파일/설명을 그대로 두어요.
export async function saveLinkedPaper(id, rec, current, commitMeta, rollbackMeta) {
  if (!current()) return { ok: false };
  const tagged = { ...rec, _mdOwner: accountOwnerTag() };
  let wrote = false, rejected = false;
  try {
    const kept = await withStore('readwrite', current, (tx, resolve, reject) => {
      const req = tx.objectStore(ST).put(tagged, id);
      tx.oncomplete = () => resolve(true); tx.onabort = tx.onerror = () => reject(tx.error || Error('paper storage'));
      req.onsuccess = () => {
        try {
          if (!current() || !commitMeta()) { rejected = true; tx.abort(); return; }
          wrote = true;
        } catch { rejected = true; try { tx.abort(); } catch {} }
      };
    }, () => { mem.set(id, tagged); return false; });
    if (!current()) return { ok: false };
    if (kept) mem.delete(id);
    return { ok: true, kept };
  } catch {
    if (rejected || !current()) return { ok: false };
    // 파일 트랜잭션이 마지막에 실패하면 먼저 저장한 설명도 이전 값으로 되돌립니다.
    if (wrote && !rollbackMeta()) return { ok: false, rollbackFailed: true };
    if (!current()) return { ok: false };
    mem.set(id, tagged); return { ok: true, kept: false };
  }
}
export async function loadPaper(id) {
  const current = accountGuard(), owner = accountOwnerTag();
  const rec = mem.has(id) ? mem.get(id) : await op('readonly', s => s ? s.get(id) : { result: undefined }, current).catch(() => undefined);
  if (!current() || !rec) return undefined;
  if (Object.hasOwn(rec, '_mdOwner') && rec._mdOwner === owner) return rec;
  // 실전용 사본은 소유자 표시를 도입한 뒤 추가됐으므로 옛 자료를 승계할 일이 없습니다.
  if (id === TIMED_PAPER_SLOT) return undefined;
  // 구버전의 파일은 로그인 계정을 바꾼 적이 없는 초기 사본만 이어서 채택합니다.
  if (legacyAllowed && (initialOwner === owner || initialOwner == null) && (!Object.hasOwn(rec, '_mdOwner') || rec._mdOwner == null && initialOwner == null)) {
    await savePaper(id, rec, current); return current() ? rec : undefined;
  }
  return undefined;
}
export const delPaper = (id, current = accountGuard()) => {
  if (!current()) return Promise.resolve();
  mem.delete(id); return op('readwrite', s => s?.delete(id), current);
};
const paperIds = async () => [...new Set([...(await op('readonly', s => s ? s.getAllKeys() : { result: [] }) || []), ...mem.keys()])];
export const paperCount = () => paperIds().then(l => l.length, () => 0);
export async function prunePapers(keep) {
  const current = accountGuard(), ids = await paperIds(), retained = typeof keep === 'function' ? keep : () => keep;
  for (const id of ids) {
    if (!current()) return;
    if (id === TIMED_PAPER_SLOT) continue;
    // 큰 시험지를 읽던 중 다른 OMR이 추가될 수 있어 삭제 직전에 현재 목록을 다시 확인합니다.
    const unused = () => current() && !retained().includes(id);
    if (unused()) await delPaper(id, unused).catch(() => {});
  }
}
// 계정 전환에서는 파일 목록을 읽고 하나씩 지우기보다 한 번의 clear 트랜잭션을 먼저 예약합니다.
export function wipePapers() { legacyAllowed = false; mem.clear(); return op('readwrite', s => s?.clear()); }

// 파일 → 보관용 기록. PDF 1개 또는 사진 여러 장(30장까지)
export async function readPaperFiles(files) {
  files = [...files];
  if (!files.length) throw new Error('시험지 파일을 선택해 주세요');
  const size = files.reduce((a, f) => a + f.size, 0);
  if (size > PAPER_MAX) throw new Error('시험지 파일이 너무 큽니다(60MB까지)');
  const pdf = files.find(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (pdf) {
    if (files.length > 1) throw new Error('PDF는 한 개만 올려 주세요');
    const buf = pdf.arrayBuffer ? await pdf.arrayBuffer() : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('시험지 파일을 읽을 수 없습니다')); r.readAsArrayBuffer(pdf); }), doc = await openPdf(buf), pages = doc.numPages;
    await releasePdf(doc);
    await keepDecoders();
    return { kind: 'pdf', name: pdf.name, buf, pages, at: Date.now(), revision:paperRevision() };
  }
  if (files.some(f => !/^image\//.test(f.type))) throw new Error('PDF 또는 사진만 올릴 수 있습니다');
  if (files.length > 30) throw new Error('사진은 30장까지 올릴 수 있습니다');
  await checkImages(files);
  return { kind: 'img', name: files[0].name, imgs: files.map(f => new Blob([f], { type: f.type })), pages: files.length, at: Date.now(), revision:paperRevision() };
}
// 스캔본(JPEG2000·JBIG2)을 그리는 도구는 그 쪽을 처음 그릴 때 받아요. 붙일 때 미리 받아 두면
// 서비스 워커가 저장해서 오프라인에서도 보여요. 못 받아도 붙이기는 계속해요.
const keepDecoders = () => Promise.all(['openjpeg.wasm', 'jbig2.wasm'].map(f => fetch(BASE + 'wasm/' + f, { signal: AbortSignal.timeout(8000) }).then(r => r.arrayBuffer()).catch(() => {})));
// 깨진 사진은 시험 화면이 아니라 붙일 때 알려요. 메모리를 아끼려고 한 장씩 열어 봐요
async function checkImages(files) {
  if (!globalThis.Image) return;
  const bad = [];
  for (const [i, f] of files.entries()) {
    const u = URL.createObjectURL(f), im = new Image();
    await new Promise(res => { im.onload = res; im.onerror = () => { bad.push(`${i + 1}번째(${f.name})`); res(); }; im.src = u; });
    URL.revokeObjectURL(u);
  }
  if (bad.length) throw new Error(`열 수 없는 사진이 있어 붙이지 않았습니다: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` 외 ${bad.length - 3}장` : ''}. 빼고 다시 올려 주세요`);
}
// 현재 PDF.js는 문서를 연 작업에 워커가 연결됩니다. 구버전은 문서에서 직접 닫습니다.
async function releasePdf(doc) {
  try { await (doc?.loadingTask ?? doc)?.destroy?.(); } catch {}
}

// 암호 걸린 PDF·깨진 파일은 pdf.js가 영어 오류("No password given" 등)를 내요. 쉬운 말로 바꾸고, 못 연 작업은 닫아 워커를 돌려줘요.
// (문구에 "PDF"를 넣지 않아요: 시험지 붙이기 화면이 그 글자를 보면 인터넷 연결 안내로 바꿔 버려요)
async function openPdf(buf) {
  const lib = await pdfLib();
  const task = lib.getDocument({ data: new Uint8Array(buf.slice(0)), cMapUrl: BASE + 'cmaps/', cMapPacked: true, standardFontDataUrl: BASE + 'standard_fonts/', wasmUrl: BASE + 'wasm/', iccUrl: BASE + 'iccs/', isEvalSupported: false, enableXfa: false });
  try { return await task.promise; } catch (e) {
    await releasePdf(task);
    if (e?.name === 'PasswordException') throw new Error('암호가 걸린 시험지 파일은 열 수 없습니다. 암호를 해제한 파일로 올려 주세요');
    if (e?.name === 'InvalidPDFException') throw new Error('시험지 파일이 손상되었거나 열 수 없습니다. 다른 파일로 올려 주세요');
    throw e;
  }
}
// 기록 → 페이지 그리기 도구 { n, size(i) → {w,h} 비율, draw(i, canvas, cssW, dpr) }
export async function pager(rec) {
  if (rec.kind === 'pdf') {
    const doc = await openPdf(rec.buf), cache = {};
    let releasing;
    const page = i => (cache[i] ||= doc.getPage(i + 1));
    return {
      n: doc.numPages,
      async textItems(i) {
        if (!Number.isInteger(i) || i < 0 || i >= doc.numPages) throw new Error('쪽 번호를 확인해 주세요.');
        const p = await page(i);
        const reader = p.streamTextContent().getReader();
        const items = [];
        let chars = 0;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) return items;
            for (const part of value.items) {
              chars += part.str?.length || 0;
              if (items.length >= 8000 || chars > 32000) {
                // PDF.js 워커에도 중단 사유를 알려 닫힌 스트림에 쓰지 않게 합니다.
                const limit = new Error('한 쪽의 글자가 너무 많습니다. 정답표 내용을 직접 입력해 주세요.');
                // 워커가 이미 완료한 경우 취소 응답을 기다리다 입력 화면이 멈추지 않게 합니다.
                try { void reader.cancel(limit).catch(() => {}); } catch {}
                throw limit;
              }
              items.push(part);
            }
          }
        } finally { reader.releaseLock(); }
      },
      async size(i) { const v = (await page(i)).getViewport({ scale: 1 }); return { w: v.width, h: v.height }; },
      async draw(i, cv, cssW, dpr = 1) {
        const p = await page(i), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: cssW * dpr / v1.width });
        cv._task?.cancel(); // 같은 캔버스에 겹쳐 그리면 pdf.js가 오류를 내요(확대를 빠르게 누를 때)
        cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
        const ctx = cv.getContext('2d'); if (!ctx) return;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        const t = cv._task = p.render({ canvas: cv, canvasContext: ctx, viewport: vp });
        try { await t.promise; } finally { if (cv._task === t) cv._task = null; }
      },
      destroy() { return releasing ||= releasePdf(doc); }
    };
  }
  const bmp = {};
  const img = i => (bmp[i] ||= new Promise((res, rej) => { const u = URL.createObjectURL(rec.imgs[i]), im = new Image(); im.onload = () => res(im); im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('사진을 읽을 수 없습니다')); }; im.src = u; }));
  return {
    n: rec.imgs.length,
    async size(i) { const im = await img(i); return { w: im.naturalWidth || 1, h: im.naturalHeight || 1 }; },
    async draw(i, cv, cssW, dpr = 1) {
      const im = await img(i), w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssW * dpr * (im.naturalHeight || 1) / (im.naturalWidth || 1)));
      cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); if (ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(im, 0, 0, w, h); }
    },
    destroy() { Object.values(bmp).forEach(p => p.then(im => URL.revokeObjectURL(im.src)).catch(() => {})); }
  };
}

// ───── 화면 시험지 + 필기 ─────
// ink = { [쪽]: [{ t:'pen'|'hl', c, w, p:[x,y,…] }] } 좌표는 쪽 너비 기준 0~1
const CANVAS_MAX_PIXELS = 8e6, CANVAS_MAX_SIDE = 8192;
const PENS = { pen: ['#1d2433', '#2457d6', '#d63b3b'], hl: ['rgba(255,214,10,.38)'] };
// 손상된 획은 다른 정상 획의 그리기·지우기까지 막지 않게 합니다.
export const validInkStroke = s => !!s && ['pen', 'hl'].includes(s.t) && typeof s.c === 'string' &&
  Number.isFinite(s.w) && s.w > 0 && s.w <= 1 && Array.isArray(s.p) && s.p.length >= 2 && s.p.length % 2 === 0 &&
  s.p.every(Number.isFinite);
// 화면과 인쇄에서 같은 필기 경로를 사용해 짧은 점도 출력합니다.
function stroke(ctx, s, w) {
  if (!validInkStroke(s)) return;
  ctx.strokeStyle = s.c; ctx.lineWidth = s.w * w; ctx.globalCompositeOperation = s.t === 'hl' ? 'multiply' : 'source-over';
  ctx.beginPath(); ctx.moveTo(s.p[0] * w, s.p[1] * w);
  for (let k = 2; k < s.p.length; k += 2) ctx.lineTo(s.p[k] * w, s.p[k + 1] * w);
  if (s.p.length === 2) ctx.lineTo(s.p[0] * w + .1, s.p[1] * w);
  ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
}
// 빠르게 그은 긴 선은 샘플 사이도 실제로 그려진 선입니다.
function nearStroke(s, x, y, radius) {
  if (!validInkStroke(s)) return false;
  for (let k = 0; k < s.p.length; k += 2) {
    const ax = s.p[k], ay = s.p[k + 1], bx = s.p[k + 2] ?? ax, by = s.p[k + 3] ?? ay;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < radius + s.w) return true;
  }
  return false;
}
export async function mountPaper(el, rec, ink, { onInk } = {}) {
  const pg = await pager(rec);
  let tool = globalThis.matchMedia?.('(pointer: coarse)')?.matches ? 'hand' : 'pen', color = PENS.pen[0], zoom = 1, penSeen = false, alive = true;
  const hist = [];
  el.innerHTML = `<div class="pvbar" role="toolbar" aria-label="필기 도구">
    <button type="button" data-t="pen" aria-pressed="false" title="펜">펜</button>
    ${PENS.pen.map((c, k) => `<button type="button" class="pvc${k ? '' : ' on'}" data-c="${c}" style="--c:${c}" aria-label="${['검정', '파랑', '빨강'][k]} 펜"></button>`).join('')}
    <button type="button" data-t="hl" aria-pressed="false" title="형광펜">형광펜</button>
    <button type="button" data-t="er" aria-pressed="false" title="지우개">지우개</button>
    <button type="button" data-t="hand" aria-pressed="false" title="손가락으로 넘기기">넘기기</button>
    <span class="pvsp"></span>
    <button type="button" data-a="undo" aria-label="되돌리기" title="되돌리기">↶</button>
    <button type="button" data-a="out" aria-label="작게">−</button><button type="button" data-a="in" aria-label="크게">+</button>
  </div><div class="pvpages">${[...Array(pg.n)].map((_, i) => `<div class="pp" data-p="${i}"><canvas class="pgc"></canvas><canvas class="ink"></canvas><span class="ppn">${i + 1}</span></div>`).join('')}</div>`;
  const box = el.querySelector('.pvpages'), pages = [...el.querySelectorAll('.pp')];
  const done = {}, painted=new Set();
  // 캔버스 한 장 픽셀 한도: iOS Safari는 한 장 약 1,670만 픽셀·전체 수백 MB를 넘으면 빈 화면이 돼요
  const dpr = (w = widthOf(), h = w * 1.414) => Math.min(2, globalThis.devicePixelRatio || 1, CANVAS_MAX_SIDE / w, CANVAS_MAX_SIDE / h, Math.sqrt(CANVAS_MAX_PIXELS / Math.max(1, w * h)));
  const widthOf = () => Math.max(240, (box.clientWidth || 700) - 16) * zoom;
  async function layout() {
    const w = widthOf();
    for (const [i, d] of pages.entries()) { const s = await pg.size(i).catch(() => ({ w: 1, h: 1.414 })); d.style.width = w + 'px'; d.style.height = Math.round(w * s.h / s.w) + 'px'; }
  }
  async function paint(i) {
    if (!alive) return;
    const d = pages[i], w = widthOf(), r = dpr(w, parseFloat(d.style.height)), key = `${w}|${r}`;
    if (done[i] === key) return;
    done[i] = key; painted.delete(i);
    try {
      await pg.draw(i, d.querySelector('.pgc'), w, r);
      if (done[i]===key) { painted.add(i); d.classList.remove('err'); }
    } catch { if (done[i] === key) d.classList.add('err'); }
    if (done[i] === key) redraw(i);
  }
  // 멀리 벗어난 쪽은 캔버스를 비워 메모리를 돌려줘요(30쪽 넘는 시험지). 다시 보이면 새로 그려요
  function drop(i) { if (done[i] == null) return; done[i] = null; for (const cv of pages[i].querySelectorAll('canvas')) { cv._task?.cancel(); cv.width = cv.height = 0; } }
  function redraw(i) {
    const d = pages[i], cv = d.querySelector('.ink'), w = parseFloat(d.style.width) || widthOf(), h = parseFloat(d.style.height) || w * 1.414, r = dpr(w, h);
    cv.width = Math.max(1, Math.round(w * r)); cv.height = Math.max(1, Math.round(h * r));
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h); ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of ink[i] || []) stroke(ctx, s, w);
  }

  // 넓은 화면에서는 시험지 칸(.paperv)이 스크롤되므로 그 칸을 기준으로 미리 그려요
  let io = null;
  const watch = () => {
    if (!globalThis.IntersectionObserver) return;
    io?.disconnect();
    const root = /auto|scroll/.test(globalThis.getComputedStyle?.(el)?.overflowY || '') ? el : null;
    io = new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? paint : drop)(+e.target.dataset.p)), { root, rootMargin: '1200px 0px' });
    pages.forEach(p => io.observe(p));
  };
  await layout();
  if (globalThis.IntersectionObserver) watch(); else for (let i = 0; i < pg.n; i++) await paint(i);
  // 필기: 펜(스타일러스)을 한 번이라도 쓰면 손가락은 넘기기로만 써요
  let cur = null;
  const pos = (e, d) => { const r = d.getBoundingClientRect(), w = r.width || 1; return [(e.clientX - r.left) / w, (e.clientY - r.top) / w]; };
  const drawing = e => tool !== 'hand' && !(penSeen && e.pointerType === 'touch');
  box.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen' && !penSeen) { penSeen = true; el.classList.add('penseen'); }
    const d = e.target.closest?.('.pp'); if (!d || !drawing(e)) return;
    // 마우스의 메뉴·가운데 버튼은 필기가 아니며, 펜/터치 입력은 그대로 허용합니다.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (cur) { e.preventDefault(); return; } // 펜으로 쓰는 중 손바닥·다른 손가락은 무시
    const i = +d.dataset.p, [x, y] = pos(e, d);
    e.preventDefault(); try { e.target.setPointerCapture?.(e.pointerId); } catch {}
    if (tool === 'er') { cur = { er: true, i, d, id: e.pointerId }; erase(i, x, y); return; }
    const s = { t: tool, c: tool === 'hl' ? PENS.hl[0] : color, w: tool === 'hl' ? .022 : .0028, p: [x, y] };
    (ink[i] ||= []).push(s); hist.push({ add: [i, s] }); cur = { s, i, d, id: e.pointerId };
  });
  box.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return; const [x, y] = pos(e, cur.d);
    if (cur.er) return erase(cur.i, x, y);
    const p = cur.s.p, lx = p[p.length - 2], ly = p[p.length - 1];
    if (Math.hypot(x - lx, y - ly) < .0015) return;
    p.push(+x.toFixed(4), +y.toFixed(4));
    const cv = cur.d.querySelector('.ink'), ctx = cv.getContext('2d'); if (!ctx) return;
    const w = parseFloat(cur.d.style.width) || 1;
    ctx.strokeStyle = cur.s.c; ctx.lineWidth = cur.s.w * w; ctx.lineCap = 'round'; ctx.globalCompositeOperation = cur.s.t === 'hl' ? 'multiply' : 'source-over';
    ctx.beginPath(); ctx.moveTo(lx * w, ly * w); ctx.lineTo(x * w, y * w); ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
  });
  const finishInk = () => {
    if (!cur) return;
    if (cur.s && (cur.s.t === 'hl' || cur.s.p.length === 2)) redraw(cur.i);
    cur = null; onInk?.(ink);
  };
  const end = e => { if (cur && e.pointerId === cur.id) finishInk(); };
  const hidden = () => { if (document.hidden) finishInk(); };
  // 캡처가 풀리거나 창을 이동하면 일부 획을 남겨 두고 다음 펜 입력을 다시 받습니다.
  // 펜을 쓴 뒤 쪽은 손가락 넘기기(touch-action: pan)라, 펜으로 쓰는 동안에는 화면이 같이 밀리지 않게 막아요(iPad Pencil·S펜)
  box.addEventListener('touchmove', e => { if (cur) e.preventDefault(); }, { passive: false });
  for (const type of ['pointerup','pointercancel','pointerleave','lostpointercapture']) box.addEventListener(type, end);
  globalThis.addEventListener?.('blur', finishInk);
  document.addEventListener('visibilitychange', hidden);
  function erase(i, x, y) {
    const l = ink[i] || [], r = .012, next = l.filter(s => !nearStroke(s, x, y, r));
    if (next.length === l.length) return;
    // 지우개를 한 번 움직인 동작 전체를 되돌리고 원래 획의 그리기 순서도 복원합니다.
    if (!cur.eraseHistory) { hist.push({ erased: [i, l] }); cur.eraseHistory = true; }
    ink[i] = next; redraw(i);
  }
  el.querySelector('.pvbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) setTool(b.dataset.t);
    if (b.dataset.c) { color = b.dataset.c; el.querySelectorAll('.pvc').forEach(x => x.classList.toggle('on', x === b)); setTool('pen'); }
    if (b.dataset.a === 'undo') { const h = hist.pop(); if (!h) return; if (h.add) { const [i, s] = h.add; ink[i] = (ink[i] || []).filter(x => x !== s); redraw(i); } else { const [i, before] = h.erased; ink[i] = before; redraw(i); } onInk?.(ink); }
    if (b.dataset.a === 'in' || b.dataset.a === 'out') { zoom = Math.min(2.5, Math.max(.6, zoom + (b.dataset.a === 'in' ? .2 : -.2))); refresh(); }
  });
  function setTool(t) { tool = t; el.dataset.tool = t; el.querySelectorAll('[data-t]').forEach(x => { x.classList.toggle('on', x.dataset.t === t); x.setAttribute('aria-pressed', x.dataset.t === t); }); }
  setTool(tool);
  // 확대·화면 크기 바뀜: 그려 둔 쪽만 다시 그리고, 나머지는 보일 때 그려요
  let rt=null, revision=0, arranging=false;
  function refresh(restore) {
    const id=++revision;
    arranging=true;
    layout().then(() => {
      if (!alive || id!==revision) return;
      arranging=false;
      if (box.clientWidth) restore?.();
      pages.forEach((_, i) => { if (done[i] != null) { done[i] = ''; redraw(i); paint(i); } });
      if (io) watch(); else pages.forEach((_, i) => paint(i));
    });
  }
  // 답안지 탭 뒤에서 폭이 0인 동안은 원래 도구와 배율을 유지합니다.
  // 다시 보이면 도구막대 아래에 걸쳐 있던 쪽의 같은 위치를 기준으로 맞춥니다.
  function fitWidth() {
    if (!alive || !box.clientWidth) return;
    const old=parseFloat(pages[0]?.style.width);
    if (!old || Math.abs(old-widthOf())<.01) return;
    const left=box.scrollLeft/old, edge=()=>el.querySelector('.pvbar').getBoundingClientRect().bottom;
    const top=edge(), page=el.scrollTop>0 && pages.find(p=>p.getBoundingClientRect().bottom>=top);
    const offset=page && (top-page.getBoundingClientRect().top)/old;
    refresh(()=>{
      const width=parseFloat(pages[0].style.width);
      box.scrollLeft=left*width;
      if (page) el.scrollTop+=page.getBoundingClientRect().top-edge()+offset*width;
    });
  }
  // 마킹한 순간에 보인 쪽입니다. 두 쪽이 조금이라도 겹치면 어느 쪽인지 추정하지 않습니다.
  function visiblePage() {
    if (!alive || rt || cur || arranging || document.hidden || !box.clientWidth ||
        globalThis.visualViewport?.scale>1 || document.body.classList.contains('locked')) return null;
    const area=el.getBoundingClientRect(), toolbar=el.querySelector('.pvbar').getBoundingClientRect();
    const top=Math.max(0,area.top,toolbar.bottom), bottom=Math.min(innerHeight,area.bottom);
    let hit=null;
    for (const [i,d] of pages.entries()) {
      const rect=d.getBoundingClientRect();
      if (rect.bottom<=top) continue;
      if (rect.top>=bottom) break;
      const canvas=d.querySelector('.pgc');
      if (hit || !done[i] || !painted.has(i) || Math.abs(rect.width-widthOf())>1 ||
          !canvas?.width || !canvas.height || canvas._task || d.classList.contains('err')) return null;
      const x1=Math.max(0,area.left,rect.left), x2=Math.min(innerWidth,area.right,rect.right);
      const y1=Math.max(top,rect.top), y2=Math.min(bottom,rect.bottom);
      if (x2-x1<80 || y2-y1<64 || !d.contains(document.elementFromPoint((x1+x2)/2,(y1+y2)/2))) return null;
      hit=i+1;
    }
    return hit;
  }
  const onResize = () => { clearTimeout(rt); rt = setTimeout(()=>{ rt=null; fitWidth(); }, 200); };
  globalThis.addEventListener?.('resize', onResize);
  return { n: pg.n, fitWidth, visiblePage, destroy() { finishInk(); alive = false; clearTimeout(rt); io?.disconnect(); globalThis.removeEventListener?.('resize', onResize); globalThis.removeEventListener?.('blur', finishInk); document.removeEventListener('visibilitychange', hidden); pg.destroy(); } };
}

// ───── 인쇄용 이미지 (A4 세로 약 150dpi) ─────
export async function paperImages(rec, ink = null, width = 1240) {
  const pg = await pager(rec), urls = [];
  try {
    for (let i = 0; i < pg.n; i++) {
      const cv = document.createElement('canvas'), size = await pg.size(i), ratio = size.h / size.w;
      if (!Number.isFinite(ratio) || ratio <= 0) throw new Error('시험지 쪽의 크기를 읽을 수 없습니다.');
      // 긴 스캔본/큰 PDF도 캔버스 픽셀·한 변 한도 안에서 비율 그대로 그립니다.
      const w = Math.min(width, CANVAS_MAX_SIDE, CANVAS_MAX_SIDE / ratio, Math.sqrt(CANVAS_MAX_PIXELS / ratio));
      await pg.draw(i, cv, w, 1);
      const ctx = cv.getContext('2d');
      if (!ctx || cv.width > CANVAS_MAX_SIDE || cv.height > CANVAS_MAX_SIDE) throw new Error('시험지 쪽이 너무 커 인쇄할 수 없습니다.');
      if (ink?.[i]?.length) { ctx.lineCap = ctx.lineJoin = 'round'; for (const s of ink[i]) stroke(ctx, s, w); }
      const blob = await new Promise(r => cv.toBlob ? cv.toBlob(r, 'image/png') : r(null));
      const url = blob ? URL.createObjectURL(blob) : cv.toDataURL?.('image/png');
      if (!url || url === 'data:,') throw new Error('시험지 인쇄 이미지를 만들 수 없습니다.');
      urls.push(url); cv.width = cv.height = 0;
    }
  } catch (e) { urls.forEach(u => { if (u.startsWith('blob:')) URL.revokeObjectURL(u); }); throw e; } // 중간에 실패하면 이미 만든 이미지 주소를 정리해요
  finally { pg.destroy(); }
  return urls;
}
