// 현재 페이지에서 발급한 상태만 이어 쓴다. 지난 회차의 답안을 따로 보관하지 않는다.
const reviews = new WeakSet();
const valid = value => typeof value === 'string' && /^(0|[1-9]\d{0,2})$/.test(value);
const own = (item, key) => Object.getOwnPropertyDescriptor(item, key)?.value;

// 누락된 칸과 명시한 빈칸('')을 구분한다. 입력 객체의 접근자나 문자열 변환은 실행하지 않는다.
function readList(source, size, parse) {
  try {
    if (!Array.isArray(source)) return null;
    const count = own(source, 'length');
    if (!Number.isInteger(count) || count < 1 || count > 45 || (size != null && count !== size)) return null;
    const items = [];
    for (let i = 0; i < count; i++) {
      const item = parse(own(source, i), items[i - 1]);
      if (item == null) return null;
      items.push(item);
    }
    return items;
  } catch {
    return null;
  }
}

function firstRow(row, previous) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const number = own(row, 'number'), correct = own(row, 'correct'), answer = own(row, 'answer');
  if (!Number.isInteger(number) || number <= (previous?.number ?? 0) || number > 45 ||
      !valid(correct) || (answer !== '' && !valid(answer))) return null;
  return Object.freeze({ number, correct, answer, last:answer, solved:answer === correct ? 0 : null });
}

function result(round, rows, wrong) {
  const remaining = Object.freeze(rows.filter(row => row.solved === null).map(row => row.number));
  const state = Object.freeze({ round, rows:Object.freeze(rows), wrong:wrong ?? remaining, remaining });
  reviews.add(state);
  return state;
}

export function startReview(rows) {
  const first = readList(rows, null, firstRow);
  if (!first) throw new Error('문항 번호와 처음 채점한 답안을 확인해 주세요.');
  return result(0, first);
}

export function nextReview(state, answers) {
  if (!reviews.has(state)) throw new Error('처음 채점한 결과에서 다시 시작해 주세요.');
  if (!state.remaining.length) throw new Error('모든 문항을 맞혔습니다.');
  const marks = readList(answers, state.remaining.length, value => (value === '' || valid(value)) ? value : null);
  if (!marks) throw new Error('남은 문항 수와 입력한 답안을 확인해 주세요.');
  const round = state.round + 1;
  let index = 0;
  const rows = state.rows.map(row => {
    if (row.solved !== null) return row;
    const last = marks[index++];
    return Object.freeze({ ...row, last, solved:last === row.correct ? round : null });
  });
  return result(round, rows, state.wrong);
}
