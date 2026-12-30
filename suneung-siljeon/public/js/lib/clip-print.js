// 자른 원문을 화면 크기에 관계없이 A4 실측 단위로 배치한다. 원본 URL의 수명은 편집기가 관리한다.
import { maxPixels } from './clip-document.js';
import { printSettings } from './clip-personal.js';

const W = 210, H = 297, width = 186, header = 11, gap = 3;
const x = mm => 100 * mm / W + '%';
const y = mm => 100 * mm / H + '%';

function element(tag, name, text) {
  const node = document.createElement(tag);
  node.className = name;
  if (text != null) node.textContent = text;
  return node;
}

// 긴 지문은 가운데 가까운 빈 줄에서 나눈다. 빈 줄이 없는 그림도 픽셀을 버리지 않는다.
function splitAt(img, target) {
  const pad = Math.floor(Math.min(90, target * 0.09));
  const strip = document.createElement('canvas');
  strip.width = Math.min(img.naturalWidth, 320);
  strip.height = pad * 2 + 1;
  const ctx = strip.getContext('2d');
  if (!ctx || !pad) return target;
  ctx.drawImage(img, 0, target - pad, img.naturalWidth, strip.height, 0, 0, strip.width, strip.height);
  const px = ctx.getImageData(0, 0, strip.width, strip.height).data;
  let best = Infinity, row = target;
  const rows = new Uint16Array(strip.height);
  for (let i = 0; i < strip.height; i++) {
    for (let k = i * strip.width * 4; k < (i + 1) * strip.width * 4; k += 4) {
      if (Math.min(px[k], px[k+1], px[k+2]) < 225) rows[i]++;
    }
  }
  // 글자 바로 밑의 흰 줄을 자르면 인쇄 확대·축소 때 획이 다음 쪽으로 비칠 수 있다.
  const buffer = Math.min(7, Math.floor(pad / 3));
  for (let i = buffer; i < strip.height - buffer; i++) {
    let ink = Math.abs(i - pad) / (pad + 1);
    for (let j = i - buffer; j <= i + buffer; j++) ink += rows[j] * (buffer + 1 - Math.abs(i - j));
    if (ink < best) { best = ink; row = target + i - pad; }
  }
  strip.width = strip.height = 0;
  return row;
}

function parts(img, limit) {
  const w = img.naturalWidth, h = img.naturalHeight;
  // 짧은 한 줄을 지면 가득 늘리지 않는다. 세로로 긴 한 단은 글자를 과하게 줄이지 않는다.
  const readable = Math.min(110, w / 6.5);
  const size = Math.min(width, Math.max(18, w / 5.5), Math.max(limit * w / h, readable));
  const tall = size * h / w;
  if (tall <= limit + 0.001) return [{ img, size, tall, from:0, to:h }];
  const count = Math.ceil(tall / limit), pieces = [];
  let from = 0;
  for (let part = 1; part <= count; part++) {
    const target = Math.round(h * part / count);
    const capacity = Math.floor(limit * w / size);
    const to = part === count ? h : Math.max(h - capacity * (count - part), Math.min(from + capacity, splitAt(img, target)));
    pieces.push({ img, size, from, to, tall:size * (to - from) / w });
    from = to;
  }
  return pieces;
}

function picture({ img, size, tall, from, to }, top, margin) {
  const box = element('div', 'clip-print-crop');
  Object.assign(box.style, { left:x(margin), top:y(top), width:x(size), height:y(tall) });
  const copy = img.cloneNode();
  copy.style.top = -100 * from / (to - from) + '%';
  copy.style.height = 100 * img.naturalHeight / (to - from) + '%';
  box.append(copy);
  return box;
}

