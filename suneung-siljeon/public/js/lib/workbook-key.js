// 정답표 한 쪽만 다룬다. 텍스트의 추출 순서나 아직 못 읽은 번호로 답을 밀어 넣지 않는다.
const circles = '①②③④⑤';
export const workbookSubjects = ['국어','수학','영어','한국사','통합사회','통합과학','사회탐구','과학탐구'];

// 자유롭게 적은 수업 이름이나 과목이 없는 표는 학생이 직접 대조한다.
export function wrongKeySubject(label, heading) {
  const name = s => s.normalize('NFKC').replace(/\s+/gu, '').replace(/영역$/, '').replace(/^공통수학$/, '수학');
  const chosen = name(label), found = name(heading);
  return workbookSubjects.includes(chosen) && workbookSubjects.includes(found) && chosen !== found;
}
const unclear = '문항 번호와 정답의 짝을 확인할 수 없습니다. 정답표만 있는 쪽을 고르거나 직접 입력해 주세요.';
const unreadable = '읽을 수 있는 정답표가 없습니다. 글자를 선택할 수 있는 PDF를 고르거나 직접 입력해 주세요.';
const tooLarge = '한 쪽의 글자가 너무 많습니다. 정답표만 있는 쪽을 고르거나 직접 입력해 주세요.';
class KeyIssue extends Error {}
function stop(message = unclear) { throw new KeyIssue(message); }

// 동그라미 번호와 단답 숫자를 구분한다. ⑩·분수 등을 숫자로 바꾸는 일괄 정규화는 피한다.
function clean(s) {
  return s.replace(/[０-９：．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/−/g, '-').replace(/[│|]/g, ' ').replace(/\s+/gu, ' ').trim()
    .replace(/문\s*[항제](?:\s*번\s*호)?|번\s*호/g, '문항')
    .replace(/정\s*답/g, '정답').replace(/배\s*점/g, '배점');
}

// PDF.js 기준선과 위쪽 방향을 문서 좌표로 쓴다. 90° 단위 회전과 뒤집힌 화면 축도 같다.
function pageRows(items) {
  if (!Array.isArray(items) || !items.length) stop(unreadable);
  if (items.length > 8000) stop(tooLarge);
  const parts = [];
  let direction, size = 0;
  for (const item of items) {
    if (typeof item?.str !== 'string') stop(unreadable);
    size += item.str.length;
    if (item.str.length > 4096 || size > 32000) stop(tooLarge);
    const text = item.str.trim();
    if (!text) continue;
    if (item.dir === 'rtl' || item.dir === 'ttb') stop();
    const t = item.transform;
    if (!t || t.length !== 6 || !Array.from(t).every(Number.isFinite)) stop(unreadable);
    const [a, b, c, d, px, py] = t, w = Math.hypot(a, b), h = Math.hypot(c, d);
    if (!(w > 0 && h > 0 && Number.isFinite(w + h))) stop();
    const axes = [a / w, b / w, c / h, d / h];
    if (axes.some(n => Math.abs(n - Math.round(n)) > 0.05)) stop();
    const [ux, uy, vx, vy] = axes.map(Math.round);
    const orientation = [ux, uy, vx, vy].join(',');
    if (ux * vx + uy * vy || (direction && orientation !== direction)) stop();
    direction = orientation;
    const x = px * ux + py * uy, y = px * vx + py * vy;
    const height = item.height ?? h, width = item.width ?? 0;
    if (![height, width, x + width / 2].every(Number.isFinite) || height <= 0 || width < 0) stop();
    parts.push({ text, x, y, height, center: x + width / 2 });
  }
  if (!parts.length) stop(unreadable);
  const rows = [];
  for (const part of parts.sort((u, v) => v.y - u.y)) {
    const row = rows.at(-1), first = row?.[0];
    if (first && first.y - part.y <= Math.min(first.height, part.height) * 0.3) row.push(part);
    else rows.push([part]);
  }
  return rows.map(cells => {
    cells.sort((u, v) => u.x - v.x);
    if (cells.some((cell, i) => i && cell.x === cells[i - 1].x)) stop();
    return { cells, text: clean(cells.map(cell => cell.text).join(' ')) };
  });
}

function tokens(s) {
  return s.replace(/([①-⑤])/g, ' $1 ').trim().split(/\s+/u);
}

// 한 칸씩 분리된 표는 칸 개수가 같아도 한 열씩 어긋나면 거절한다.
function aligned(top, bottom, count, vertical = false) {
  const cells = row => vertical ? row.cells : row.cells.filter(c => !/^(?:문항|정답|배점):?$/.test(clean(c.text)));
  const a = cells(top), b = cells(bottom);
  if (a.length !== count || b.length !== count) return;
  for (let i = 0; i < count; i++) {
    const x = a[i].center;
    const span = count === 1 ? a[i].height * 3 :
      Math.min(x - (a[i - 1]?.center ?? -Infinity), (a[i + 1]?.center ?? Infinity) - x);
    if (Math.abs(x - b[i].center) > span * 0.45) stop();
  }
}

function explicit(text, put) {
  const line = text.replace(/^정답(?:표)?\s*:?\s*/, '')
    .replace(/문항\s*(?=\d{1,3}\s*(?:번\s*)?정답)/g, '').replace(/([①-⑤])(?=\d)/g, '$1 ');
  if (!line) stop();
  const pair = /(\d{1,3})\s*(?:번(?:\s*정답)?\s*[:.)]?|:|\.(?=\s|[①-⑤])|\)|정답\s*:?|(?=[①-⑤]))\s*([①-⑤]|-?\d{1,3})(?:[\s,;]+|$)/gy;
  let pos = 0;
  while (pos < line.length) {
    const m = pair.exec(line);
    if (!m) stop();
    put(m[1], m[2]);
    pos = pair.lastIndex;
  }
}

