// 정답은 원문 번호 전체의 오름차순, 학생 답안은 각자 받은 원문 번호의 오름차순이다.
const integer = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
const bySeat = (a, b) => a.seat - b.seat;
const divider = /[ ,\t]/;
const circles = ['⓿❶❷❸❹❺❻❼❽❾❿', '⓿➀➁➂➃➄➅➆➇➈➉', '⓿➊➋➌➍➎➏➐➑➒➓', '⓿⓵⓶⓷⓸⓹⓺⓻⓼⓽⓾'];
const contact = /(?:^|[ ,\t])01[016789](?:\d{7,8}|[ ,\t-]\d{3,4}[ ,\t-]\d{4})(?=$|[ ,\t])/;
const noContact = '연락처는 빼 주세요. 실제 답이라면 학생별 답안 칸에 한 자리씩 띄어 적으세요.';

function fail(reason, { seat, line, key } = {}) {
  const error = new Error((line ? line + '행 ' : '') + reason);
  if (key) error.key = true;
  if (integer(seat, 5000)) error.seat = seat;
  throw error;
}

function pair(row, field) {
  return row && typeof row === 'object' && !Array.isArray(row) && Reflect.ownKeys(row).length === 2 &&
    Object.hasOwn(row, 'seat') && Object.hasOwn(row, field);
}

function list(value, max) {
  return Array.isArray(value) && value.length <= max && Reflect.ownKeys(value).length === value.length + 1;
}

function assignment(personal) {
  const invalid = '배부 번호와 문항이 맞는지 확인한 뒤 배부표를 다시 열어 주세요.';
  if (!list(personal, 100) || !personal.length) fail(invalid);
  const seats = new Map(), all = new Set();
  for (const row of personal) {
    if (!pair(row, 'numbers')) fail(invalid, { seat:row?.seat });
    const { seat, numbers } = row;
    if (!integer(seat, 5000) || seats.has(seat) || !list(numbers, 25) || !numbers.length) {
      fail(invalid, { seat });
    }
    for (const [i, n] of numbers.entries()) {
      if (!integer(n, 9999) || (i && n <= numbers[i - 1])) fail(invalid, { seat });
      all.add(n);
    }
    if (all.size > 25) fail(invalid, { seat });
    seats.set(seat, numbers);
  }
  return { seats, items:[...all].sort((a, b) => a - b) };
}

export function orderedItems(personal) {
  return assignment(personal).items;
}

// 탭이나 쉼표로 구분된 빈칸은 지우지 않는다. 중간의 답이 한 칸씩 밀리는 것을 막는다.
function normalize(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/[０-９，－]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[ \u00a0\u3000]+/g, ' ').replace(/^ | $/gm, '').replace(/ ?([,\t]) ?/g, '$1');
}

function value(token) {
  if (/^\d{1,4}$/.test(token)) return Number(token);
  if (token.length !== 1) return NaN;
  if (/^[⓪①-⑳㉑-㉟㊱-㊿]$/u.test(token)) return Number(token.normalize('NFKC'));
  for (const set of circles) if (set.includes(token)) return set.indexOf(token);
  return NaN;
}

function validateSeat(seats, seen, context) {
  if (!seats.has(context.seat)) fail('불러온 배부표의 배부 번호를 사용해 주세요.', context);
  if (seen.has(context.seat)) fail('배부 번호가 중복됩니다. 한 명당 한 줄만 입력해 주세요.', context);
  seen.add(context.seat);
  return seats.get(context.seat);
}

function marks(raw, count, context) {
  const { key, line } = context;
  const label = key ? '정답' : '답안';
  if (typeof raw !== 'string' || raw.length > 512) fail(label + '은 한 문항에 한 자리씩 입력해 주세요.', context);
  const input = normalize(raw);
  if (input === '' && !key && !line) return '';
  if (!key && contact.test(input)) fail(noContact, context);
  const cells = input.split(divider);
  const tokens = cells.length === 1 ? [...input] : cells;
  if (!tokens.length || tokens.includes('')) {
    fail(key ? '정답을 빈칸 없이 입력해 주세요.' : '답안에 빈칸이 있습니다. 답을 쓰지 않은 문항은 0으로 적으세요.', context);
  }
  if (tokens.length !== count) fail(label + '을 원문 번호 순서대로 ' + count + '개 입력해 주세요.', context);
  const answer = tokens.map(token => {
    const n = value(token);
    if (token.length === 1 && n >= (key ? 1 : 0) && n <= 5) return String(n);
    fail(key ? '정답은 한 문항에 1~5 중 하나씩 적으세요.' : '답안은 0~5 중 하나씩 적으세요. 미표시는 0입니다.', context);
  }).join('');
  // 붙여넣기는 구분자를 뺀 문자열로 옮긴다. 옮긴 다음에야 채점이 막히지 않게 미리 확인한다.
  if ((line || cells.length === 1) && contact.test(answer)) fail(noContact, context);
  return answer;
}

export function parseReturnPaste(personal, text) {
  const { seats } = assignment(personal), seen = new Set(), entries = [];
  if (typeof text !== 'string' || text.length > 64000) fail('붙여넣을 답안을 64,000자 이내로 나눠 주세요.');
  for (const [i, row] of normalize(text).split('\n').entries()) {
    if (!row || /^\t+$/.test(row)) continue;
    if (entries.length >= 100) fail('한 번에 100명까지만 입력해 주세요.', {line:i+1});
    const cut = row.search(divider), first = cut < 0 ? row : row.slice(0, cut);
    const seat = value(first);
    const context = { seat, line:i+1 };
    if (cut < 0 || !integer(seat, 5000)) fail('첫 칸에 배부 번호를 적고 한 칸 띄어 답안을 입력하세요.', context);
    if (contact.test(row)) fail(noContact, context);
    const assigned = validateSeat(seats, seen, context);
    entries.push({ seat, answer:marks(row.slice(cut + 1), assigned.length, context) });
  }
  if (!entries.length) fail('배부 번호와 답안을 한 줄에 한 명씩 입력해 주세요.');
  return entries.sort(bySeat);
}

export function gradeReturn(personal, key, entries) {
  const { seats, items } = assignment(personal), seen = new Set(), rows = [];
  const answers = marks(key, items.length, { key:true });
  const correct = new Map(items.map((n, i) => [n, answers[i]]));
  if (!list(entries, 100)) fail('답안은 한 번에 100명까지 입력할 수 있습니다.');
  for (const entry of entries) {
    const seat = entry?.seat;
    if (!pair(entry, 'answer')) fail('배부 번호와 답안만 입력해 주세요.', { seat });
    const assigned = validateSeat(seats, seen, { seat });
    const answer = marks(entry.answer, assigned.length, { seat });
    // 전체 미입력은 미확인이다. 0을 적은 문항은 답을 쓰지 않았으므로 다시 푼다.
    if (answer) rows.push({ seat, numbers:assigned.filter((n, i) => answer[i] !== correct.get(n)) });
  }
  if (!rows.length) fail('한 명 이상의 답안을 입력해 주세요.');
  return rows.sort(bySeat);
}
