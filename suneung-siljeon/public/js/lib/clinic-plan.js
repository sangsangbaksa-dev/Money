// 이름이나 성적은 받지 않는다. 배부 번호와 다시 틀린 원문 번호만 복사해 쓴다.
const ascending = (a, b) => a - b;
const within = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

function field(row, key) {
  const property = Object.getOwnPropertyDescriptor(row, key);
  if (!property?.enumerable || !Object.hasOwn(property, 'value')) throw Error();
  return property.value;
}

function list(input, min, max) {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype || !within(input.length, min, max) ||
      Reflect.ownKeys(input).length !== input.length + 1) throw Error();
  return Array.from({ length:input.length }, (_, i) => field(input, i));
}

function checked(personal) {
  const seats = new Set(), items = new Set();
  try {
    const rows = list(personal, 0, 300).map(row => {
      if (!row || typeof row !== 'object' || Array.isArray(row) || Reflect.ownKeys(row).length !== 2 ||
          ![Object.prototype, null].includes(Object.getPrototypeOf(row))) throw Error();
      const seat = field(row, 'seat');
      if (!within(seat, 1, 5000) || seats.has(seat)) throw Error();
      seats.add(seat);
      const numbers = list(field(row, 'numbers'), 1, 100);
      for (const number of numbers) {
        if (!within(number, 1, 9999)) throw Error();
        items.add(number);
      }
      if (items.size > 100 || new Set(numbers).size !== numbers.length) throw Error();
      return { seat, numbers:numbers.sort(ascending) };
    });
    return rows.sort((a, b) => a.seat - b.seat);
  } catch {
    throw Error('배부 번호와 다시 틀린 문항 번호를 확인해 주세요. 300명, 100문항까지 가능합니다.');
  }
}

// 지금까지 한 문제도 다루지 못한 학생을 우선한다. 동률이면 재오답 인원, 그다음 원문 번호 순이다.
function nextStep(remaining, reached, students) {
  let best;
  for (const [number, seats] of remaining) {
    let added = 0;
    if (reached.size < students) {
      for (const seat of seats) if (!reached.has(seat)) added++;
    }
    if (!best || added > best.added || (added === best.added &&
        (seats.length > best.seats.length || (seats.length === best.seats.length && number < best.number)))) {
      best = { number, seats, added };
    }
  }
  return best;
}

export function planClinic(personal, minutes, per) {
  if (!within(minutes, 5, 60) || !within(per, 2, 10)) {
    throw Error('보강 시간은 5~60분, 한 문항 설명 시간은 2~10분 사이의 정수로 입력해 주세요.');
  }
  const rows = checked(personal), remaining = new Map(), reached = new Set(), steps = [];
  let count = 0, taught = 0;
  for (const { seat, numbers } of rows) {
    count += numbers.length;
    for (const n of numbers) {
      if (!remaining.has(n)) remaining.set(n, []);
      remaining.get(n).push(seat);
    }
  }
  while (remaining.size && (steps.length + 1) * per <= minutes) {
    const step = nextStep(remaining, reached, rows.length);
    steps.push(step);
    remaining.delete(step.number);
    taught += step.seats.length;
    for (const seat of step.seats) reached.add(seat);
  }
  const practice = [];
  for (const row of rows) {
    const numbers = row.numbers.filter(n => remaining.has(n));
    if (numbers.length) practice.push({ seat:row.seat, numbers });
  }
  return { minutes, per, students:rows.length, reached:reached.size, count, taught, steps, practice };
}

// 원문을 먼저 나누고, 그중 과제가 있는 학생만 배부표 한 파일에 100명씩 담는다.
export function clinicGroups(practice) {
  const rows = checked(practice), groups = [];
  const items = [...new Set(rows.flatMap(row => row.numbers))].sort(ascending);
  for (let i = 0; i < items.length; i += 25) {
    const selected = new Set(items.slice(i, i + 25)), recipients = [];
    for (const row of rows) {
      const numbers = row.numbers.filter(n => selected.has(n));
      if (numbers.length) recipients.push({ seat:row.seat, numbers });
    }
    for (let j = 0; j < recipients.length; j += 100) {
      const personal = recipients.slice(j, j + 100);
      // 같은 원문 묶음이어도 이번 100명에게 필요 없는 문항은 편집기에 보내지 않는다.
      const assigned = personal.flatMap(row => row.numbers);
      groups.push({ numbers:[...new Set(assigned)].sort(ascending), personal, count:assigned.length });
    }
  }
  return groups;
}
