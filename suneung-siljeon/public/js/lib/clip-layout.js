// 공통·개인별 인쇄물의 A4 조판과 여백 변경 시 쪽수 계산을 같은 방식으로 수행합니다.
const W = 210, H = 297, width = 186, header = 11, gap = 3;
const x = mm => 100 * mm / W + '%';
const y = mm => 100 * mm / H + '%';
const naturalSize = pixels => pixels / 5.5;
const baseWidth = pixels => Math.min(width, Math.max(18, naturalSize(pixels)));

export function element(tag, name, text) {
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
  const size = Math.min(baseWidth(w), Math.max(limit * w / h, readable));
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

function arrange(groups, study, compact, seat, cache = new Map(), measure) {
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
      const needsPage = !pages.length || top + header + chunk.tall + room > H - margin + 0.001;
      // 다른 여백으로 줄일 수 있는 쪽수만 셀 때는 문항 그림과 DOM을 복제하지 않습니다.
      if (measure) {
        if (needsPage) { pages.push(null); top = start; }
        top += header + chunk.tall + room;
        continue;
      }
      if (needsPage) {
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
  if (!measure && seat && pages.length > 1) pages.forEach((p, i) =>
    p.firstChild.append(element('span', '', (i + 1) + ' / ' + pages.length + '쪽')));
  return pages;
}

export function layout(groups, mode, { compact, selected }, measure = false) {
  const cache = new Map();
  if (!selected) return arrange(groups, mode === 'study', compact, undefined, cache, measure);
  // 사람마다 처음부터 조판한다. 앞사람 지면에 빈자리가 있어도 다음 배부 번호를 섞지 않는다.
  return selected.flatMap(({ seat, numbers }) =>
    arrange(numbers.map(n => [n, groups.get(n)]), true, compact, seat, cache, measure));
}

// 잘라 쓰기는 글자를 줄이거나 원문을 나누지 않고도 묶음 전원이 들어갈 때만 제공한다.
export function stripLayout(groups, selected, measure = false) {
  if (!(groups instanceof Map) || !Array.isArray(selected) || selected.length < 2 || selected.length > 10) return [];
  const margin = 8, seats = new Set(), items = [];
  let tallest = 0;
  for (const row of selected) {
    if (!row || typeof row !== 'object' || Reflect.ownKeys(row).length !== 2 ||
        !Object.hasOwn(row, 'seat') || !Object.hasOwn(row, 'numbers')) return [];
    const { seat, numbers } = row;
    if (!Number.isInteger(seat) || seat < 1 || seat > 5000 || seats.has(seat) ||
        !Array.isArray(numbers) || numbers.length !== 1) return [];
    const number = numbers[0], images = groups.get(number);
    if (!Number.isInteger(number) || number < 1 || number > 9999 ||
        !Array.isArray(images) || images.length !== 1) return [];
    const img = images[0], w = img?.naturalWidth, h = img?.naturalHeight, src = img?.src;
    if (!Number.isSafeInteger(w) || w < 1 || !Number.isSafeInteger(h) || h < 1 ||
        img.complete === false || typeof src !== 'string' || !src) return [];
    // 가로를 줄이거나 늘리지 않은 경우에는 396px가 정확히 72mm가 되도록 세로도 직접 환산한다.
    const size = baseWidth(w), tall = size === naturalSize(w) ? naturalSize(h) : size * h / w;
    seats.add(seat);
    items.push({ seat, number, src, size, tall });
    tallest = Math.max(tallest, tall);
  }
  const needed = margin * 2 + header + tallest;
  if (needed > H / 2) return [];
  const slots = items.length >= 3 && needed <= H / 3 ? 3 : 2;
  if (measure) return Array(Math.ceil(items.length / slots)).fill(null);

  const pages = [], height = H / slots;
  const local = mm => 100 * mm / height + '%';
  for (const [i, { seat, number, src, size, tall }] of items.entries()) {
    const slot = i % slots;
    if (!slot) {
      const page = element('div', 'clip-print-page clip-strip-page');
      page.style.setProperty('--clip-inset', x(margin));
      pages.push(page);
    }
    const strip = element('div', slot === slots - 1 ? 'clip-strip clip-strip-last' : 'clip-strip');
    strip.dataset.seat = String(seat);
    Object.assign(strip.style, { position:'absolute', left:'0', right:'0', top:y(slot * height),
      height:y(height), overflow:'hidden' });
    const head = element('div', 'clip-strip-head');
    Object.assign(head.style, { position:'absolute', left:'var(--clip-inset)', right:'var(--clip-inset)',
      top:local(margin), height:local(header) });
    head.append(element('span', 'clip-print-seat', '배부 번호 ' + seat), element('b', '', '원문 ' + number + '번'),
      element('span', 'clip-print-answer', '답'));
    const crop = element('div', 'clip-print-crop');
    Object.assign(crop.style, { left:x(margin), top:local(margin + header), width:x(size), height:local(tall) });
    const copy = new Image();
    copy.alt = '원문 ' + number + '번';
    copy.src = src;
    Object.assign(copy.style, { top:'0%', height:'100%' });
    crop.append(copy);
    strip.append(head, crop);
    pages.at(-1).append(strip);
  }
  return pages;
}