const score = s => /^[1-9](?:\.\d{1,2})?점?$/.test(s);
// 해설이 이어지는 경우에도 문항·정답 두 줄에서만 값을 얻는다.
// 뒤에 또 다른 표나 명시적 정답이 있거나 해설 번호가 겹치면 한 과목이라고 단정하지 않는다.
function checkNotes(rows, ids) {
  const seen = new Set();
  for (const { text } of rows) {
    const label = text.match(/^(\d{1,3})번\s+/);
    if (label) {
      const n = Number(label[1]);
      if (!ids.has(n) || seen.has(n)) stop();
      seen.add(n);
    }
    if (/^(?:문항|정답|배점)|정답표|[홀짝]수형|영역|과목|^(?:국어|영어|수학|한국사)$/.test(text)) stop();
    if (/^\d{1,3}[.)]\s*[①-⑤\d]|\d{1,3}\s*(?::|번\s*(?:정답|[①-⑤\d])|[①-⑤])/.test(text)) stop();
    if (/^[①-⑤\d\s]+$/.test(text)) stop();
  }
}

function readRows(rows, put, detail) {
  let previous;
  const tableIds = new Set();
  let subject = false, variant = false, notes = false, started = false, lastCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], { text } = row, compact = text.replaceAll(' ', '');
    if (tableIds.size && (/^(?:해설|풀이|문항별해설)$/.test(compact) || (notes && /^\d{1,3}번\s+[가-힣]/.test(text)))) {
      checkNotes(rows.slice(i + (/^\d/.test(text) ? 0 : 1)), tableIds);
      return;
    }
    // 과목·문형을 대조할 때는 연도와 교시 머리말만 분리한다.
    const caption = detail ? compact.replace(/^(?:20\d{2}학년도)?(?:대학수학능력시험|수능)(?:\d{1,2}월모의평가|모의평가|예시문항)?/, '').replace(/^제[1-5]교시/, '') : compact;
    const title = caption.match(/^(?:(공통수학|수학|국어|영어|한국사|통합과학|통합사회|과학탐구|사회탐구)(?:영역)?)?(?:미니모의고사|모의고사)?(?:정답표|정답및배점|정답(?:과|및)해설|정답)?([홀짝]수형|\([홀짝]수형\))?$/);
    if (title) {
      if (started || (title[1] && subject) || (title[2] && variant)) stop();
      if (/정답(?:과|및)해설/.test(compact)) notes = true;
      if (detail && title[1]) detail.subject = title[1];
      if (detail && title[2]) detail.form = title[2].replace(/[()]/g, '');
      if (title[2]) variant = true;
      if (title[1]) subject = true;
      continue;
    }
    started = true;
    if (/^배점/.test(text)) {
      const scores = tokens(text.replace(/^배점\s*:?/, ''));
      if (lastCount !== scores.length || !scores.every(score)) stop();
      if (detail?.point) {
        if (!previous) stop();
        aligned(previous.row, row, lastCount);
        previous.ids.forEach((id, j) => detail.point(id, scores[j]));
      }
      lastCount = 0;
      continue;
    }
    lastCount = 0;
    // 세로 표는 머리글로 정답과 배점의 위치를 정한다. 가로로 나란한 표도 같은 원칙이다.
    if (/^(?:문항(?:정답(?:배점)?|배점정답))+$/.test(compact)) {
      const cols = compact.match(/문항|정답|배점/g);
      let used = false;
      while (i + 1 < rows.length && /^\d/.test(rows[i + 1].text)) {
        const values = tokens(rows[++i].text);
        if (values.length !== cols.length) stop();
        aligned(row, rows[i], cols.length, true);
        let id;
        cols.forEach((col, j) => {
          const value = values[j];
          if (col === '문항') id = value.replace(/번$/, '');
          if (col === '정답') put(id, value);
          if (col === '배점') {
            if (!score(value)) stop();
            detail?.point?.(id, value);
          }
        });
        used = true;
      }
      if (!used) stop();
      continue;
    }
    const labels = tokens(text.replace(/^문항\s*:?/, ''));
    const ids = labels.every(s => /^\d{1,3}번$/.test(s)) ? labels.map(s => s.slice(0, -1)) : labels;
    if (rows[i + 1] && ids.every(id => /^\d{1,3}$/.test(id))) {
      let below = rows[i + 1];
      if (/^배점/.test(below.text)) {
        const scores = tokens(below.text.replace(/^배점\s*:?/, ''));
        if (scores.length !== ids.length || !scores.every(score) || !rows[i + 2]) stop();
        aligned(row, below, ids.length);
        if (detail?.point) ids.forEach((id, j) => detail.point(id, scores[j]));
        i++;
        below = rows[i + 1];
      }
      const values = tokens(below.text.replace(/^정답\s*:?/, ''));
      if (/^정답/.test(below.text) || values.every(s => /^[①-⑤]$/.test(s))) {
        if (values.length !== ids.length) stop();
        aligned(row, below, ids.length);
        ids.forEach((id, j) => put(id, values[j]));
        if (/^문항/.test(text) && /^정답/.test(below.text)) ids.forEach(id => tableIds.add(Number(id)));
        lastCount = ids.length;
        if (detail?.point) previous = {ids, row};
        i++;
        continue;
      }
    }
    explicit(text, put);
  }
}

