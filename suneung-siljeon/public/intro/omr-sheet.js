// 연습용 답안지의 문항 배열과 그림(SVG). 화면이 없어도 돌아서 테스트가 그대로 부릅니다.
// 문항 수·단답형 번호·선택과목은 앱의 시험 자료에서 가져옵니다. 모양은 수능실전이 따로 만든 연습 양식입니다.
import { subjectSpec } from '../js/domain/data.js';

export const YEARS = { y28: '2028학년도', y27: '2027학년도까지' };
const KEYS = { y28: ['kor', 'math', 'eng', 'hist', 'tam1', 'tam2', 'lang2'], y27: ['kor', 'math', 'eng', 'hist', 'tam1', 'lang2'] };
export const LISTEN = 17; // 영어 듣기 마지막 문항
export const MAX_COPIES = 10;
export const NOTICE = '수능실전 · 연습용, 실제 시험 답안지가 아닙니다';

// 과목 하나의 배열. 없는 과목이면 undefined입니다.
export function sheetSpec(year, key) {
  if (!Object.hasOwn(KEYS, year) || !KEYS[year].includes(key)) return undefined;
  const s = subjectSpec(year, key, 'sample28'), short = s.short || [], from = s.choiceFrom || Infinity;
  const marks = Array.from({ length: s.q }, (_, i) => i + 1).filter(n => !short.includes(n));
  return { year, key, name: s.tamgu ? '탐구' : s.name, period: s.period, q: s.q, min: s.min, marks, short, choices: s.choices || [], from,
    form: ['kor', 'math', 'eng', 'hist'].includes(key), pair: !!s.tamgu, pickName: key === 'lang2' }; // pair: 한 장에 두 과목 답란(2027까지의 탐구)
}
export const sheetSpecs = year => (KEYS[year] || []).map(k => sheetSpec(year, k));

// 고른 과목을 시험 순서대로, 과목마다 같은 장수씩 이어 놓습니다.
export function sheetPages({ year, keys, copies }) {
  const n = Math.min(MAX_COPIES, Math.max(1, Math.round(+copies) || 1));
  return sheetSpecs(year).filter(s => keys.includes(s.key)).flatMap(s => Array(n).fill(s));
}

// ───── 그리기: 단위는 mm. A4 가로에서 여백 8mm를 뺀 281 × 194 안에 들어갑니다 ─────
export const W = 281, H = 192;
const ONES = '한 자리 답은 일의 자리에 칠합니다. 십의 자리에 0을 함께 칠해도 같은 답입니다.';
// 인쇄된 숫자는 앱 답안지와 같습니다(exam/candidate.js의 ID_DIGITS, exam/omr.js의 단답형). 백의 자리에는 0이 없습니다.
export const ID_PRINT = ['123456789', '0123456789', '012345', '0123456789', '0123456789', '0123456789', '012', '0123456789'];
const RED = '#c8394b', PALE = '#fdf0f1', INK = '#232a40', LEFT = 60, X = 66;
const r1 = n => Math.round(n * 100) / 100;
const text = (x, y, s, size, more = '') => `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}"${more}>${s}</text>`;
const mid = ' text-anchor="middle"', bold = ' font-weight="700"', ink = ` fill="${INK}"`;

