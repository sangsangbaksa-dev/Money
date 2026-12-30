import { parseKey, layoutCheck } from '../domain/answer-key.js';
import { validMark } from '../lib/exam-record.js';
import { examKeyRows } from '../lib/workbook-key.js';

// 학생에게 보인 번호와 점수가 실제 채점표에 들어갈 값과 같을 때만 적용할 수 있습니다.
export function preparePdfKey(items, {spec, other, title, form}) {
  const table = examKeyRows(items);
  if (table.error) return table;
  const {rows, subject} = table;
  const error = message => ({error:message});
  if (subject && subject !== title) return error('이 쪽의 과목은 ' + subject + '입니다. ' + title + ' 정답표를 선택하세요.');
  const mark = Array.isArray(form) && form.length === 1 ? form[0] : null;
  const expected = mark === 1 ? '홀수형' : mark === 2 ? '짝수형' : '';
  if (expected && table.form && expected !== table.form) {
    return error('답안지에 표시한 ' + expected + '과 다른 문형입니다. ' + expected + ' 정답표를 선택하세요.');
  }
  if (rows.some(row => row.n > spec.q)) return error('이 시험에 없는 문항 번호가 있습니다. 과목과 쪽 번호를 확인하세요.');
  if (rows.length < Math.min(6,spec.q)) return error('정답을 충분히 읽지 못했습니다. 표에 직접 입력하거나 다른 쪽을 선택하세요.');
  const acceptable = sp => rows.every(r => validMark(r.answer, sp, r.n) && !(r.circled && sp.short?.includes(r.n)));
  if (!acceptable(spec)) {
    if (other && acceptable(other)) return error('수학 단답형 번호가 현재 답안지와 다릅니다. 문제지 종류와 문항 번호를 확인하세요.');
    return error('답의 범위나 유형이 맞지 않습니다. 문제지와 정답표가 같은 시험인지 확인하세요.');
  }
  const points = rows[0].points != null;
  const text = (points ? '번호 정답 배점\n' : '') +
    rows.map(r => r.n + '번 ' + r.answer + (points ? ' ' + r.points + '점' : '')).join('\n');
  const parsed = parseKey(text,spec);
  if (!parsed.table || parsed.why || parsed.extra || parsed.multi?.length || parsed.over?.length ||
      Object.keys(parsed.key).length !== rows.length || Object.keys(parsed.pts).length !== (points ? rows.length : 0) ||
      rows.some(r => parsed.key[r.n] !== r.answer || parsed.pts[r.n] !== r.points) ||
      (other && layoutCheck(text,spec,other))) {
    return error('번호·정답·배점의 위치를 확실히 구분할 수 없습니다. 표에 직접 입력해 주세요.');
  }
  const total = points && rows.reduce((sum,r) => sum + Math.round(r.points*100),0)/100;
  const missing = Array.from({length:spec.q},(_,i)=>i+1).filter(n => !parsed.key[n]);
  return {rows, subject, form:table.form, expected, points, total, missing, text};
}
