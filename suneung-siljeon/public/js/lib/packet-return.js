// 배부표에는 배부 번호와 원문 번호만 둔다. 확인 결과는 교사가 다시 저장할 때도 포함하지 않는다.
const format = 'suneung-packet-return', version = 1, maxSize = 16 * 1024;
const integer = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
const invalidFile = () => new Error('수능실전에서 저장한 배부표 파일을 다시 선택해 주세요.');
const list = (value, max) => Array.isArray(value) && value.length <= max &&
  Reflect.ownKeys(value).length === value.length + 1;

function checked(input, submitted = false) {
  const rows = [], seats = new Set(), questions = new Set();
  try {
    if (!list(input, 100) || !input.length) throw Error();
    for (const row of input) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || Reflect.ownKeys(row).length !== 2 ||
          !Object.hasOwn(row, 'seat') || !Object.hasOwn(row, 'numbers')) throw Error();
      const { seat, numbers } = row;
      if (!integer(seat, 5000) || seats.has(seat) || !list(numbers, 25) || (!submitted && !numbers.length)) throw Error();
      seats.add(seat);
      const copy = [];
      for (const n of numbers) {
        if (!integer(n, 9999) || n <= (copy.at(-1) ?? 0)) throw Error();
        copy.push(n);
        questions.add(n);
      }
      if (questions.size > 25) throw Error();
      rows.push({ seat, numbers:copy });
    }
  } catch {
    throw new Error(submitted ? '확인한 학생의 배부 번호와 다시 틀린 문항 번호를 확인해 주세요.'
      : '배부 번호와 문항을 확인해 주세요. 100명, 25문항까지 저장할 수 있습니다.');
  }
  return rows.sort((a, b) => a.seat - b.seat);
}

// 파일 손상 확인에만 쓴다. 어느 반에 배부한 자료인지는 교사가 직접 대조한다.
async function encode(personal) {
  const payload = { format, version, personal };
  try {
    const data = new TextEncoder().encode(JSON.stringify(payload));
    const hash = await crypto.subtle.digest('SHA-256', data);
    const checksum = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    return JSON.stringify({ ...payload, checksum });
  } catch {
    throw new Error('이 브라우저에서는 배부표를 확인할 수 없습니다. 다른 브라우저에서 열어 주세요.');
  }
}

export async function makeReturnFile(personal) {
  const text = await encode(checked(personal));
  return new Blob([text], { type:'application/json' });
}

export async function readReturnFile(file) {
  let text, personal;
  try {
    if (!(file instanceof Blob) || !integer(file.size, maxSize)) throw Error();
    text = await file.text();
    const data = JSON.parse(text);
    if (data?.format !== format || data.version !== version || Object.keys(data).length !== 4 ||
        typeof data.checksum !== 'string' || !/^[0-9a-f]{64}$/.test(data.checksum)) throw Error();
    personal = checked(data.personal);
  } catch { throw invalidFile(); }
  // 저장한 형식과 전체를 대조해 중복 키, 덧붙인 정보, 중간에 바뀐 번호를 함께 거부한다.
  if (text.length !== file.size || text !== await encode(personal)) throw invalidFile();
  return personal;
}

// 같은 인원끼리 여러 번 나눠 받아도 묶음을 구분한다. 이름과 반은 파일명에도 넣지 않는다.
function downloadName(size, batch) {
  const end = size + '명.json';
  if (!batch) return '수능실전-배부표-' + end;
  const { index, total } = batch;
  if (!integer(total, 12) || !integer(index, total)) throw Error();
  const order = total > 1 ? String(index).padStart(String(total).length,'0') + '묶음(총' + total + ')-' : '';
  return '수능실전-개별연습-배부표-' + order + end;
}

export async function saveReturnFile(personal, current = () => true, batch) {
  let url, sent = false;
  try {
    if (!current()) return false;
    const snapshot = checked(personal), name = downloadName(snapshot.length, batch);
    const file = await makeReturnFile(snapshot);
    if (!current() || JSON.stringify(checked(personal)) !== JSON.stringify(snapshot)) return false;
    const link = document.createElement('a');
    url = URL.createObjectURL(file);
    link.href = url;
    link.download = name;
    if (!current()) return false;
    link.click();
    sent = true;
    return true;
  } catch {
    throw new Error('배부표를 저장하지 못했습니다. 배부 대상과 문항을 다시 확인해 주세요.');
  } finally {
    // 브라우저가 다운로드를 시작할 시간을 준다. 취소된 파일은 바로 정리한다.
    if (sent) setTimeout(() => URL.revokeObjectURL(url), 30000);
    else if (url) URL.revokeObjectURL(url);
  }
}

export function compareReturn(personal, rows) {
  const assigned = checked(personal), submitted = checked(rows, true);
  const bySeat = new Map(assigned.map(row => [row.seat, row.numbers]));
  const responses = new Map();
  for (const { seat, numbers } of submitted) {
    const given = bySeat.get(seat);
    if (!given) throw new Error('배부표에 없는 학생이 있습니다. 배부 번호를 다시 확인해 주세요.');
    if (numbers.some(n => !given.includes(n))) {
      throw new Error('배부하지 않은 문항이 있습니다. 학생별로 나간 원문 번호를 확인해 주세요.');
    }
    responses.set(seat, numbers);
  }
  const students = [], again = [], totals = new Map();
  for (const { seat, numbers } of assigned) {
    // 빈 배열은 확인한 모든 문제를 맞힌 학생, null은 아직 확인하지 않은 학생이다.
    const wrong = responses.get(seat) ?? null;
    const fixed = wrong === null ? null : numbers.filter(n => !wrong.includes(n));
    students.push({ seat, assigned:numbers, wrong, fixed });
    if (wrong?.length) again.push({ seat, numbers:[...wrong] });
    for (const number of numbers) {
      if (!totals.has(number)) totals.set(number, { number, assigned:0, submitted:0, wrong:0 });
      const total = totals.get(number);
      total.assigned++;
      if (wrong !== null) total.submitted++;
      if (wrong?.includes(number)) total.wrong++;
    }
  }
  const questions = [...totals.values()].sort((a, b) => a.number - b.number);
  return { students, questions, personal:again };
}
