// 한 쪽의 글자 위치로만 원문 범위를 제안합니다. 읽은 내용은 보관하지 않습니다.
const maxItems = 4000, maxChars = 24000, maxChunks = 256;

// getTextContent로 페이지 전체를 모으지 않습니다. 다음 묶음을 기다리는 중에도 취소할 수 있습니다.
async function readWords(page, viewport, stopped) {
  const reader = page.streamTextContent({ disableNormalization: true }).getReader();
  const words = [];
  let items = 0, chars = 0, finished = false, timer;
  try {
    const interrupted = new Promise(resolve => {
      timer = setInterval(() => { if (stopped()) resolve(null); }, 50);
    });
    for (let i = 0; i < maxChunks && !stopped(); i++) {
      const part = await Promise.race([reader.read(), interrupted]);
      if (!part || stopped()) return;
      if (part.done) { finished = true; return words; }
      const chunk = part.value?.items;
      if (!Array.isArray(chunk) || (items += chunk.length) > maxItems) return;
      for (const item of chunk) {
        if (typeof item.str !== 'string') continue;
        if ((chars += item.str.length) > maxChars) return;
        const text = item.str.trim();
        if (!text) continue;
        const word = position(item, text, viewport);
        if (word) words.push(word);
      }
    }
  } finally {
    clearInterval(timer);
    if (!finished) {
      // PDF.js는 사유가 Error여야 워커에도 중단을 전달합니다.
      try { Promise.resolve(reader.cancel(new Error('문항 읽기 중단'))).catch(() => {}); } catch { /* 이미 닫힌 쪽 */ }
    }
    try { reader.releaseLock(); } catch { /* 취소 중인 스트림 */ }
  }
}

// PDF의 왼쪽 아래 기준점을 화면의 왼쪽 위 기준점으로 바꿉니다. 세로쓰기와 기울어진 번호는 제외합니다.
function position(item, text, view) {
  const [a, b, c, d, e, f] = item.transform || [];
  if (![a, b, c, d, e, f, item.width].every(Number.isFinite) || a <= 0 || d <= 0 ||
    Math.abs(b) > .02 * a || Math.abs(c) > .3 * d || item.dir === 'ttb') return;
  const [sx, , , sy, tx, ty] = view.transform;
  const x = sx * e + tx, y = sy * f + ty, h = Math.abs(sy * d), right = x + sx * item.width;
  if (x < 0 || x >= view.width || y < 0 || y > view.height || right <= x || h <= 0 || h > view.height * .1) return;
  return { x, right, y, h, text };
}

