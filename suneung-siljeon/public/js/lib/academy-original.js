// 비교에 쓰는 문항 번호는 교사가 건넨 번호표로만 정합니다. 같은 정답·배점·유형으로 원문을 추정하지 않습니다.
import { canCompare } from './academy-followup.js';

const choice = (v, k) => (typeof v === 'number' || typeof v === 'string') && /^[0-5]$/.test(v) && +v <= k ? +v : null;
const belongs = (r, exam) => (r.org_id == null || r.org_id === exam.org_id) &&
  (r.class_id == null || r.class_id === exam.class_id);
const shape = x => Number.isInteger(+x.n) && +x.n >= 1 && +x.n <= 100 && [4, 5].includes(+x.choices) &&
  Array.isArray(x.answers) && Array.isArray(x.points) && (x.tags == null || Array.isArray(x.tags));

export function originalPairError(first, next) {
  if (!first?.org_id || !canCompare(first, next)) return '같은 반과 과목의 시험을 날짜 순서대로 골라 주세요.';
  if (!shape(first) || !shape(next)) return '두 시험에 문항별 정답과 배점이 있는지 확인해 주세요.';
  if (+first.choices !== +next.choices) return '두 시험의 보기 수가 달라 원문을 대조할 수 없습니다.';
  if (+first.n < +next.n) return '재시험 문항이 더 많습니다. 기준 시험과 다음 시험의 순서를 확인해 주세요.';
  return '';
}

export function originalMap(first, next, raw, options = {}) {
  const error = originalPairError(first, next);
  if (error) return { error };
  const text = raw.trim();
  if (text.length > 650 || /[\r\n]/.test(text)) return { error: '원문 번호만 재시험 순서대로 한 줄에 입력해 주세요.' };
  const code = /^M1\s+([A-Z]{4}-[A-Z]{4})\s+(.+)$/i.exec(text);
  // 교사용 대조 한 줄은 저장 시점의 오름차순을 따릅니다. 직접 입력만 재시험 순서를 허용합니다.
  const reordered = !code && options?.reordered === true;
  if (!code && /[a-z]/i.test(text)) return { error: '교사용 대조 한 줄을 빠짐없이 복사해 주세요.' };
  const numbers = code ? code[2] : text;
  if (!/^\d{1,3}(?:(?:\s*,\s*|\s+)\d{1,3})*$/.test(numbers))
    return { error: '원문 번호를 쉼표나 띄어쓰기로 나눠 주세요. 예를 들어 2, 7, 11처럼 입력합니다.' };
  const map = numbers.split(/[,\s]+/).map(Number);
  if (map.length !== +next.n) return { error: `재시험은 ${next.n}문항입니다. 입력한 원문 번호는 ${map.length}개입니다.` };
  const pairs = [], seen = new Set();
  for (let i = 0; i < map.length; i++) {
    const q = map[i], j = q - 1;
    const fail = reason => ({ error: `재시험 ${i + 1}번 · 원문 ${q}번 — ${reason}` });
    if (q < 1 || q > +first.n) return fail(`원문은 1번부터 ${first.n}번까지입니다.`);
    if (seen.has(q)) return fail('같은 원문 번호를 두 번 쓸 수 없습니다.');
    if (!reordered && i && q < map[i - 1]) return fail(code
      ? '저장한 교사용 대조 한 줄을 순서대로 붙여 넣어 주세요.'
      : '작은 번호부터 적거나 문항 순서를 바꿔 출제했는지 확인해 주세요.');
    seen.add(q);
    const answer = choice(first.answers[j], first.choices), points = first.points[j], tag = first.tags?.[j] ?? '';
    if (!answer || answer !== choice(next.answers[i], next.choices)) return fail('정답이 비어 있거나 다릅니다.');
    if (!Number.isFinite(points) || points <= 0 || points !== next.points[i]) return fail('배점이 없거나 다릅니다.');
    if (typeof tag !== 'string' || tag !== (next.tags?.[i] ?? '')) return fail('문항 유형이 다릅니다.');
    pairs.push({ q, no: i + 1, answer, points, tag });
  }
  return { pairs, mark: code?.[1].toUpperCase() || '' };
}

// 대조용 기호만 교사용 한 줄에 표시합니다. 학생 자료와 시험 제목은 사용하지 않습니다.
export function originalKey(first, next, pairs) {
  const exam = x => [x.id, x.exam_date, x.subject, +x.n, +x.choices];
  return ['M1', first.org_id, first.class_id, exam(first), exam(next), pairs.map(p => [p.q, p.answer, p.points, p.tag])];
}

function answersFor(s, exam, results) {
  const row = results?.[exam.id]?.[s.id];
  if (!Array.isArray(row?.answers) || row.roster_id !== s.id || (row.exam_id != null && row.exam_id !== exam.id) ||
    !belongs(s, exam) || !belongs(row, exam)) return null;
  return row.answers;
}

// 제출한 빈칸(0)은 오답이고 저장되지 않은 문항은 확인 불가입니다. 학생당 한 행, 원답과 이름은 돌려주지 않습니다.
export function compareOriginal(st, results, first, next, pairs) {
  const rows = [], counts = new Map();
  for (const s of st) if (s?.id) counts.set(s.id, 1 + (counts.get(s.id) || 0));
  st.forEach((s, i) => {
    const row = { seat: i + 1, repeat: [], fixed: [], newMiss: [], kept: [], missing: [] };
    rows.push(row);
    if (!s?.id || counts.get(s.id) !== 1) { row.missing = pairs; return; }
    const before = answersFor(s, first, results), after = answersFor(s, next, results);
    for (const pair of pairs) {
      const a = choice(before?.[pair.q - 1], first.choices), b = choice(after?.[pair.no - 1], next.choices);
      if (a == null || b == null) row.missing.push(pair);
      else if (a !== pair.answer) (b === pair.answer ? row.fixed : row.repeat).push(pair);
      else (b === pair.answer ? row.kept : row.newMiss).push(pair);
    }
  });
  return rows;
}