function board() {
  let ovals = '', digits = '', lines = '', thick = '', fills = '', labels = '';
  const p = {
    // 칸은 한 줄로 이어 그려 여러 장을 인쇄해도 가볍습니다. 숫자는 x 좌표를 글자마다 줍니다.
    row(xs, y, chars, rx = 1.75, ry = 2.9) {
      for (const x of xs) ovals += `M${r1(x - rx)} ${r1(y)}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
      if (chars) digits += `<text x="${xs.map(r1).join(' ')}" y="${r1(y + .95)}">${chars}</text>`;
    },
    line(x1, y1, x2, y2, bolder) { const d = `M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}`; if (bolder) thick += d; else lines += d; },
    box(x, y, w, h, bolder) { const d = `M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h)}h${r1(-w)}z`; if (bolder) thick += d; else lines += d; },
    fill(x, y, w, h) { fills += `M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h)}h${r1(-w)}z`; },
    text(...a) { labels += text(...a); },
    out: () => `<path d="${fills}" fill="${PALE}"/><path d="${lines}" fill="none" stroke="${RED}" stroke-width=".2"/><path d="${thick}" fill="none" stroke="${RED}" stroke-width=".45"/>`
      + `<path d="${ovals}" fill="none" stroke="${RED}" stroke-width=".25"/><g fill="${RED}" font-size="2.7"${mid}>${digits}</g><g fill="${RED}">${labels}</g>`,
  };
  return p;
}

// 객관식 한 단. head가 있으면 공통·선택과목 이름을 한 줄 더 얹습니다. 아래 끝 y를 돌려줍니다.
function column(p, qs, x, y, w, pitch, head, last) {
  const top = y + (head ? 6 : 0), num = 9, step = (w - num - 2) / 5, xs = [1, 2, 3, 4, 5].map(k => x + num + 1 + step * (k - .5));
  if (head) { p.fill(x, y, w, 6); p.box(x, y, w, 6); p.text(x + w / 2, y + 4.2, head, 3.1, mid + bold); }
  p.fill(x, top, w, 6.5); p.box(x, top, w, 6.5);
  p.text(x + num / 2, top + 4.4, '문번', 2.8, mid); p.text(x + num + (w - num) / 2, top + 4.4, '답란', 2.8, mid);
  qs.forEach((q, i) => {
    const cy = top + 6.5 + pitch * (i + .5);
    p.text(x + num / 2, cy + 1.25, q, 3.5, mid + bold + ink);
    p.row(xs, cy, '12345');
    if (q === last) p.line(x, cy + pitch / 2, x + w, cy + pitch / 2, true); // 듣기 문항이 끝나는 자리
    else if (q % 5 === 0 && i < qs.length - 1) p.line(x, cy + pitch / 2, x + w, cy + pitch / 2);
  });
  const end = top + 6.5 + pitch * qs.length;
  p.line(x + num, top, x + num, end); p.box(x, y, w, end - y, true);
  return end;
}
// 단답형 한 문항: 백·십·일의 자리마다 0~9
function shortBlock(p, q, x, y, w) {
  const step = (w - 1) / 3, xs = [0, 1, 2].map(k => x + .5 + step * (k + .5)), pitch = 7.7, end = y + 11.5 + pitch * 10;
  p.fill(x, y, w, 6); p.box(x, y, w, 6); p.text(x + w / 2, y + 4.4, `${q}번`, 3.5, mid + bold + ink);
  ['백', '십', '일'].forEach((t, k) => p.text(xs[k], y + 9.9, t, 2.8, mid));
  p.line(x, y + 11.3, x + w, y + 11.3);
  for (let d = 0; d < 10; d++) { const at = d ? xs : xs.slice(1); p.row(at, y + 11.5 + pitch * (d + .5), String(d).repeat(at.length)); }
  p.box(x, y, w, end - y, true);
}
const noteBox = (p, x, y, w, title, rows) => {
  p.box(x, y, w, 10 + rows.length * 5.2);
  p.text(x + 4, y + 6, title, 3.2, bold);
  rows.forEach((t, i) => p.text(x + 4, y + 11.4 + i * 5.2, t, 3, ink));
};

function leftPanel(p, s) {
  const title = `${s.name} 영역`, cell = (y, h, label) => { p.fill(0, y, 14, h); p.box(0, y, LEFT, h); p.line(14, y, 14, y + h); label.forEach((t, i) => p.text(7, y + h / 2 + 1.1 + (i - (label.length - 1) / 2) * 4, t, 2.9, mid)); };
  p.box(0, 0, LEFT, 24, true);
  p.text(4, 6.5, `${s.year === 'y28' ? '2028학년도' : '2027학년도까지'} 연습용 답안지`, 3.1);
  p.text(4, 18.5, `${s.period}교시`, 4.6, bold);
  if (s.key === 'lang2') { p.text(20, 14.4, s.name, 5.2, bold); p.text(20, 20.6, '영역', 5.2, bold); } // 이름이 길어 두 줄로 씁니다
  else p.text(20, 19, title, title.length < 6 ? 8 : title.length < 7 ? 6.6 : 5.7, bold);
  cell(27, 10, ['성명']); cell(39, 13, ['필적', '확인']);
  // 수험번호: 적는 칸 8개와 자리마다 0~9
  p.fill(0, 54, LEFT, 6); p.box(0, 54, LEFT, 6); p.text(LEFT / 2, 58.3, '수험번호', 3.1, mid + bold);
  const xs = Array.from({ length: 8 }, (_, i) => 4.2 + i * 7 + (i > 3 ? 2.6 : 0)), pitch = 7.4;
  xs.forEach(x => p.box(x - 3.1, 61.5, 6.2, 7.5)); p.line(29.1, 65.2, 30.7, 65.2, true);
  for (let d = 0; d < 10; d++) { const at = xs.filter((_, i) => ID_PRINT[i].includes(d)); p.row(at, 71 + pitch * (d + .5), String(d).repeat(at.length)); }
  p.box(0, 54, LEFT, 91.5, true);
  let y = 148;
  const chips = (label, names, size) => {
    cell(y, 9.5, label);
    let x = 15.4; for (const t of names) { p.row([x + 1.75], y + 4.75, ''); p.text(x + 4.1, y + 5.8, t, size, ink); x += 5.9 + (t.replace(' ', '').length + .3) * size; }
    y += 11.5;
  };
  if (s.form) chips(['문형'], ['홀수형', '짝수형'], 3.2);
  if (s.choices.length) chips(['선택', '과목'], s.choices, s.choices.length > 2 ? 2.55 : 3);
  for (const t of s.pair ? ['제1선택', '제2선택'] : s.pickName ? ['선택'] : []) { cell(y, 11, [t, '과목명']); y += 13; }
  ['검은색 컴퓨터용 사인펜으로 칠합니다.', '고칠 때는 흰색 수정테이프를 씁니다.'].forEach((t, i) => p.text(0, y + 4 + i * 4.4, t, 2.8));
  p.text(0, H - 1.2, 'suneungsiljeon.vercel.app/omr.html', 2.7);
}

const chunk = (a, sizes) => { let k = 0; return sizes.map(n => a.slice(k, k += n)).filter(x => x.length); };

export function sheetSVG(s) {
  const p = board(), top = 8, common = s.marks.filter(q => q < s.from), picked = s.marks.filter(q => q >= s.from);
  leftPanel(p, s);
  p.text(W, 4, NOTICE, 3.2, ' text-anchor="end"' + bold);
  if (s.short.length) {
    const cs = s.short.filter(q => q < s.from), ps = s.short.filter(q => q >= s.from);
    if (picked.length) {
      // 2027까지: 앱 답안지처럼 위에 1~15번과 16, 17번, 아래에 18~22번과 선택과목 23~30번
      const w = 19, cw = 46, px = 184, right = [237, 262], sy = 101;
      chunk(common, [10, 5]).forEach((qs, i) => column(p, qs, X + i * (cw + 1), top, cw, 7.6, '공통과목'));
      noteBox(p, 164, top, 68, '단답형 칠하는 법', ['한 자리 답은 일의 자리에 칠합니다.', '십의 자리에 0을 함께 칠해도 같은', '답입니다.', '예: 98은 십의 자리 9, 일의 자리 8']);
      right.forEach((x, i) => shortBlock(p, cs[i], x, top, w));
      p.text(X, sy - 1.4, '공통과목 단답형', 3.2, bold); p.text(right[0], sy - 1.4, '선택과목 단답형', 3.2, bold);
      cs.slice(2).forEach((q, i) => shortBlock(p, q, X + i * 23.7, sy, w));
      column(p, picked, px, sy, 48, 8.4, '선택과목');
      ps.forEach((q, i) => shortBlock(p, q, right[i], sy, w));
    } else {
      // 2028: 위에 객관식, 아래에 단답형
      const w = 22, sy = 98;
      chunk(common, [7, 7, 7]).forEach((qs, i) => column(p, qs, X + i * 77, top, 61, 9.6));
      p.text(X, sy - 5, '단답형', 3.4, bold); p.text(X + 14, sy - 5, ONES, 3, ink);
      cs.forEach((q, i) => shortBlock(p, q, X + i * ((W - X - w) / 8), sy, w));
    }
  } else if (s.pair) {
    // 한 장의 왼쪽이 제1선택, 오른쪽이 제2선택
    ['제1선택', '제2선택'].forEach((t, i) => column(p, s.marks, X + i * 159, top, 56, 8.15, t));
    noteBox(p, X + 64, top, 87, '탐구 두 과목', ['수험표에 적힌 순서대로 제1선택부터 칠합니다.', '제1선택 시간이 끝나면 그 답란은 고치지 않습니다.', '한 과목만 보면 제1선택에 칠합니다.']);
  } else {
    const cw = 56, gap = 23.5, at = i => X + i * (cw + gap), pitch = 8.15;
    const cols = [...chunk(common, [20, 20]), ...(picked.length ? [picked] : chunk(common.slice(40), [20]))];
    const ends = cols.map((qs, i) => column(p, qs, at(i), top, cw, pitch, s.choices.length ? (qs[0] >= s.from ? '선택과목' : '공통과목') : '', s.key === 'eng' ? LISTEN : 0));
    if (s.key === 'eng') noteBox(p, at(2), ends[2] + 8, cw, '듣기', ['1번부터 17번까지 듣기 문항입니다.', '굵은 선 아래부터 읽기 문항입니다.']);
    if (s.key === 'tam1' || s.key === 'tam2') noteBox(p, at(2), top, cw, '탐구 답안지', ['통합사회와 통합과학은 답안지가', '따로 있습니다. 한 장씩 인쇄합니다.']);
    if (s.key === 'lang2') noteBox(p, at(cols.length), top, cw, '제2외국어/한문 답안지', ['아홉 과목에서 고른 한 과목의', '이름을 왼쪽 칸에 적습니다.']);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.3 -.3 ${W + .6} ${H + .6}" role="img" aria-label="${YEARS[s.year]} ${s.name} 연습용 답안지, ${s.pair ? '과목마다 ' : ''}${s.q}문항" font-family="'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif">${p.out()}</svg>`;
}
