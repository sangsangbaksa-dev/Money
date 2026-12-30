// 배부 번호는 이 반의 명단 순서입니다. 미제출자를 건너뛰어도 뒤 학생의 번호는 그대로 둡니다.
const validId = value => typeof value === 'string' && !!value && value.trim() === value;
const belongs = (row, x) => ['org_id', 'class_id'].every(k => !(k in row) || row[k] === x[k]);
const choice = (v, k) => (typeof v === 'string' || typeof v === 'number') && /^[0-5]$/.test(String(v)) && +v <= k;

function submissions(records, x) {
  // 성적표는 명단 ID를 키로 쓰고 채점 화면은 같은 시험의 행을 배열로 받습니다.
  const keyed = !Array.isArray(records), rows = new Map(), used = new Map();
  for (const [key, row] of Object.entries(records || {})) {
    const id = row?.roster_id;
    if (keyed && id !== key) rows.set(key, null);
    if (!validId(id)) continue;
    const duplicate = row.id != null && used.has(row.id);
    if (duplicate) rows.set(used.get(row.id), null);
    if (row.id != null) used.set(row.id, id);
    if (rows.has(id) || duplicate || keyed && id !== key || !belongs(row, x) ||
        'exam_id' in row && row.exam_id !== x.id || row.id != null && !validId(row.id)) {
      rows.set(id, null);
      continue;
    }
    const a = row.answers;
    // 시험을 줄이면 옛 답안의 뒷부분이 남기도 합니다. 현재 문항까지만 확인합니다.
    let valid = Array.isArray(a) && a.length >= x.n;
    for (let i = 0; valid && i < x.n; i++) valid = choice(a[i], x.choices);
    rows.set(id, valid ? a : null);
  }
  return rows;
}

// 선택 문항에 대해 현재 정답과 당시 제출 답을 직접 비교합니다. 저장된 점수나 오답 목록은 사용하지 않습니다.
export function personalReview(x, st, records, numbers, demo = false) {
  const out = { personal: [], correct: 0, missing: 0, invalid: 0 };
  const size = Array.isArray(st) ? st.length : 0;
  if (!size || size > 5000 || !validId(x?.org_id) || !validId(x.class_id) || !validId(x.id) ||
      !Number.isInteger(+x.n) || x.n < 1 || x.n > 100 || ![4, 5].includes(+x.choices) || !Array.isArray(x.answers) ||
      !Array.isArray(numbers) || !numbers.length || numbers.length > 25 ||
      !Array.from(numbers).every((q, i) => Number.isInteger(q) && q > (numbers[i - 1] || 0) && q <= x.n &&
        choice(x.answers[q - 1], x.choices) && +x.answers[q - 1])) return { ...out, invalid: size };
  const rows = submissions(records, x), counts = new Map();
  for (const s of st) counts.set(s?.id, (counts.get(s?.id) || 0) + 1);
  for (let i = 0; i < size; i++) {
    const s = st[i];
    if (!validId(s?.id) || counts.get(s.id) !== 1 || typeof s.name !== 'string' || !s.name.trim() ||
        !belongs(s, x) || !demo && (s.org_id !== x.org_id || s.class_id !== x.class_id)) {
      out.invalid++;
      continue;
    }
    const answers = rows.get(s.id);
    if (answers === undefined) { out.missing++; continue; }
    if (!answers) { out.invalid++; continue; }
    const wrong = numbers.filter(q => +answers[q - 1] !== +x.answers[q - 1]);
    if (wrong.length) out.personal.push({ seat: i + 1, numbers: wrong });
    else out.correct++;
  }
  return out;
}

// 초안을 연 뒤 명단 순서나 제출 답이 바뀌었는지 확인합니다. 대조 정보는 편집기에 넘기지 않습니다.
export function watchSubmissions(st, records) {
  const roster = st.map(s => [s?.id, s?.org_id, s?.class_id, s?.name, s?.grade]);
  const rows = Object.entries(records || {}).map(([key, row]) => ({
    key, id: row?.id, roster: row?.roster_id, org: row?.org_id, cls: row?.class_id, exam: row?.exam_id,
    answers: Array.isArray(row?.answers) ? Array.from(row.answers) : null,
  }));
  return live => live === records && st.length === roster.length &&
    roster.every(([id, org, cls, name, grade], i) => st[i]?.id === id && st[i]?.org_id === org &&
      st[i]?.class_id === cls && st[i]?.name === name && st[i]?.grade === grade) &&
    Object.keys(live || {}).length === rows.length && rows.every(r => {
      const row = live[r.key], a = row?.answers;
      return Object.hasOwn(live, r.key) && r.id === row?.id && r.roster === row?.roster_id && r.org === row?.org_id &&
        r.cls === row?.class_id && r.exam === row?.exam_id && (r.answers ?
          Array.isArray(a) && a.length === r.answers.length && r.answers.every((v, i) => Object.is(v, a[i])) : !Array.isArray(a));
    });
}
