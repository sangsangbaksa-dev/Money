// 시험 시계의 답안 대조 전용이다. 원점수, 등급, 회원 기록을 만들지 않는다.
const circles = ['⓪①②③④⑤', '⓿❶❷❸❹❺', '⓿➀➁➂➃➄➅', '⓿➊➋➌➍➎', '⓿⓵⓶⓷⓸⓹'];

function fail(field, message) {
  const error = new Error((field === 'key' ? '정답표' : '내 답') + message);
  error.field = field;
  throw error;
}

function choice(token) {
  if (token.length !== 1) return '';
  if (/^[0-5]$/.test(token)) return token;
  for (const set of circles) if (set.includes(token)) return String(set.indexOf(token));
  return '';
}

function mark(token, number, short, field) {
  const mine = field === 'mine';
  if (mine && token === '-') return '';
  if (short) {
    if (/^\d{1,3}$/.test(token)) return String(Number(token));
    fail(field, ' ' + number + '번은 단답형입니다. 0~999 사이의 정수를 적으세요.' + (mine ? ' 비웠다면 ‘-’를 쓰세요.' : ''));
  }
  const value = choice(token);
  if (mine && value === '0') return '';
  if (value && value !== '0') return value;
  fail(field, ' ' + number + '번은 1~5 중 하나를 적으세요.' + (mine ? ' 비웠다면 ‘-’를 쓰세요.' : ''));
}

function read(text, field, q, shorts) {
  if (typeof text !== 'string' || text.length > 4096) fail(field, '에 ' + q + '문항의 답만 입력해 주세요.');
  // 엑셀에서 복사할 때 붙는 마지막 개행 하나만 뺀다. 빈 셀을 지우면 뒤의 답까지 밀린다.
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/[０-９，－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[ \u00a0\u3000]+/g, ' ').replace(/^ | $/gm, '')
    .replace(/ ?([,\t]) ?/g, '$1').replace(/\n$/, '');
  if (!normalized) fail(field, '에 ' + q + '개를 입력해 주세요.');
  const cells = normalized.split(/[ ,\t\n]/);
  if (cells.includes('')) {
    fail(field, '에 빈칸이 있습니다. ' + q + '개를 빠짐없이 적으세요.' + (field === 'mine' ? ' 비웠다면 ‘-’를 쓰세요.' : ''));
  }
  let tokens = cells;
  if (!shorts.size) {
    if (cells.length === 1 || cells.every(c => c.length === 5)) tokens = [...cells.join('')];
    else if (cells.some(c => c.length !== 1)) {
      fail(field, '에 ' + q + '개를 한 자리씩 또는 5개씩 묶어 입력해 주세요.');
    }
  }
  if (tokens.length !== q) {
    fail(field, '에 ' + q + '개가 필요합니다. 현재 ' + tokens.length + '개입니다.' +
      (shorts.size ? ' 수학은 문항마다 띄어 쓰세요.' : ''));
  }
  return tokens.map((token, i) => mark(token, i + 1, shorts.has(i + 1), field));
}

export function comparePaper(spec, keyText, mineText) {
  const { q, short = [] } = spec ?? {};
  if (!Number.isInteger(q) || q < 1 || q > 45 || !Array.isArray(short) || short.length > q ||
      ![...short].every((n, i) => Number.isInteger(n) && n > (short[i - 1] ?? 0) && n <= q)) {
    fail('key', '에 맞는 시험 과목을 다시 선택해 주세요.');
  }
  const shorts = new Set(short);
  const key = read(keyText, 'key', q, shorts);
  const mine = read(mineText, 'mine', q, shorts);
  const wrong = [];
  const rows = key.map((correct, i) => {
    const number = i + 1, answer = mine[i];
    if (answer !== correct) wrong.push(number);
    return { number, correct, answer };
  });
  return { rows, wrong };
}