function markers(words, width, height, seen, groups) {
  const rows = [];
  for (const word of words.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const last = rows.at(-1);
    if (last && word.y - last[0].y <= .3 * Math.min(word.h, last[0].h)) last.push(word);
    else rows.push([word]);
  }
  const heads = [];
  let repeated = false;
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    // 번호 없는 오른쪽 지문이 왼쪽 문제에 섞이지 않게 합니다. 한 줄에 이어진 보기는 남깁니다.
    const choices = row[0].x < width * .4 && /^[①-⑤]/.test(row[0].text);
    for (let i = 0; i < row.length; i++) {
      const { x, y, h } = row[i], side = x > width * .43;
      if (side && (!i || x - row[i - 1].right > width * .10) && !(choices && /^[①-⑤]/.test(row[i].text)))
        row[i].separate = true;
      if (x > width * .65 || (!side && x > width * .2) || y < height * .045 || y > height * .94 ||
        h < height * .006 || h > height * .04 || !/^[\d\[［(【]/u.test(row[i].text)) continue;
      if (i && (!side || row[i - 1].x > width * .43)) continue;

      // 번호, 마침표, 본문이 서로 다른 PDF 항목으로 나뉘기도 합니다. 붙은 소수점은 띄우지 않습니다.
      let label = row[i].text;
      for (let j = i + 1; j < row.length && label.length < 100; j++) {
        const gap = row[j].x - row[j - 1].right;
        if (gap > h * 3) break;
        label += (gap > h * .14 ? ' ' : '') + row[j].text;
      }
      // 공통 지문이 앞 문항에 딸려 오거나, 다음 쪽에 문제만 따로 나올 수 있다.
      const group = /^[\[［(【]?\s*([1-9]\d{0,3})\s*[-~～∼–—]\s*([1-9]\d{0,3})\s*(?:[\]］)】]|번|다음|아래)/u.exec(label);
      if (group && +group[1] < +group[2]) {
        row[i].shared = true;
        groups.push([+group[1], +group[2]]);
        continue;
      }
      const match = /^([1-9]\d{0,3})[.．](?!\d)\s*(.*)/u.exec(label);
      if (!match) continue;
      // 같은 번호의 본문 한쪽이 추출되지 않은 경우에도 번호를 확정할 수 없습니다.
      if (seen.has(+match[1])) repeated = true;
      seen.add(+match[1]);
      const body = match[2];
      if (/^(?:윗글|(?:위|앞)(?:의)?\s*(?:글|지문|작품|대화|자료|그림|표)|문맥상)/u.test(body)) {
        groups.push([+match[1], +match[1]]);
      }
      if (!/[가-힣A-Za-z]/.test(body) || /^\d+\s*(?:[./-]\s*\d|월\s*\d+일)/.test(body) ||
        /^(?:[①-⑤]|쪽|페이지|정답|해설|선택지|보기|answer\b|page\b|option\b|choice\b)/i.test(body)) continue;
      heads.push({ q: +match[1], x, y, h, side });
    }
  }
  return repeated ? [] : heads;
}

function suggest(words, width, height, stopped, seen, groups) {
  const found = new Map(), heads = markers(words, width, height, seen, groups);
  if (heads.length < 2 || heads.length > 64) return found;
  const left = heads.filter(h => !h.side), right = heads.filter(h => h.side);
  if (!left.length) return found;
  // 두 열의 기준 번호가 겹치거나 순서가 뒤집혀 있으면 읽는 방향을 추측하지 않습니다.
  if (right.length && left.at(-1).q >= right[0].q) return found;
  const split = right.length ? Math.min(...right.map(h => h.x)) - width * .017 : width;
  for (const column of [left, right]) {
    if (column.length < 2 || column.some((a, i) => i && (a.q <= column[i - 1].q ||
      Math.abs(a.x - column[0].x) > width * .028))) continue;
    const x0 = Math.max(0, Math.min(...column.map(h => h.x)) - width * .017);
    const x1 = column === left && right.length ? Math.min(width / 2, split - width * .006) : width * .99;
    for (let i = 0; i + 1 < column.length; i++) {
      if (stopped()) return new Map();
      const a = column[i], b = column[i + 1], gap = b.y - a.y;
      if (b.q !== a.q + 1 || gap < Math.max(height * .04, 3 * Math.max(a.h, b.h)) ||
        gap > height * .68 || Math.max(a.h, b.h) > Math.min(a.h, b.h) * 1.4) continue;
      const top = a.y - 1.35 * a.h, limit = b.y - 1.45 * b.h;
      const part = words.filter(w => w.x >= x0 && w.x < x1 && w.y >= a.y - .35 * a.h && w.y < b.y - .45 * b.h);
      // 열 사이에 본문이 걸치거나 인접한 행과 겹치는 범위는 확정하지 않습니다.
      if (!part.length || part.some(w => w.shared || w.right > x1 || w.y + .35 * w.h > limit || (!right.length && w.separate)) ||
        (column === left && right.length && words.some(w => w.x >= x1 && w.x < split && w.y >= top && w.y <= limit)) ||
        words.some(w => (w.x < x0 && w.right > x0 && w.y >= top && w.y <= limit) ||
          (w.x >= x0 && w.x < x1 && w.y < a.y - .35 * a.h && w.y + .35 * w.h > top))) continue;
      if (!part.some(w => /[?？①-⑤]|문제|문항|구하|고르|하시오|question\b/i.test(w.text)) &&
        !part.some(w => w.y > a.y + .65 * a.h && /[가-힣A-Za-z]/.test(w.text))) continue;
      const last = Math.max(...part.map(w => w.y + .6 * w.h));
      const bottom = Math.min(limit, Math.max(last, b.y - 2.5 * b.h));
      if (top >= 0 && bottom > top && x1 > x0) found.set(a.q, {
        left: x0 / width, top: top / height, right: x1 / width, bottom: bottom / height,
      });
    }
  }
  return found;
}

// 여러 문제를 찾을 때는 범위를 정하지 못한 번호도 중복 판정에 쓴다. 본문은 넘기지 않는다.
export async function questionIndex(page, cancelled = () => false) {
  const end = Date.now() + 1800;
  const stopped = () => {
    try { return Date.now() > end || !!cancelled(); } catch { return true; }
  };
  try {
    if (stopped() || page.rotate) return;
    const view = page.getViewport({ scale: 1 });
    const { width, height, transform: t } = view;
    if (view.rotation || ![width, height].every(n => Number.isFinite(n) && n >= 60 && n <= 5000) ||
      !t || t.length !== 6 || !t.every(Number.isFinite) || t[0] <= 0 || t[3] >= 0 || t[1] || t[2]) return;
    const words = await readWords(page, view, stopped);
    if (!words || stopped()) return;
    const seen = new Set(), groups = [];
    const rects = suggest(words, width, height, stopped, seen, groups);
    if (stopped() || seen.size > 64 || groups.length > 64) return;
    return { rects, seen, groups };
  } catch { /* 글자 좌표가 없거나 읽기가 중단되면 직접 범위를 지정합니다. */ }
}

export async function locateQuestions(page, cancelled) {
  return (await questionIndex(page, cancelled))?.rects ?? new Map();
}
