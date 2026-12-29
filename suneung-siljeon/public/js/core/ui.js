import { $, $$ } from './util.js';

export const I = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  exam: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="9" cy="9" r="1.5"/><circle cx="15" cy="9" r="1.5" fill="currentColor"/><circle cx="9" cy="15" r="1.5" fill="currentColor"/><circle cx="15" cy="15" r="1.5"/>',
  notes: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  study: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M10 2h4"/>',
  stats: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-5M12.5 17V8M17 17v-3"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  print: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  arrow: '<path d="m9 18 6-6-6-6"/>',
  spark: '<path d="M10 3.5 11.8 8.2 16.5 10l-4.7 1.8L10 16.5l-1.8-4.7L3.5 10l4.7-1.8z"/><path d="M18.5 14v5M16 16.5h5"/>',
  cards: '<rect x="3" y="7" width="13" height="14" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v12"/><path d="M7 14h5"/>',
  camera: '<path d="M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5z"/><circle cx="12" cy="13" r="3.5"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  pen: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/><path d="m14.5 5.5 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
export const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
// onEsc: Esc로 닫았을 때 돌려줄 값. '아니요'와 '그만두기'를 나눠야 하는 창에서 null을 넣습니다.
export function ask(msg, ok = '확인', cancel = '취소', onEsc = false) {
  return askChoice(msg, ok, cancel, onEsc, false);
}
// 삭제 단추에서 누른 Enter가 반복돼도 실수로 지우지 않도록 취소부터 선택합니다.
export function askDiscard(msg, ok = '지우기', cancel = '취소') {
  return askChoice(msg, ok, cancel || '취소', false, true);
}
function askChoice(msg, ok, cancel, onEsc, focusCancel) {
  return new Promise(res => {
    const d = document.createElement('div'), prev = document.activeElement; d.className = 'dlg';
    const back = () => { if (prev?.isConnected && !prev.matches('body,input,textarea,select')) prev.focus({ preventScroll: true }); }; // 닫으면 누르던 단추로
    d.innerHTML = `<div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="askm"><p id="askm"></p><div class="dlgact">${cancel ? `<button class="btn" data-a="0">${cancel}</button>` : ''}<button class="btn pri" data-a="1">${ok}</button></div></div>`;
    $('p', d).textContent = msg;
    d.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { d.remove(); back(); res(b.dataset.a === '1'); } };
    d.cancel = () => { back(); res(onEsc); };
    document.body.append(d);
    $(focusCancel ? '[data-a="0"]' : '[data-a="1"]', d).focus({ preventScroll: true });
  });
}
// 떠 있는 확인 창: Esc로 닫고(취소와 같아요), Tab은 창 안에서만 돌아요
document.addEventListener('keydown', e => {
  const d = [...document.querySelectorAll('.dlg')].pop(); if (!d || e.defaultPrevented) return;
  if (e.key === 'Escape') { e.preventDefault(); d.remove(); d.cancel?.(); return; }
  if (e.key !== 'Tab') return;
  const f = [...d.querySelectorAll('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const i = f.indexOf(document.activeElement), n = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 || i === f.length - 1 ? 0 : i + 1);
  e.preventDefault(); f[n].focus();
});
export const closeDlg = () => $$('.dlg').forEach(d => { d.remove(); d.cancel?.(); });
// 화면 스크롤을 쓰는 시험에서 초점을 가리는 실제 고정 영역입니다.
// 분할 데스크톱은 답안지 자체가 스크롤되고, 휴대폰에는 시험지/답안지 전환 막대가 더 붙습니다.
export function examFocusCover(target, header = $('.examtop')) {
  if (!target?.closest?.('#app') || target.closest('.examtop') || !header || getComputedStyle(header).position !== 'sticky') return null;
  const h = header.getBoundingClientRect();
  if (!document.body.classList.contains('haspaper')) return h;
  const pane = target.closest('#app[data-pane=ans]'), toggle = pane?.querySelector('.pvtoggle');
  if (!toggle || getComputedStyle(toggle).position !== 'sticky' || !target.closest('#omr,#strip,.omrlock,.submitrow')) return null;
  pane.style.setProperty('--extop', header.offsetHeight + 'px');
  const t = toggle.getBoundingClientRect();
  return t.width && t.height && t.top <= h.bottom + 2
    ? { top: Math.min(h.top, t.top), left: Math.min(h.left, t.left), right: Math.max(h.right, t.right), bottom: Math.max(h.bottom, t.bottom) } : h;
}
// 연달아 뜨면 먼저 뜬 것을 위로 올려 겹치지 않게 해요. 같은 글은 하나만 두고, 셋까지만 보여 줘요
// undo(함수)를 주면 '되돌리기' 단추를 붙이고 7초 동안 띄워요. 글자 자리는 누름을 흘려보내 뒤에 있는 목록을 막지 않아요
let examNoticeTimer;
export function toast(msg, key = "", undo) {
  const notice = document.body.dataset.view === 'exam' && document.getElementById('exam-notice');
  if (notice) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const urgent = /저장 공간이 부족|저장하지 못|저장할 수 없|임시 저장.*실패/.test(msg);
    // 시험 중에는 답란 위에 겹치는 알림 대신 시계 아래의 알림을 한 번에 하나만 보여 줍니다.
    if (notice.dataset.urgent === 'true' && !notice.hidden && !urgent) return;
    const target = document.activeElement, header = notice.closest('.examtop');
    const old = examFocusCover(target, header), box = target?.getBoundingClientRect();
    // 알림으로 고정 시계가 커질 때 읽거나 입력하던 칸만 보이게 유지합니다.
    // 사용자가 직접 화면 밖으로 스크롤한 초점까지 다시 끌어오지는 않습니다.
    const visibleFocus = old && box?.width && box.height &&
      box.right > old.left && box.left < old.right && box.bottom > old.bottom && box.top < innerHeight;
    clearTimeout(examNoticeTimer); notice.dataset.urgent = String(urgent);
    notice.textContent = msg; notice.hidden = false;
    if (visibleFocus) requestAnimationFrame(() => {
      if (!header.isConnected || document.body.dataset.view !== 'exam' || document.activeElement !== target) return;
      const h = examFocusCover(target, header), r = target.getBoundingClientRect();
      if (h && h.bottom > old.bottom + 1 && r.left < h.right && r.right > h.left && r.top < h.bottom + 8 && r.bottom > h.top)
        window.scrollBy({ top: r.top - h.bottom - 8, behavior: 'instant' });
    });
    const hide = () => {
      // 좁은 화면에서 시계 아래 알림이 닫히면 답안지가 위로 움직입니다.
      // 입력 중인 손글씨 획은 같은 좌표에 유지하고, 펜을 뗀 직후 알림을 닫습니다.
      if (notice.isConnected && document.querySelector('#omr .ink-layer[data-ink-active]')) {
        examNoticeTimer = setTimeout(hide, 100); return;
      }
      notice.hidden = true; notice.textContent = ''; delete notice.dataset.urgent;
    };
    examNoticeTimer = setTimeout(hide, urgent ? 7000 : 3500);
    return;
  }
  document.querySelectorAll('.toast').forEach(x => { if (x.textContent === msg || typeof key === 'string' && key && x.dataset.toastKey === key) x.remove(); });
  const t = document.createElement('div'); t.className = 'toast'; if (typeof key === 'string' && key) t.dataset.toastKey = key; t.setAttribute('role', 'alert'); t.textContent = msg;
  const act = typeof undo === 'function'; if (act) undoButton(t, undo);
  document.body.append(t);
  const old = [...document.querySelectorAll('.toast')].slice(0, -1); old.slice(0, -2).forEach(x => x.remove());
  let up = t.offsetHeight + 8; old.slice(-2).reverse().forEach(x => { x.style.marginBottom = up + 'px'; up += x.offsetHeight + 8; });
  if (!act) { setTimeout(() => t.remove(), 3500); return; }
  const gone = () => { if (t.contains(document.activeElement)) setTimeout(gone, 1000); else t.remove(); }; // 단추에 초점이 있으면 기다려요
  setTimeout(gone, 7000);
}
function undoButton(t, undo) {
  const b = document.createElement('button'), born = performance.now(); b.type = 'button'; b.textContent = '되돌리기'; t.dataset.toastUndo = '1';
  t.style.pointerEvents = 'none';
  b.style.cssText = 'pointer-events:auto;margin:-12px -10px -12px 4px;padding:12px 10px;font-weight:700;text-decoration:underline;text-underline-offset:3px;white-space:nowrap';
  b.onclick = e => { if (e.detail && performance.now() - born < 400) return; t.remove(); undo(); }; // 지우기를 두 번 누른 손이 단추에 닿아도 되돌리지 않아요
  t.append(b);
}
export const head = (title, back = 'home', right = '') => `<header class="head"><button class="iconbtn" data-go="${back}" aria-label="뒤로">${icon('back')}</button><h1>${title}</h1><div>${right}</div></header>`;
export const pageTitle = (title, sub = '', right = '') => `<header class="ptitle"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</header>`;

// 인쇄창이 비동기인 브라우저에서도 정해진 인쇄 영역을 끝까지 유지합니다.
// 시간 제한으로 먼저 풀면 사용자에게 보이지 않던 다른 기록까지 인쇄될 수 있어요.
let activePrint = null;
export const printInProgress = () => !!activePrint;
// 개별 리포트처럼 한 요소에 표시를 붙이는 인쇄도 동일한 미리보기 잠금을 사용합니다.
export function printElementsOnly(elements, mode, marker, delay = 0, cleanup) {
  const els = [...new Set(elements)].filter(el => el?.isConnected);
  if (!els.length) return false;
  if (printInProgress()) { toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.'); return false; }
  els.forEach(el => el.classList.add(marker));
  let cleaned = false;
  const done = () => { if (cleaned) return; cleaned = true; els.forEach(el => el.classList.remove(marker)); cleanup?.(); };
  if (!printPageOnly(mode, done, delay, () => els.every(el => el.isConnected))) { done(); return false; }
  return true;
}
export const printElementOnly = (el, ...args) => printElementsOnly([el], ...args);
export function printPageOnly(mode, cleanup, delay = 0, ready = () => true) {
  if (activePrint) { toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.'); return false; }
  document.body.classList.add(mode);
  const media = globalThis.matchMedia?.('print');
  let sawPrint = !!media?.matches;
  const mediaChanged = e => { if (e.matches) sawPrint = true; else if (sawPrint) done(); };
  const done = () => {
    if (activePrint !== done) return;
    activePrint = null;
    window.removeEventListener?.('afterprint', done);
    media?.removeEventListener?.('change', mediaChanged);
    document.body.classList.remove(mode); cleanup?.();
  };
  activePrint = done;
  window.addEventListener?.('afterprint', done, { once: true });
  media?.addEventListener?.('change', mediaChanged);
  const run = () => {
    if (activePrint !== done) return false;
    if (!ready()) { done(); toast('인쇄할 화면이 바뀌었습니다. 다시 열어 인쇄해 주세요.'); return false; }
    try { window.print(); }
    catch { done(); toast('이 화면에서는 인쇄가 막혀 있습니다. 웹사이트에서 열어 인쇄해 주세요'); return false; }
    // 인쇄 미디어가 실제로 유지되는 동안에는 시간만으로 미리보기를 훼손하지 않습니다.
    if (!('onafterprint' in window)) setTimeout(() => { if (!media?.matches) done(); }, 4000);
    return true;
  };
  if (delay > 0) { setTimeout(run, delay); return true; }
  return run();
}
