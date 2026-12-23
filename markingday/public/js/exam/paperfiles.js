import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import { loadPaper, paperImages, readPaperFiles, savePaper } from '../lib/paper.js';
import { renderOMR } from './omr.js';
import { customExams, customSpec } from './scan.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── 시험지 파일 (기기에만 보관) ─────────
// wait: 부른 쪽이 먼저 띄우는 안내에 가리지 않게 기다리는 시간
export async function attachPaper(id, files, wait = 0) {
  const current = accountGuard(), later = msg => setTimeout(() => { if (current()) toast(msg); }, wait);
  try {
    const rec = await readPaperFiles(files);
    if (!current() || !customExams().some(x => x.id === id)) return false;
    const kept = await savePaper(id, rec, current);
    if (!current() || !customExams().some(x => x.id === id)) return false;
    store.set('customExams', customExams().map(x => x.id === id ? { ...x, paper: { kind: rec.kind, pages: rec.pages, name: String(rec.name || '').slice(0, 60) } } : x));
    if (!kept) later('저장 공간이 부족해 이 탭을 닫으면 시험지가 사라집니다.');
    return true;
  } catch (err) { const m = err?.message || ''; later(!/[가-힣]/.test(m) && /pdf|import|module|fetch/i.test(m) ? '시험지를 열 수 없습니다. 인터넷에 연결한 뒤 다시 시도하세요.' : (/[가-힣]/.test(m) ? m : '시험지를 열 수 없습니다.')); return false; }
}
export const NOPAPER = '이 기기에 시험지 파일이 없습니다. 내가 만든 OMR에서 시험지를 다시 연결하세요.';
let printing = false; // 인쇄 버튼을 연달아 눌러도 한 번만 준비해요
export async function printSheets(ce, opts) {
  if (printing) return; printing = true;
  try { await printSheetsNow(ce, opts); } finally { printing = false; }
}
async function printSheetsNow(ce, { paper = false, omr = false, ink = null } = {}) {
  const current = accountGuard(); let ps = $('#printsheet'); if (!ps) { ps = document.createElement('div'); ps.id = 'printsheet'; app.append(ps); }
  S.printUrls.forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u)); S.printUrls = [];
  ps.innerHTML = `${paper ? '<div class="ppwrap"></div>' : ''}${omr ? '<div class="pomr"></div>' : ''}`;
  if (paper) {
    const rec = await loadPaper(ce.id).catch(() => null); if (!current() || !ps.isConnected) return; if (!rec) { ps.innerHTML = ''; return toast(NOPAPER); }
    toast('시험지를 인쇄용으로 준비하고 있습니다.');
    try { const urls = await paperImages(rec, ink); if (!current() || !ps.isConnected) { urls.forEach(u => URL.revokeObjectURL(u)); return; } S.printUrls = urls; } catch { ps.innerHTML = ''; if (!current()) return; return toast('시험지를 열 수 없습니다. 인터넷에 연결한 뒤 다시 시도하세요.'); }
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
  document.body.classList.add('printing');
  const done = () => { window.removeEventListener?.('afterprint', done); document.body.classList.remove('printing'); pgfix?.remove(); pgfix = null; };
  window.addEventListener?.('afterprint', done, { once: true });
  try { window.print(); } catch { done(); toast('이 화면에서는 인쇄할 수 없습니다. 웹사이트에서 열어 인쇄하세요.'); return; }
  // iOS Safari는 print()가 바로 돌아와서, 시간으로 지우면 인쇄 미리보기가 앱 화면으로 바뀔 수 있어요. afterprint가 있으면 그것만 기다려요
  if (!('onafterprint' in window)) setTimeout(done, 4000);
}