function arrange(groups, study, compact, seat, cache = new Map()) {
  const room = compact ? 6 : study ? 23 : 12;
  const margin = compact ? 8 : 12, start = margin + (seat ? header : 0);
  const limit = H - margin - start - header - room;
  const pages = [];
  let page, top, ordinal = 0;
  for (const [number, images] of groups) {
    ordinal++;
    const chunks = [];
    for (const image of images) {
      if (!cache.has(image)) cache.set(image, parts(image, limit));
      for (const piece of cache.get(image)) {
        let chunk = chunks.at(-1);
        if (!chunk || chunk.tall + gap + piece.tall > limit) {
          chunk = { tall:0, pieces:[] };
          chunks.push(chunk);
        }
        if (chunk.pieces.length) chunk.tall += gap;
        chunk.pieces.push(piece);
        chunk.tall += piece.tall;
      }
    }
    for (const [i, chunk] of chunks.entries()) {
      if (!page || top + header + chunk.tall + room > H - margin + 0.001) {
        page = element('div', 'clip-print-page');
        page.style.setProperty('--clip-inset', x(margin));
        pages.push(page);
        top = start;
        if (seat) {
          const head = element('div', 'clip-print-seat', '배부 번호 ' + seat);
          head.style.top = y(margin);
          page.append(head);
        }
      }
      const row = element('div', 'clip-print-number');
      row.style.top = y(top);
      if (seat) row.append(element('b', '', '원문 ' + number + '번' + (i ? ' · 계속' : '')));
      else row.append(element('b', '', ordinal + '번'),
        element('span', '', '원문 ' + number + '번' + (i ? ' · 계속' : '')));
      if (i === chunks.length - 1) row.append(element('span', 'clip-print-answer', '답'));
      page.append(row);
      top += header;
      for (const piece of chunk.pieces) {
        page.append(picture(piece, top, margin));
        top += piece.tall + gap;
      }
      top += room - gap;
    }
  }
  if (seat && pages.length > 1) pages.forEach((p, i) =>
    p.firstChild.append(element('span', '', (i + 1) + ' / ' + pages.length + '쪽')));
  return pages;
}

function layout(groups, mode, { compact, selected }) {
  if (!selected) return arrange(groups, mode === 'study', compact);
  const cache = new Map();
  // 사람마다 처음부터 조판한다. 앞사람 지면에 빈자리가 있어도 다음 배부 번호를 섞지 않는다.
  return selected.flatMap(({ seat, numbers }) =>
    arrange(numbers.map(n => [n, groups.get(n)]), true, compact, seat, cache));
}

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
export function composeCuts(host, cuts, { mode, current, personal }) {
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
      pages = [];
      root.replaceChildren();
      frame.replaceChildren();
      note.textContent = choice.selected?.length > 1
        ? '단면 인쇄를 선택하세요. 양면으로 인쇄하면 뒷면에 다음 학생의 문제가 나올 수 있습니다.'
        : 'PDF로 받으려면 인쇄 창에서 ‘PDF로 저장’을 선택하세요.';
      status.textContent = '선택한 문제를 배치하고 있습니다.';
      try {
        const result = layout(groups, mode, choice);
        if (!result.length) throw Error();
        await Promise.all(result.flatMap(p => [...p.querySelectorAll('img')].map(im => im.decode())));
        // 먼저 고른 학생의 이미지가 늦게 뜨더라도 새 묶음을 바꾸지 않는다.
        if (version !== revision || !mounted()) return;
        pages = result;
        root.append(...pages);
        const total = choice.selected ? choice.selected.length + '명' : groups.size + '문제';
        summary = 'A4 · ' + total + ' · ' + pages.length + '쪽';
        title = choice.selected ? '개인 복습지' : mode === 'class' ? '재시험 문제지' : '복습 문제지';
        status.textContent = summary;
        nav.hidden = pages.length === 1;
        display(0);
        ready = true;
        print.disabled = false;
      } catch { if (version === revision && mounted()) fail(); }
    }
    settings = printSettings(view, groups, mode === 'class' ? personal : null, redraw);
    settings.apply();
  }).catch(() => { if (mounted()) fail(); });
  return dispose;
}
