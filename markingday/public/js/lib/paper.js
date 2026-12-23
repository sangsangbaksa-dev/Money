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
const DBN = 'markingday', ST = 'papers', mem = new Map(), initialOwner = accountOwnerTag();
let legacyAllowed = true;
globalThis.addEventListener?.('md-wipe', () => { legacyAllowed = false; mem.clear(); });
let dbP = null;
function db() {
  dbP ||= new Promise(res => {
    try {
      if (!globalThis.indexedDB) return res(null);
      const r = indexedDB.open(DBN, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return dbP;
}
async function op(mode, fn, current = () => true) {
  const d = await db();
  if (!current()) throw new Error('paper account changed');
  if (!d) return fn(null)?.result;
  return new Promise((res, rej) => {
    const t = d.transaction(ST, mode), r = fn(t.objectStore(ST));
    t.oncomplete = () => res(r?.result); t.onerror = t.onabort = () => rej(t.error || new Error('저장 공간에 쓸 수 없습니다'));
  });
}
// 저장 공간이 모자라거나(큰 PDF·시크릿 모드) 쓰기가 막히면 이번 방문 동안만 메모리에 둬요.
// 기기에 남았으면 true, 메모리에만 있으면 false를 돌려줘요. 메모리 사본이 있으면 그게 가장 새것이에요.
export async function savePaper(id, rec, current = accountGuard()) {
  if (!current()) return false;
  const tagged = { ...rec, _mdOwner: accountOwnerTag() };
  try {
    await op('readwrite', s => s ? s.put(tagged, id) : void mem.set(id, tagged), current);
    if (!current()) return false;
    if (!await db()) return false;
    if (!current()) return false;
    mem.delete(id); return true;
  } catch { if (current()) mem.set(id, tagged); return false; }
}
export async function loadPaper(id) {
  const current = accountGuard(), owner = accountOwnerTag();
  const rec = mem.has(id) ? mem.get(id) : await op('readonly', s => s ? s.get(id) : { result: undefined }, current).catch(() => undefined);
  if (!current() || !rec) return undefined;
  if (Object.hasOwn(rec, '_mdOwner') && rec._mdOwner === owner) return rec;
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
  const current = accountGuard(), ids = await paperIds();
  for (const id of ids) { if (!current()) return; if (!keep.includes(id)) await delPaper(id, current); }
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
    try { Promise.resolve(doc.destroy?.()).catch(() => {}); } catch {}
    await keepDecoders();
    return { kind: 'pdf', name: pdf.name, buf, pages, at: Date.now() };
  }
  if (files.some(f => !/^image\//.test(f.type))) throw new Error('PDF 또는 사진만 올릴 수 있습니다');
  if (files.length > 30) throw new Error('사진은 30장까지 올릴 수 있습니다');
  await checkImages(files);
  return { kind: 'img', name: files[0].name, imgs: files.map(f => new Blob([f], { type: f.type })), pages: files.length, at: Date.now() };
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
// 암호 걸린 PDF·깨진 파일은 pdf.js가 영어 오류("No password given" 등)를 내요. 쉬운 말로 바꾸고, 못 연 작업은 닫아 워커를 돌려줘요.
// (문구에 "PDF"를 넣지 않아요: 시험지 붙이기 화면이 그 글자를 보면 인터넷 연결 안내로 바꿔 버려요)
async function openPdf(buf) {
  const lib = await pdfLib();
  const task = lib.getDocument({ data: new Uint8Array(buf.slice(0)), cMapUrl: BASE + 'cmaps/', cMapPacked: true, standardFontDataUrl: BASE + 'standard_fonts/', wasmUrl: BASE + 'wasm/', iccUrl: BASE + 'iccs/', isEvalSupported: false, enableXfa: false });
  try { return await task.promise; } catch (e) {
    try { Promise.resolve(task.destroy?.()).catch(() => {}); } catch {}
    if (e?.name === 'PasswordException') throw new Error('암호가 걸린 시험지 파일은 열 수 없습니다. 암호를 해제한 파일로 올려 주세요');
    if (e?.name === 'InvalidPDFException') throw new Error('시험지 파일이 손상되었거나 열 수 없습니다. 다른 파일로 올려 주세요');
    throw e;
  }
}
// 기록 → 페이지 그리기 도구 { n, size(i) → {w,h} 비율, draw(i, canvas, cssW, dpr) }
export async function pager(rec) {
  if (rec.kind === 'pdf') {
    const doc = await openPdf(rec.buf), cache = {};
    const page = i => (cache[i] ||= doc.getPage(i + 1));
    return {
      n: doc.numPages,
      async size(i) { const v = (await page(i)).getViewport({ scale: 1 }); return { w: v.width, h: v.height }; },
      async draw(i, cv, cssW, dpr = 1) {
        const p = await page(i), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: cssW * dpr / v1.width });
        cv._task?.cancel(); // 같은 캔버스에 겹쳐 그리면 pdf.js가 오류를 내요(확대를 빠르게 누를 때)
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        const ctx = cv.getContext('2d'); if (!ctx) return;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
        const t = cv._task = p.render({ canvas: cv, canvasContext: ctx, viewport: vp });
        try { await t.promise; } finally { if (cv._task === t) cv._task = null; }
      },
      destroy() { try { Promise.resolve(doc.destroy?.()).catch(() => {}); } catch {} }
    };
  }
  const bmp = {};
  const img = i => (bmp[i] ||= new Promise((res, rej) => { const u = URL.createObjectURL(rec.imgs[i]), im = new Image(); im.onload = () => res(im); im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('사진을 읽을 수 없습니다')); }; im.src = u; }));
  return {
    n: rec.imgs.length,
    async size(i) { const im = await img(i); return { w: im.naturalWidth || 1, h: im.naturalHeight || 1 }; },
    async draw(i, cv, cssW, dpr = 1) {
      const im = await img(i), w = Math.round(cssW * dpr), h = Math.round(w * (im.naturalHeight || 1) / (im.naturalWidth || 1));
      cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); if (ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(im, 0, 0, w, h); }
    },
    destroy() { Object.values(bmp).forEach(p => p.then(im => URL.revokeObjectURL(im.src)).catch(() => {})); }
  };
}

// ───── 화면 시험지 + 필기 ─────
// ink = { [쪽]: [{ t:'pen'|'hl', c, w, p:[x,y,…] }] } 좌표는 쪽 너비 기준 0~1
const PENS = { pen: ['#1d2433', '#2457d6', '#d63b3b'], hl: ['rgba(255,214,10,.38)'] };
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
  const done = {};
  // 캔버스 한 장 픽셀 한도: iOS Safari는 한 장 약 1,670만 픽셀·전체 수백 MB를 넘으면 빈 화면이 돼요
  const MAXPX = 8e6, dpr = (w = widthOf(), h = w * 1.414) => Math.min(2, globalThis.devicePixelRatio || 1, Math.sqrt(MAXPX / Math.max(1, w * h)));
  const widthOf = () => Math.max(240, (box.clientWidth || 700) - 16) * zoom;
  async function layout() {
    const w = widthOf();
    for (const [i, d] of pages.entries()) { const s = await pg.size(i).catch(() => ({ w: 1, h: 1.414 })); d.style.width = w + 'px'; d.style.height = Math.round(w * s.h / s.w) + 'px'; }
  }
  async function paint(i) {
    if (!alive) return;
    const d = pages[i], w = widthOf(), r = dpr(w, parseFloat(d.style.height)), key = `${w}|${r}`;
    if (done[i] === key) return; done[i] = key;
    try { await pg.draw(i, d.querySelector('.pgc'), w, r); d.classList.remove('err'); } catch { if (done[i] === key) d.classList.add('err'); }
    if (done[i] === key) redraw(i);
  }
  // 멀리 벗어난 쪽은 캔버스를 비워 메모리를 돌려줘요(30쪽 넘는 시험지). 다시 보이면 새로 그려요
  function drop(i) { if (done[i] == null) return; done[i] = null; for (const cv of pages[i].querySelectorAll('canvas')) { cv._task?.cancel(); cv.width = cv.height = 0; } }
  function redraw(i) {
    const d = pages[i], cv = d.querySelector('.ink'), w = parseFloat(d.style.width) || widthOf(), h = parseFloat(d.style.height) || w * 1.414, r = dpr(w, h);
    cv.width = Math.round(w * r); cv.height = Math.round(h * r);
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h); ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of ink[i] || []) stroke(ctx, s, w);
  }
  function stroke(ctx, s, w) {
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w * w; ctx.globalCompositeOperation = s.t === 'hl' ? 'multiply' : 'source-over';
    ctx.beginPath(); ctx.moveTo(s.p[0] * w, s.p[1] * w);
    for (let k = 2; k < s.p.length; k += 2) ctx.lineTo(s.p[k] * w, s.p[k + 1] * w);
    if (s.p.length === 2) ctx.lineTo(s.p[0] * w + .1, s.p[1] * w);
    ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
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
    const i = +d.dataset.p, [x, y] = pos(e, d);
    e.preventDefault(); try { e.target.setPointerCapture?.(e.pointerId); } catch {}
    if (cur) return; // 펜으로 쓰는 중 손바닥·다른 손가락은 무시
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
  const end = e => { if (cur && e.pointerId === cur.id) { if (cur.s?.t === 'hl') redraw(cur.i); cur = null; onInk?.(ink); } };
  // 펜을 쓴 뒤 쪽은 손가락 넘기기(touch-action: pan)라, 펜으로 쓰는 동안에는 화면이 같이 밀리지 않게 막아요(iPad Pencil·S펜)
  box.addEventListener('touchmove', e => { if (cur) e.preventDefault(); }, { passive: false });
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end); box.addEventListener('pointerleave', end);
  function erase(i, x, y) {
    const l = ink[i] || [], r = .012, before = l.length;
    ink[i] = l.filter(s => { for (let k = 0; k < s.p.length; k += 2) if (Math.hypot(s.p[k] - x, s.p[k + 1] - y) < r + s.w) { hist.push({ del: [i, s] }); return false; } return true; });
    if (ink[i].length !== before) redraw(i);
  }
  el.querySelector('.pvbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) setTool(b.dataset.t);
    if (b.dataset.c) { color = b.dataset.c; el.querySelectorAll('.pvc').forEach(x => x.classList.toggle('on', x === b)); setTool('pen'); }
    if (b.dataset.a === 'undo') { const h = hist.pop(); if (!h) return; if (h.add) { const [i, s] = h.add; ink[i] = (ink[i] || []).filter(x => x !== s); redraw(i); } else { const [i, s] = h.del; (ink[i] ||= []).push(s); redraw(i); } onInk?.(ink); }
    if (b.dataset.a === 'in' || b.dataset.a === 'out') { zoom = Math.min(2.5, Math.max(.6, zoom + (b.dataset.a === 'in' ? .2 : -.2))); refresh(); }
  });
  function setTool(t) { tool = t; el.dataset.tool = t; el.querySelectorAll('[data-t]').forEach(x => { x.classList.toggle('on', x.dataset.t === t); x.setAttribute('aria-pressed', x.dataset.t === t); }); }
  setTool(tool);
  // 확대·화면 크기 바뀜: 그려 둔 쪽만 다시 그리고, 나머지는 보일 때 그려요
  function refresh() { layout().then(() => { if (!alive) return; pages.forEach((_, i) => { if (done[i] != null) { done[i] = ''; redraw(i); paint(i); } }); if (io) watch(); else pages.forEach((_, i) => paint(i)); }); }
  let rt = null; const onResize = () => { clearTimeout(rt); rt = setTimeout(() => alive && refresh(), 200); };
  globalThis.addEventListener?.('resize', onResize);
  return { n: pg.n, destroy() { alive = false; io?.disconnect(); globalThis.removeEventListener?.('resize', onResize); pg.destroy(); } };
}

