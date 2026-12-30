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

function read(text, field, q, shorts, draft = false) {
  if (typeof text !== 'string' || text.length > 4096) fail(field, '에 ' + q + '문항의 답만 입력해 주세요.');
  // 엑셀에서 복사할 때 붙는 마지막 개행 하나만 뺀다. 빈 셀을 지우면 뒤의 답까지 밀린다.
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/[０-９，－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[ \u00a0\u3000]+/g, ' ').replace(/^ | $/gm, '')
    .replace(/ ?([,\t]) ?/g, '$1').replace(/\n$/, '');
  if (!normalized) {
    if (draft) return [];
    fail(field, '에 ' + q + '개를 입력해 주세요.');
  }
  const cells = normalized.split(/[ ,\t\n]/);
  if (cells.includes('')) {
    if (draft) fail(field, '에 빈칸이 있습니다. ' + (field === 'mine'
      ? '비운 문항은 ‘-’로 표시하고, 불필요한 구분 기호는 지워 주세요.'
      : '빠진 정답을 적거나 불필요한 구분 기호를 지워 주세요.'));
    fail(field, '에 빈칸이 있습니다. ' + q + '개를 빠짐없이 적으세요.' + (field === 'mine' ? ' 비웠다면 ‘-’를 쓰세요.' : ''));
  }
  let tokens = cells;
  if (!shorts.size) {
    // 번호별 입력으로 옮길 때만 마지막 묶음이 덜 찬 상태를 허용한다.
    if (cells.length === 1 || cells.every((c, i) => c.length === 5 ||
      (draft && i === cells.length - 1 && c.length < 5))) tokens = [...cells.join('')];
    else if (cells.some(c => c.length !== 1)) {
      fail(field, '에 ' + q + '개를 한 자리씩 또는 5개씩 묶어 입력해 주세요.');
    }
  }
  if (tokens.length > q || (!draft && tokens.length !== q)) {
    fail(field, '에 ' + q + '개가 필요합니다. 현재 ' + tokens.length + '개입니다.' +
      (shorts.size ? ' 수학은 문항마다 띄어 쓰세요.' : ''));
  }
  return tokens.map((token, i) => {
    const short = shorts.has(i + 1);
    if (draft && shorts.size && !short && /^\d{2,}$/.test(token)) {
      fail(field, ' ' + (i + 1) + '번은 1~5 중 하나를 적으세요. 수학은 문항마다 띄어 쓰세요.');
    }
    return mark(token, i + 1, short, field);
  });
}

function paperSpec(spec, field) {
  if (field !== 'key' && field !== 'mine') fail('key', ' 또는 내 답안을 선택해 주세요.');
  const { q, short = [] } = spec ?? {};
  const invalid = () => fail(field, '에 맞는 시험 과목을 다시 선택해 주세요.');
  if (!Number.isInteger(q) || q < 1 || q > 45 || !Array.isArray(short) || short.length > q) invalid();
  const shorts = new Set();
  let last = 0;
  for (let i = 0; i < short.length; i++) {
    const n = Object.hasOwn(short, i) ? short[i] : undefined;
    if (!Number.isInteger(n) || n <= last || n > q) invalid();
    shorts.add(n);
    last = n;
  }
  return { q, shorts };
}

export function paperDraft(spec, field, text) {
  const { q, shorts } = paperSpec(spec, field);
  const answers = read(text, field, q, shorts, true);
  // 명시적으로 비워 둔 답('')과 아직 옮겨 적지 않은 문항(null)을 구별한다.
  while (answers.length < q) answers.push(null);
  return answers;
}

export function paperText(spec, field, answers) {
  const { q, shorts } = paperSpec(spec, field);
  if (!Array.isArray(answers) || answers.length !== q) fail(field, '에 ' + q + '개를 입력해 주세요.');
  const tokens = [];
  for (let i = 0; i < q; i++) {
    const number = i + 1, answer = Object.hasOwn(answers, i) ? answers[i] : undefined;
    if (typeof answer !== 'string') fail(field, ' ' + number + '번을 입력해 주세요.');
    if (field === 'mine' && answer === '') {
      tokens.push(shorts.size ? '-' : '0');
    } else {
      // 편집기에서는 원문 기호 대신 숫자 문자열만 받는다. 단답의 0도 정답일 수 있다.
      if (mark(answer, number, shorts.has(number), field) !== answer) fail(field, ' ' + number + '번을 확인해 주세요.');
      tokens.push(answer);
    }
  }
  if (shorts.size || q % 5) return tokens.join(' ');
  return tokens.join('').match(/.{5}/g).join(' ');
}

export function comparePaper(spec, keyText, mineText) {
  const { q, shorts } = paperSpec(spec, 'key');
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
