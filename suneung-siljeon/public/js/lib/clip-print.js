// 자른 원문을 화면 크기에 관계없이 A4 실측 단위로 배치한다. 원본 URL의 수명은 편집기가 관리한다.
import { maxPixels } from './clip-document.js';
import { printSettings } from './clip-personal.js';
import { element, layout, stripLayout } from './clip-layout.js';

async function load(cuts) {
  if (!Array.isArray(cuts) || !cuts.length || cuts.length > 40) throw Error();
  const groups = new Map();
  let pixels = 0, last;
  await Promise.all(cuts.map(async ({number, page, url, width, height}) => {
    if (![number, page, width, height].every(v => Number.isSafeInteger(v) && v > 0)
      || number > 9999 || (last !== number && groups.has(number))
      || typeof url !== 'string' || !url.startsWith('blob:') || new URL(url).origin !== location.origin
      || (pixels += width * height) > maxPixels) throw Error();
    if (!groups.has(number)) groups.set(number, []);
    last = number;
    const img = new Image();
    img.alt = '원문 ' + number + '번';
    img.src = url;
    groups.get(number).push(img);
    await img.decode();
    if (img.naturalWidth !== width || img.naturalHeight !== height) throw Error();
  }));
  return groups;
}

let release;
export function composeCuts(host, cuts, { mode, current, personal, example = false, personalFirst = false }) {
  release?.();
  const dialog = host.closest('dialog');
  const view = element('div', 'clip-print-view'), root = element('div', 'clip-print-root');
  root.id = 'clip-print-root';
  const tools = element('div', 'clip-print-tools');
  const status = element('p', 'clip-print-status', '선택한 문제를 배치하고 있습니다.');
  status.setAttribute('role', 'status');
  const print = element('button', 'clip-primary', '인쇄 · PDF 저장');
  print.id = 'clip-print';
  print.type = 'button';
  print.disabled = true;
  tools.append(status, print);
  view.append(tools);
  host.replaceChildren(view);

  const events = new AbortController(), options = { signal:events.signal };
  const media = window.matchMedia('print');
  let disposed = false, ready = false, printing = false, previousTitle, summary, timer;
  let settings, key, title, revision = 0;
  // 닫기 확인창에서는 미리보기가 잠깐 가려진다. 돌아와서도 편집은 계속할 수 있다.
  const mounted = () => !disposed && view.isConnected && (!dialog || dialog.open);
  function finish() {
    if (!printing) return;
    printing = false;
    clearTimeout(timer);
    root.remove();
    document.body.classList.remove('clip-printing');
    if (document.title === title) document.title = previousTitle;
    print.disabled = !ready || !mounted();
    settings.box.disabled = false;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    finish();
    events.abort();
    view.remove();
    if (release === dispose) release = null;
  }
  release = dispose;
  dialog?.addEventListener('close', dispose, options);
  const fail = () => {
    ready = false;
    print.disabled = true;
    status.textContent = '선택한 영역을 표시할 수 없습니다. 문제를 다시 골라 주세요.';
  };
  function prepare() {
    if (!mounted() || !ready || !current() || settings.key() !== key) { finish(); return false; }
    if (!printing) {
      printing = true;
      status.textContent = summary;
      previousTitle = document.title;
      document.title = title;
      document.body.classList.add('clip-printing');
      document.body.append(root);
      print.disabled = true;
      settings.box.disabled = true;
    }
    return true;
  }
  window.addEventListener('beforeprint', prepare, options);
  window.addEventListener('afterprint', finish, options);
  media.addEventListener?.('change', e => { if (!e.matches) finish(); }, options);
  print.onclick = () => {
    if (print.disabled || !prepare()) return;
    try { window.print(); }
    catch {
      finish();
      status.textContent = '인쇄 창을 열지 못했습니다. 브라우저에서 다시 시도해 주세요.';
    }
    if (root.isConnected && !('onafterprint' in window)) {
      timer = setTimeout(() => { if (!media.matches) finish(); }, 4000);
    }
  };

  load(cuts).then(groups => {
    if (!mounted()) return dispose();
    const nav = element('div', 'clip-print-nav'), frame = element('div', 'clip-print-frame');
    const prev = element('button', '', '이전 쪽'), next = element('button', '', '다음 쪽');
    const count = element('span', '');
    count.setAttribute('aria-live', 'polite');
    prev.type = next.type = 'button';
    let index = 0, pages = [];
    function display(i) {
      if (!pages[i]) return;
      index = i;
      frame.replaceChildren(pages[i].cloneNode(true));
      count.textContent = (i + 1) + ' / ' + pages.length + '쪽';
      prev.disabled = !i;
      next.disabled = i === pages.length - 1;
    }
    prev.onclick = () => display(index - 1);
    next.onclick = () => display(index + 1);
    nav.append(prev, count, next);
    const note = element('p', 'clip-print-note');
    view.append(note, nav, frame);
    async function redraw(choice) {
      const version = ++revision;
      finish();
      ready = false;
      nav.hidden = print.disabled = true;
      key = settings.key();
      settings.saving(0);
      pages = [];
      root.replaceChildren();
      frame.replaceChildren();
      note.textContent = choice.strips
        ? '한 장에 여러 명의 문제가 나옵니다. 단면 인쇄한 뒤 점선을 따라 잘라서 나눠 주세요.'
        : choice.selected?.length > 1
        ? '단면 인쇄를 선택하세요. 양면으로 인쇄하면 뒷면에 다음 학생의 문제가 나올 수 있습니다.'
        : 'PDF로 받으려면 인쇄 창에서 ‘PDF로 저장’을 선택하세요.';
      status.textContent = '선택한 문제를 배치하고 있습니다.';
      try {
        const result = choice.strips ? stripLayout(groups, choice.selected) : layout(groups, mode, choice);
        if (!result.length) throw Error();
        await Promise.all(result.flatMap(p => [...p.querySelectorAll('img')].map(im => im.decode())));
        // 먼저 고른 학생의 이미지가 늦게 뜨더라도 새 묶음을 바꾸지 않는다.
        if (version !== revision || !mounted()) return;
        pages = result;
        root.append(...pages);
        const total = choice.selected ? choice.selected.length + '명' : groups.size + '문제';
        summary = 'A4 · ' + total + ' · ' + pages.length + '쪽';
        title = choice.strips ? '개인 복습지 · 잘라 쓰기' : choice.selected ? '개인 복습지' : mode === 'class' ? '재시험 문제지' : '복습 문제지';
        status.textContent = summary;
        if (!choice.compact && pages.length > (choice.selected?.length || 1)) {
          try { settings.saving(pages.length - layout(groups, mode, { ...choice, compact:true }, true).length); }
          catch { /* 다른 여백을 계산할 수 없어도 준비한 인쇄물은 유지합니다. */ }
        }
        nav.hidden = pages.length === 1;
        display(0);
        ready = true;
        print.disabled = false;
      } catch { if (version === revision && mounted()) fail(); }
    }
    settings = printSettings(view, groups, mode === 'class' ? personal : null, redraw, example || personalFirst);
    settings.apply();
  }).catch(() => { if (mounted()) fail(); });
  return dispose;
}
