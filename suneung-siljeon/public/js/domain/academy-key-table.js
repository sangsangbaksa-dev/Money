// 교재 표는 문항 번호, 정답, 배점, 유형 순서로 읽습니다. 비어 있는 열도 그대로 둡니다.
import { digitOf, keyText } from './academy-key.js';
import { parsePoints, parseTags, r1, tagsText, TAG_MAX } from './academy.js';

const header = [/^(?:문항|문제)(?:번호)?$|^번호$/, /^(?:정답|답)$/, /^배점$/, /^(?:문항|문제)?유형$/];
const cells = line => line.split('\t').map(v => v.trim());
const label = value => value.replace(/\s+/g, '');
const rowsOf = raw => {
  const lines = raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  while (lines.length > 1 && !lines.at(-1)) lines.pop();
  return lines;
};
const maxSize = 32000;

// 정답 칸에 여러 열을 함께 붙여 넣으면 번호와 배점도 정답으로 읽힙니다.
// 단일 열, 가로 정답, 번호 줄 아래 동그라미 답 줄 등 기존 형식은 그대로 받습니다.
export function looksLikeKeyTable(raw) {
  if (!raw.includes('\t')) return false;
  const rows = rowsOf(raw.slice(0, maxSize)).map(cells), first = rows[0];
  if (first.length >= 3 && first.filter(v => header.some(re => re.test(label(v)))).length >= 2) return true;
  if (raw.length <= maxSize && keyText(raw) !== raw) return false;
  if (rows.length <= 2 && rows.every(r => header.slice(0, 2).some(re => re.test(label(r[0]))))) return false;
  // 숫자 코드로 유형을 붙인 표도 인식하되, 가로로 놓인 문항 번호 줄과 한 줄짜리 답은 보존합니다.
  if (rows.length >= 2 && !first.every((v, i) => +v === i + 1) &&
    rows.every((r, i) => r.length === 4 && +r[0] === i + 1 && /^\d+$/.test(r[3]))) return true;
  return rows.some(row => {
    if (row.length < 3) return false;
    const tag = row[3];
    if (header[1].test(label(row[0]))) return false;
    // 숫자만 가로로 나열한 답과 구분할 수 없는 경우 직접 표 입력란을 선택하게 합니다.
    return row.some(v => /\p{L}/u.test(v) && !/^(?:\d+\s*번|[xX])$/.test(v)) ||
      (row.length >= 4 && (!tag || /^\d+\.\d+$/.test(row[2])));
  });
}

export function parseKeyTable(raw, choices) {
  if (raw.length > maxSize) return { error: '문항 번호부터 유형까지 네 열만 100문항 이내로 복사해 주세요.' };
  const lines = rowsOf(raw), first = cells(lines[0]);
  const hasHeader = first.length === 4 && header.every((re, i) => re.test(label(first[i])));
  const start = hasHeader ? 1 : 0;
  if (!hasHeader && first.filter(v => header.some(re => re.test(label(v)))).length >= 2)
    return { error: '1행 · 머리글은 번호, 정답, 배점, 유형 순서로 넣거나 생략해 주세요.' };
  if (lines.length === start || !raw.trim()) return { error: '표 머리글 아래에 문항을 붙여 넣어 주세요.' };
  if (lines.length - start > 100) return { error: '한 시험에 100문항까지 넣을 수 있습니다.' };
  const rows = [], seen = new Set();
  for (let i = start; i < lines.length; i++) {
    const line = cells(lines[i]), [no, key, score, tag] = line;
    const invalid = message => ({ error: `${i + 1}행 · ${message}` });
    if (line.length !== 4) return invalid('번호, 정답, 배점, 유형 네 열을 탭으로 나눠 주세요.');
    const q = /^(\d{1,3})\s*번?$/.exec(no);
    if (!q) return invalid('첫 열에는 문항 번호를 넣어 주세요.');
    const number = +q[1];
    if (seen.has(number)) return invalid(`${number}번이 두 번 들어 있습니다.`);
    if (number !== rows.length + 1) return invalid(`${rows.length + 1}번이 올 차례입니다. 1번부터 순서대로 붙여 넣어 주세요.`);
    const answer = key.length === 1 ? digitOf(key) : -1;
    if (answer < 1 || answer > choices) return invalid(`정답은 1부터 ${choices}까지 하나만 입력해 주세요.`);
    if (!/^\d+(?:\.\d+)?$/.test(score) || +score <= 0 || !Number.isFinite(+score))
      return invalid('배점은 0보다 큰 숫자로 입력해 주세요.');
    if (tag.length > TAG_MAX || /[:：]/.test(tag))
      return invalid(`유형 이름은 콜론 없이 ${TAG_MAX}자 이내로 적어 주세요.`);
    rows.push({ number, answer, points: +score, tag });
    seen.add(number);
  }
  const n = rows.length, p = rows.map(r => r.points).join(','), tg = tagsText(rows.map(r => r.tag));
  const parsed = parsePoints(p, n), tags = parseTags(tg, n), total = r1(parsed.points.reduce((s, v) => s + v, 0));
  if (!parsed.ok || !Number.isFinite(total) || total <= 0 || rows.some((r, i) => r.points !== parsed.points[i] || r.tag !== tags[i]))
    return { error: '배점과 유형을 그대로 옮길 수 없습니다. 입력한 표를 확인해 주세요.' };
  return { rows, total, values: { n: String(n), a: rows.map(r => r.answer).join(''), p, tg } };
}
