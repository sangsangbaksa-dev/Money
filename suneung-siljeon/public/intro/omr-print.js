// OMR 답안지 인쇄 페이지의 고르기·미리보기·인쇄. 고른 것은 저장하거나 보내지 않습니다.
import { openPrint, wireCopy } from './print-help.js';
import { publicPage } from './public-page.js';
import { sheetPages, sheetSpec, sheetSVG } from './omr-sheet.js';

// 종이 답안지 링크는 미리 본 과목을 설정에 넘깁니다. 실제 시험은 사용자가 직접 시작합니다.
export const NEXT = {
  y28: '2028학년도 종이 답안지로 설정됩니다. 무료 가입 후 직접 시작합니다.',
  y27: '2027학년도까지의 종이 답안지로 설정됩니다. 무료 가입 후 선택과목을 확인하세요.',
};

// 폼에서 읽은 값으로 인쇄할 장과 안내 글을 정합니다.
export function plan(state) {
  const pages = sheetPages(state), names = [...new Set(pages.map(s => s.name))];
  return { pages, text: !pages.length ? '과목을 하나 이상 골라 주세요.' : `${names.join(', ')} ${names.length > 1 ? '모두 ' : ''}${pages.length}장` };
}

export function wireSheets(form, doc = document, print = () => window.print()) {
  const el = k => doc.getElementById(k), view = el('preview'), sheets = el('sheets'), status = el('make-status'), go = el('make-print'), name = el('preview-name'), app = el('make-app'), next = el('make-next');
  const subjects = [...form.querySelectorAll('input[name=subject]')], cache = new Map();
  const svg = s => { const k = s.year + s.key; if (!cache.has(k)) cache.set(k, sheetSVG(s)); return cache.get(k); };
  let shown = 'kor';
  const show = changed => {
    const year = form.elements.year.value, copies = form.elements.copies.value;
    // 제2외국어/한문은 학년도마다 칸이 따로라, 학년도를 바꾸면 고른 표시를 옮깁니다.
    if (changed?.name === 'year') { const pair = subjects.filter(b => b.value === 'lang2'), on = pair.some(b => b.checked && !b.disabled); for (const b of pair) b.checked = on; }
    // 다른 학년도에 없는 과목은 감추고 고르지 않은 것으로 칩니다. 표시는 남겨 두어 되돌리면 그대로입니다.
    for (const b of subjects) { const off = !sheetSpec(year, b.value) || (b.dataset.year && b.dataset.year !== year); b.disabled = off; b.closest('label').hidden = off; }
    const keys = subjects.filter(b => b.checked && !b.disabled).map(b => b.value), { pages, text } = plan({ year, keys, copies });
    if (changed?.name === 'subject' && changed.checked) shown = changed.value;
    if (!keys.includes(shown) && keys.length) shown = keys[0];
    const now = sheetSpec(year, shown) || sheetSpec(year, 'kor');
    view.innerHTML = svg(now);
    name.textContent = `${now.name} 답안지, ${now.pair ? '과목마다 ' : ''}${now.q}문항`;
    // 고른 과목이 없으면 인쇄 자리는 마지막 것을 그대로 둡니다. 브라우저 메뉴로 인쇄해도 빈 종이가 나오지 않습니다.
    if (pages.length) sheets.innerHTML = pages.map(svg).join('');
    status.textContent = text; go.disabled = !pages.length;
    app.hidden = !pages.length;
    next.textContent = pages.length ? NEXT[year] : '인쇄할 과목을 고르면 같은 과목으로 시험을 설정할 수 있습니다.';
    if (!pages.length) return;
    app.setAttribute('href', `./?practice=${now.key}&omr=${year === 'y27' ? 'paper27' : 'paper28'}#setup`);
    app.textContent = `${now.pair ? '탐구 제1선택' : now.name} 시험 설정`;
  };
  form.addEventListener('change', e => show(e.target));
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (go.disabled) return;
    openPrint(el('print-help'), print);
  });
  show(); // 뒤로 가기로 돌아와 고른 것이 남아 있을 때
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('make-form');
  if (form) { wireSheets(form); wireCopy(document.getElementById('print-help')); publicPage(); }
}
