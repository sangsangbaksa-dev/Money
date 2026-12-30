// 한 줄이라도 읽을 수 없으면 전체 배부표를 보류한다. 오류에는 원문을 넣지 않는다.
const ascending = (a, b) => a - b;
const divider = /[ ,\t]/;
const contact = /(?:^|[ ,\t])01[016789](?:\d{7,8}|[ ,\t-]\d{3,4}[ ,\t-]\d{4})(?=$|[ ,\t])/;
const circled = ['⓿❶❷❸❹❺❻❼❽❾❿', '⓿➀➁➂➃➄➅➆➇➈➉', '⓿➊➋➌➍➎➏➐➑➒➓', '⓿⓵⓶⓷⓸⓹⓺⓻⓼⓽⓾'];

function normalize(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/[０-９，～－]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[ \u00a0\u3000]+/g, ' ').replace(/^ | $/gm, '')
    .replace(/ ?([,\t]) ?/g, '$1');
}

function value(token) {
  if (/^\d{1,4}$/.test(token)) return Number(token);
  if (token.length !== 1) return NaN;
  if (/^[⓪①-⑳㉑-㉟㊱-㊿]$/u.test(token)) return Number(token.normalize('NFKC'));
  for (const set of circled) if (set.includes(token)) return set.indexOf(token);
  return NaN;
}

function wrongNumbers(body, line) {
  if (body === '-') return [];
  const numbers = new Set();
  const add = n => {
    if (numbers.has(n)) throw Error(line + '행에 중복된 문항이 있습니다. 같은 번호는 한 번만 적으세요.');
    numbers.add(n);
    if (numbers.size > 100) throw Error(line + '행은 100문항씩 나누어 입력해 주세요.');
  };
  for (const token of body.replace(/(\d) ([-~]) (?=\d)/g, '$1$2').split(divider)) {
    if (!token) throw Error(line + '행에 빈칸이 있습니다. 모두 맞혔다면 배부 번호 뒤에 -만 적으세요.');
    const pair = token.split(/[-~]/);
    const first = value(pair[0]), last = value(pair[1] ?? pair[0]);
    if (pair.length > 2 || !first || !last) {
      throw Error(line + '행에 1~9999 사이의 문항 번호를 적으세요. 모두 맞혔다면 -만 적으세요.');
    }
    if (pair.length === 2 && first >= last) throw Error(line + '행의 범위를 5-8처럼 작은 번호부터 적으세요.');
    if (last - first >= 100) throw Error(line + '행은 100문항씩 나누어 입력해 주세요.');
    for (let n = first; n <= last; n++) add(n);
  }
  return [...numbers].sort(ascending);
}

// 31425 또는 3 1 4 2 5 중 한 형식만 허용한다. 비어 있는 셀을 건너뛰면 뒷답이 밀린다.
function choices(body, line) {
  const label = line ? line + '행 답안' : '정답';
  const cells = body.split(divider);
  const digits = cells.length === 1 ? [...body] : cells;
  if (!digits.length || digits.includes('')) {
    throw Error(line ? line + '행에 빈칸이 있습니다. 답을 쓰지 않은 문항은 0으로 적으세요.' : '정답을 빈칸 없이 입력해 주세요.');
  }
  if (digits.length > 100) throw Error(label + '은 100문항까지 입력할 수 있습니다.');
  return digits.map(ch => {
    const n = value(ch);
    if (ch.length !== 1 || !Number.isInteger(n) || n < (line ? 0 : 1) || n > 5) {
      throw Error(line ? line + '행은 한 문항에 1~5 중 하나를 적으세요. 미표시 답은 0입니다.'
        : '정답은 한 문항에 1~5 중 하나씩 적어 주세요.');
    }
    return n;
  });
}

function answerKey(text) {
  const lines = normalize(text).split('\n');
  const first = lines.findIndex(Boolean);
  while (lines.length && !lines.at(-1)) lines.pop();
  return choices(lines.slice(first).join('\t'), 0);
}

export function parsePackets(input) {
  const { mode, text, key } = input ?? {};
  if (mode !== 'wrong' && mode !== 'answers') throw Error('오답 번호 또는 답안 입력을 선택해 주세요.');
  if (typeof text !== 'string') throw Error('학생별로 한 줄씩 입력해 주세요.');
  if (mode === 'answers' && typeof key !== 'string') throw Error('정답을 입력해 주세요.');
  if (text.length + (mode === 'answers' ? key.length : 0) > 64000) {
    throw Error('입력할 자료를 64,000자 이내로 나눠 주세요.');
  }
  const answers = mode === 'answers' ? answerKey(key) : null;
  const rows = [], seats = new Set(), counts = new Map();
  const lines = normalize(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i], line = i + 1;
    if (!row || /^\t+$/.test(row)) continue;
    if (rows.length >= 100) throw Error('한 번에 100명까지 입력할 수 있습니다. 명단을 나눠 주세요.');
    if (contact.test(row)) throw Error(line + '행에서 연락처는 빼 주세요. 답안이라면 문항별로 띄어 적으세요.');
    const cut = row.search(divider);
    if (cut < 0) throw Error(line + '행의 배부 번호 뒤에 공백이나 탭을 넣고 내용을 적으세요.');
    const seat = value(row.slice(0, cut));
    if (!seat || seat > 5000) throw Error(line + '행 첫 칸에 1~5000 사이의 배부 번호만 적으세요.');
    if (seats.has(seat)) throw Error(line + '행의 배부 번호가 중복됩니다. 학생마다 다른 번호를 적으세요.');
    seats.add(seat);
    const body = row.slice(cut + 1);
    let numbers;
    if (answers) {
      const marked = choices(body, line);
      if (marked.length !== answers.length) throw Error(line + '행의 답 개수를 확인하세요. 미표시 답도 0으로 적으세요.');
      numbers = [];
      marked.forEach((n, j) => { if (n !== answers[j]) numbers.push(j + 1); });
    } else numbers = wrongNumbers(body, line);
    rows.push({ seat, numbers });
    for (const n of numbers) counts.set(n, (counts.get(n) ?? 0) + 1);
    if (counts.size > 100) throw Error('서로 다른 문항이 100개를 넘습니다. 문항을 나눠 입력해 주세요.');
  }
  if (!rows.length) throw Error('배부 번호와 내용을 한 줄에 한 명씩 적어 주세요.');
  rows.sort((a, b) => a.seat - b.seat);
  const stats = [...counts.keys()].sort(ascending).map(number => ({ number, count:counts.get(number) }));
  return { rows, stats };
}
