import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { ask, toast, printInProgress, printPageOnly } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import { delPaper, loadPaper, paperImages, paperInfo, paperInfoState, readPaperFiles, saveLinkedPaper } from '../lib/paper.js';
import { renderOMR } from './omr.js';
import { customExams, customSpec, storedCustomExams } from './scan.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── 시험지 파일 (기기에만 보관) ─────────
// 먼저 고른 큰 파일이 뒤늦게 열려 마지막 선택을 덮어쓰지 않게 합니다.
// 파일 읽기는 병렬로 하되 실제 파일/메타데이터 반영은 시험별로 순서대로 완료합니다.
const paperRequests = new Map();
for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, () => paperRequests.clear());
// wait: 부른 쪽이 먼저 띄우는 안내에 가리지 않게 기다리는 시간
export async function attachPaper(id, files, wait = 0) {
  const current = accountGuard(), exists = () => current() && customExams().some(x => x.id === id);
  const state = paperRequests.get(id) || { tail: Promise.resolve() }, token = Symbol();
  paperRequests.set(id, state); state.latest = token;
  const latest = () => exists() && state.latest === token;
  const later = (msg, check = latest) => setTimeout(() => { if (check()) toast(msg); }, wait);
  try {
    const rec = await readPaperFiles(files);
    if (!latest()) return false;
    const commit = state.tail.then(async () => {
      if (!latest()) return false;
      const meta = paperInfo(rec);
      let previous;
      const commitMeta = () => {
        const ex = storedCustomExams(), old = ex.find(x => x.id === id);
        if (!old || !exists()) return false;
        previous = old.paper;
        return store.set('customExams', ex.map(x => x.id === id ? { ...x, paper: meta } : x), { durable: true });
      };
      const rollbackMeta = () => {
        const ex = storedCustomExams(), old = ex.find(x => x.id === id);
        if (!old || JSON.stringify(old.paper) !== JSON.stringify(meta)) return true;
        return store.set('customExams', ex.map(x => {
          if (x.id !== id) return x;
          if (previous != null) return { ...x, paper: previous };
          const { paper, ...rest } = x; return rest;
        }), { durable: true });
      };
      const result = await saveLinkedPaper(id, rec, exists, commitMeta, rollbackMeta);
      if (!current()) return false;
      if (!exists()) { await delPaper(id, current).catch(() => {}); return false; }
      if (!result.ok) {
        later(result.rollbackFailed ? '시험지 연결 정보를 일부 복구하지 못했습니다. 앱을 닫지 말고 기존 시험지를 확인하세요.' : '시험지 연결 정보를 저장하지 못했습니다. 기존 시험지는 유지했습니다.');
        return false;
      }
      state.saved = token;
      if (!result.kept) later('저장 공간이 부족해 이 탭을 닫으면 시험지가 사라집니다.', () => exists() && state.saved === token);
      return latest();
    });
    state.tail = commit.catch(() => {});
    return await commit;
  } catch (err) { const m = err?.message || ''; later(!/[가-힣]/.test(m) && /pdf|import|module|fetch/i.test(m) ? '시험지를 열 수 없습니다. 인터넷에 연결한 뒤 다시 시도하세요.' : (/[가-힣]/.test(m) ? m : '시험지를 열 수 없습니다.')); return false; }
}
export const NOPAPER = '이 기기에 시험지 파일이 없습니다. 내가 만든 OMR에서 시험지를 다시 연결하세요.';
let printing = false; // 인쇄 버튼을 연달아 눌러도 한 번만 준비해요
export async function printSheets(ce, opts) {
  if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
  if (printing) return; printing = true;
  try { await printSheetsNow(ce, opts); } finally { printing = false; }
}
async function printSheetsNow(ce, { paper = false, omr = false, ink = null } = {}) {
  const current = accountGuard(); let ps = $('#printsheet'); if (!ps) { ps = document.createElement('div'); ps.id = 'printsheet'; app.append(ps); }
  S.printUrls.forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u)); S.printUrls = [];
  ps.innerHTML = `${paper ? '<div class="ppwrap"></div>' : ''}${omr ? '<div class="pomr"></div>' : ''}`;
  if (paper) {
    const rec = await loadPaper(ce.id).catch(() => null); if (!current() || !ps.isConnected) return; if (!rec) { ps.innerHTML = ''; return toast(NOPAPER); }
    const identity=paperInfoState(ce.paper,rec),info=paperInfo(rec);
    if(identity==='different'||identity==='unverified'&&!!(ce.paper?.revision||info.revision)){
      const msg=identity==='different'?'다른 기기의 시험지 설명과 이 기기 파일 연결 정보가 다릅니다.':'시험지 연결의 일치를 확인할 수 없습니다.';
      const ok=await ask(`${msg} 현재 파일 ${info.name||'시험지'}(${info.pages}쪽)을 인쇄할까요?`,'현재 파일 인쇄');
      if (!current() || !ps.isConnected) return;
      if (!ok) { ps.innerHTML = ''; return; }
    }
    toast(identity==='unverified'?'이전 시험지 연결은 파일 내용 일치를 확인할 수 없습니다. 인쇄할 시험지를 확인해 주세요.':'시험지를 인쇄용으로 준비하고 있습니다.');
    try { const urls = await paperImages(rec, ink); if (!current() || !ps.isConnected) { urls.forEach(u => URL.revokeObjectURL(u)); return; } S.printUrls = urls; } catch (err) { ps.innerHTML = ''; if (!current()) return; return toast(/^시험지 (쪽|인쇄 이미지)/.test(err?.message || '') ? err.message : '시험지를 열 수 없습니다. 인터넷에 연결한 뒤 다시 시도하세요.'); }
    $('.ppwrap', ps).innerHTML = S.printUrls.map((u, i) => `<img class="ppg" src="${esc(u)}" alt="시험지 ${i + 1}쪽">`).join('');
    await Promise.all($$('img', ps).map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 3000); })));
  }
  if (!current() || !ps.isConnected) { S.printUrls.forEach(u => URL.revokeObjectURL(u)); S.printUrls = []; return; }
  if (omr) { const spec = customSpec(ce); renderOMR($('.pomr', ps), { key: 'custom', cid: ce.id, ce, spec, marks: {}, edits: 0, title: spec.name, choice: null }, 'naesin'); }
  // 이름 붙은 쪽(@page paper)을 모르는 브라우저(Safari·iOS 등): 시험지만이면 기본 쪽을 세로로, 함께면 가로 한 쪽에 다 들어가게 줄여요
  let pgfix = null;
  if (paper && !globalThis.CSS?.supports?.('page', 'paper')) {
    pgfix = document.createElement('style');
    pgfix.textContent = omr ? '@media print{#printsheet .ppg{max-height:190mm}}' : '@media print{@page{size:A4 portrait;margin:6mm}#printsheet .ppg{max-height:283mm}}';
    document.head.append(pgfix);
    if (omr) toast('이 브라우저에서는 시험지가 가로 쪽에 작게 인쇄됩니다. 시험지만 따로 인쇄하면 크게 출력됩니다.');
  }
  const done = () => { pgfix?.remove(); pgfix = null; };
  if (!printPageOnly('printing', done)) done();
}
