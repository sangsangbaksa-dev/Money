// 보강 순서표는 배부 번호와 원문 번호로만 대조합니다. 교사용 화면과 인쇄 창은 호출한 쪽에서 관리합니다.
const between = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const invalid = () => new Error('보강 시간과 배부 번호를 다시 확인해 주세요.');

function list(value, min, max) {
  if (!Array.isArray(value) || !between(value.length, min, max) ||
      Reflect.ownKeys(value).length !== value.length + 1) throw invalid();
  return Array.from({ length:value.length }, (_, i) => {
    const item = Object.getOwnPropertyDescriptor(value, i);
    if (!item?.enumerable || !Object.hasOwn(item, 'value')) throw invalid();
    return item.value;
  });
}

function fields(value, keys) {
  if (!value || typeof value !== 'object' || Reflect.ownKeys(value).length !== keys.length ||
      !keys.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) || {}, 'value'))) throw invalid();
}

// 중복 행이나 잘못 섞인 과제는 일부만 출력하지 않고, 인쇄 전 요약 인원과 문항 수까지 대조합니다.
function checked(plan) {
  fields(plan, ['minutes', 'per', 'students', 'reached', 'count', 'taught', 'steps', 'practice']);
  const { minutes, per, students, reached, count, taught } = plan;
  if (!between(minutes, 5, 60) || !between(per, 2, 10)) throw invalid();
  const people = new Set(), lessons = new Set(), remaining = new Set();
  let covered = 0, tasks = 0, lastSeat = 0;
  const steps = list(plan.steps, 0, Math.floor(minutes / per)).map(step => {
    fields(step, ['number', 'seats', 'added']);
    const { number, added } = step, before = people.size;
    if (!between(number, 1, 9999) || lessons.has(number)) throw invalid();
    lessons.add(number);
    const seats = list(step.seats, 1, 300);
    for (const [i, seat] of seats.entries()) {
      if (!between(seat, 1, 5000) || i && seats[i - 1] >= seat) throw invalid();
      people.add(seat);
    }
    if (people.size - before !== added) throw invalid();
    covered += seats.length;
    return { number, seats };
  });
  if (people.size !== reached || covered !== taught) throw invalid();
  const practice = list(plan.practice, 0, 300).map(row => {
    fields(row, ['seat', 'numbers']);
    const { seat } = row, numbers = list(row.numbers, 1, 100);
    if (!between(seat, lastSeat + 1, 5000)) throw invalid();
    lastSeat = seat;
    people.add(seat);
    for (const [i, n] of numbers.entries()) {
      if (!between(n, 1, 9999) || i && numbers[i - 1] >= n || lessons.has(n)) throw invalid();
      remaining.add(n);
    }
    tasks += numbers.length;
    return { seat, numbers };
  });
  if (people.size > 300 || people.size !== students || covered + tasks !== count ||
      lessons.size + remaining.size > 100 || practice.length && (steps.length + 1) * per <= minutes) throw invalid();
  return { minutes, per, students, reached, steps, practice };
}

function teaching(steps, per) {
  if (!steps.length) return '<p>한 문제를 설명할 시간이 부족해 모든 문항을 개별 연습에 담았습니다.</p>';
  return `<table class="clinic-steps">
    <colgroup><col><col><col><col></colgroup>
    <thead><tr><th>진행 시간</th><th>원문</th><th>다시 틀린 학생의 배부 번호</th><th>확인</th></tr></thead>
    <tbody>${steps.map(({ number, seats }, i) => `<tr>
      <td>${i * per}~${(i + 1) * per}분</td><th scope="row" data-clinic-number="${number}">${number}번</th>
      <td>${seats.join(', ')}</td><td><i></i></td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function homework(practice) {
  if (!practice.length) return '<p><b>개별 연습</b>으로 남길 문항은 없습니다.</p>';
  return `<table class="clinic-practice">
    <colgroup><col><col><col></colgroup>
    <thead><tr><th colspan="3"><strong>개별 연습</strong>수업에서 다루지 않은 문제 · ${practice.length}명</th></tr>
      <tr><th>배부 번호</th><th>원문 번호</th><th>확인</th></tr></thead>
    <tbody>${practice.map(({ seat, numbers }) => `<tr>
      <th scope="row" data-clinic-seat="${seat}">${seat}번</th>
      <td>${numbers.join(', ')}</td><td><i></i></td>
    </tr>`).join('')}</tbody>
  </table>`;
}

export function renderClinicSheet(host, plan) {
  if (host?.id !== 'clinic-sheet') throw invalid();
  host.replaceChildren();
  const { minutes, per, students, reached, steps, practice } = checked(plan);
  if (!students) return;
  const time = steps.length * per, group = reached === students ? `${students}명 모두` : `${students}명 중 ${reached}명`;
  host.innerHTML = `<div class="clinic-heading"><div><strong>보강 순서표</strong>교사용</div>
      <span>보강 ${minutes}분 · 문항당 ${per}분</span></div>
    ${steps.length ? `<p>${time}분 동안 ${steps.length}문항을 함께 풉니다. ${group}의 오답을 한 문제 이상 다룹니다.</p>` : ''}
    <p>배부 번호는 이번 수업의 배부표와, 원문 번호는 문제지와 대조하세요.</p>
    ${teaching(steps, per)}
    ${homework(practice)}`;
}