// ───── 인쇄용 이미지 (A4 세로 약 150dpi) ─────
export async function paperImages(rec, ink = null, width = 1240) {
  const pg = await pager(rec), urls = [];
  try {
    for (let i = 0; i < pg.n; i++) {
      const cv = document.createElement('canvas');
      await pg.draw(i, cv, width, 1);
      const ctx = cv.getContext('2d');
      if (ctx && ink?.[i]?.length) { ctx.lineCap = ctx.lineJoin = 'round'; for (const s of ink[i]) { ctx.strokeStyle = s.c; ctx.lineWidth = s.w * width; ctx.globalCompositeOperation = s.t === 'hl' ? 'multiply' : 'source-over'; ctx.beginPath(); ctx.moveTo(s.p[0] * width, s.p[1] * width); for (let k = 2; k < s.p.length; k += 2) ctx.lineTo(s.p[k] * width, s.p[k + 1] * width); ctx.stroke(); } }
      const blob = await new Promise(r => cv.toBlob ? cv.toBlob(r, 'image/png') : r(null));
      urls.push(blob ? URL.createObjectURL(blob) : cv.toDataURL?.('image/png') || '');
    }
  } catch (e) { urls.forEach(u => { if (u.startsWith('blob:')) URL.revokeObjectURL(u); }); throw e; } // 중간에 실패하면 이미 만든 이미지 주소를 정리해요
  finally { pg.destroy(); }
  return urls;
}