export function suggestKey(items, questions, { withHeading = false } = {}) {
  try {
    if (!Array.isArray(questions) || !questions.length || questions.length > 250) stop('먼저 문제지를 확인해 주세요.');
    const choices = new Map(), result = new Map();
    for (const q of questions) {
      const count = q?.choices?.length;
      if (!Number.isInteger(q?.n) || q.n < 1 || q.n > 999 || choices.has(q.n) ||
          !Array.isArray(q.choices) || count === 1 || count > 5) stop('문제지의 문항 번호와 보기를 확인해 주세요.');
      choices.set(q.n, count);
    }
    const heading = withHeading ? {subject:'', form:''} : undefined;
    readRows(pageRows(items), (id, value) => {
      if (!/^\d{1,3}$/.test(id)) stop();
      const n = Number(id), count = choices.get(n);
      if (count === undefined) stop('이번 문제지에 없는 번호가 있습니다. 정답표의 쪽을 확인해 주세요.');
      if (result.has(n)) stop('겹치는 문항 번호가 있습니다. 한 과목의 정답표만 골라 주세요.');
      const index = value.length === 1 ? circles.indexOf(value) : -1;
      const answer = index < 0 ? value : String(index + 1);
      if (count ? !/^[1-5]$/.test(answer) || Number(answer) > count :
        index >= 0 || !/^(?:0|-?[1-9]\d{0,2})$/.test(answer)) stop('보기 번호 또는 짧은 정수로 된 정답만 읽을 수 있습니다.');
      result.set(n, answer);
    }, heading);
    if (!result.size) stop(unreadable);
    const text = [...result.keys()].sort((a, b) => a - b).map(n => n + ':' + result.get(n)).join(' ');
    return { text, error: '', ...heading };
  } catch (e) {
    return { text: '', error: e instanceof KeyIssue ? e.message : unclear };
  }
}

// 기기에서 명확하게 짝지어진 번호와 정답만 반환합니다. 문제집의 텍스트 출력을 다시 숫자로 나누지 않습니다.
export function examKeyRows(items) {
  try {
    const answers = new Map(), points = new Map();
    const detail = { subject:'', form:'', point(id, score) {
      if (points.has(+id)) stop('같은 번호에 배점이 두 개 있습니다. 정답표 한 개만 선택하세요.');
      points.set(+id, Number(score.replace(/점$/, '')));
    } };
    readRows(pageRows(items), (id, value) => {
      if (!/^\d{1,3}$/.test(id) || +id < 1) stop();
      const n = +id, circled = value.length === 1 ? circles.indexOf(value) : -1;
      if (answers.has(n)) stop('같은 문항 번호가 두 번 나옵니다. 한 과목과 한 문형만 있는 정답표를 선택하세요.');
      if (circled < 0 && !/^(?:0|[1-9]\d{0,2})$/.test(value)) stop();
      answers.set(n, { n, answer:circled < 0 ? value : String(circled + 1), circled:circled >= 0 });
    }, detail);
    if (!answers.size) stop(unreadable);
    if (points.size && (points.size !== answers.size || [...points.keys()].some(n => !answers.has(n)))) {
      stop('일부 문항의 배점을 읽지 못했습니다. 정답표와 배점을 직접 입력해 주세요.');
    }
    return {
      subject:detail.subject, form:detail.form,
      rows:[...answers.values()].sort((a,b) => a.n-b.n).map(row => ({...row, points:points.get(row.n)}))
    };
  } catch (e) {
    return { error:e instanceof KeyIssue ? e.message : unclear };
  }
}
