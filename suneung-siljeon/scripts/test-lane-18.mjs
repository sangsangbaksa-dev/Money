// 레인 18 확인: 학원 예시 반이 실제 계산 함수와 맞는지, 옛 기록 이전이 여러 번 돌아도 같고 깨진 값에서 터지지 않는지.
// 실행: node suneung-siljeon/scripts/test-lane-18.mjs
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k),
  key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear(),
};
// 화면 도구(util.js)가 불러올 때 #app을 찾으니 빈 문서만 흉내 내요
globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [] };
const js = new URL('../public/js/', import.meta.url).href;
const D = await import(js + 'domain/academy-demo.js');
const A = await import(js + 'domain/academy.js');
const B = await import(js + 'domain/academy-book.js');
const { migrateOld } = await import(js + 'domain/migrate.js');
const { store } = await import(js + 'core/store.js');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

// ───── 예시 반 ─────
ok('예시 반: 학생 8명, 시험 3개, 최신순, 결과는 grade()와 같음', () => {
  const d = D.demoClass(new Date(2026, 11, 23, 23, 59));
  assert.equal(d.roster.length, 8); assert.equal(d.data.exams.length, 3);
  // 5지선다만 읽으므로 예시도 고등 영어로 보여 줍니다
  assert.ok(d.cls.grade === '고2' && d.roster.every(s => s.grade === '고2') && d.data.exams.every(x => x.subject === '영어' && x.choices === 5));
  assert.deepEqual([...new Set(d.data.exams[0].tags)], ['주제와 제목', '어법', '빈칸 추론', '순서와 삽입']);
  const dates = d.data.exams.map(x => x.exam_date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.equal(dates[0], '2026-12-23'); assert.equal(dates[2], '2026-12-09');
  for (const x of d.data.exams) {
    assert.equal(A.grade(x, []).max, 100);
    for (const r of Object.values(d.data.results[x.id])) {
      const g = A.grade(x, r.answers);
      assert.equal(r.score, g.score); assert.deepEqual(r.wrong, g.wrong);
      assert.ok(r.answers.every(v => v >= 1 && v <= 5));
    }
  }
});
ok('예시 반: 화면 설명(늦게 들어온 학생·결시·급락·40% 아래)과 계산 결과가 맞음', () => {
  const d = D.demoClass(new Date(2026, 2, 1)); // 달이 바뀌는 날짜에서도
  const by = Object.fromEntries(d.roster.map(s => [s.name, A.parentReport(s, d.data.exams, d.data.results, d.roster)]));
  assert.equal(by['한예린'].tries.length, 2); assert.deepEqual(by['한예린'].missed, []);
  assert.deepEqual(by['정우진'].missed.map(x => x.title), ['3주차 모의고사']);
  assert.equal(by['강지민'].floor, true); assert.ok(by['강지민'].now < A.FLOOR);
  assert.equal(Object.values(by).filter(r => r.floor).length, 1);
  assert.equal(by['최하은'].trend, 'down');
  const order = A.consultOrder(d.roster.map(s => ({ s, rep: by[s.name] })));
  assert.equal(order[0].s.name, '강지민');
  const bk = B.gradeBook(d.roster, d.data.exams, d.data.results);
  assert.deepEqual(bk.drops.map(r => r.s.name), ['최하은']);
  assert.deepEqual(bk.rows.filter(r => r.miss).map(r => r.s.name), ['정우진']);
  assert.equal(bk.rows.find(r => r.s.name === '한예린').miss, 0);
  // 학부모 문자 표도 채점 있는 8명 모두 만들어짐
  assert.equal(A.parentSmsRows(d.roster, d.data.exams, d.data.results, { org: '예시 학원' }).length, 9);
});

// ───── 옛 기록 이전 ─────
const raw = () => Object.fromEntries([...mem].filter(([k]) => k !== 'md.mig'));
const put = o => { mem.clear(); for (const [k, v] of Object.entries(o)) mem.set('md.' + k, typeof v === 'string' ? v : JSON.stringify(v)); };

ok('이전: 옛 형식을 옮기고, 다시 돌려도 결과가 같음(멱등)', () => {
  put({
    dday: { name: '2028 수능 대비 디데이 이름이 아주 길다', date: '2027-11-18' }, goals: { targets: { kor: 90 } },
    notes: { 'r1:3': { stage: 2, next: '2026-12-01', cause: '마킹 실수' }, 'r1:4': { done: true, cause: '계산 실수함' }, 'r1:5': { stage: 1, cause: '그냥 실수' }, 'r1:6': { status: 'open', memo: '새 형식' } },
    records: [{ id: 'r1', conf: { 3: true, 4: false, x: true } }, null, 'x'], cfg: { noise: 'winter' },
  });
  migrateOld();
  const g = store.get('goals'); assert.equal(g.dday.date, '2027-11-18'); assert.equal(g.dday.label.length, 16); assert.deepEqual(g.targets, { kor: 90 });
  const nt = store.get('notes');
  assert.deepEqual(nt['r1:3'], { stage: 2, next: '2026-12-01', cause: '마킹 실수', status: 'open', due: '2026-12-01', tags: ['마킹 실수'], tries: 2 });
  assert.deepEqual(nt['r1:4'].tags, ['계산 실수']); assert.equal(nt['r1:4'].status, 'done');
  assert.deepEqual(nt['r1:5'].tags, ['계산 실수']);
  assert.deepEqual(nt['r1:6'], { status: 'open', memo: '새 형식' });
  assert.deepEqual(store.get('records')[0].flag, [3]);
  assert.equal(store.get('cfg').noise, 'loud');
  assert.equal(store.get('mig'), 1);
  const once = raw();
  migrateOld(); assert.deepEqual(raw(), once); // 표시가 있으면 그대로
  mem.delete('md.mig'); migrateOld(); assert.deepEqual(raw(), once); // 표시를 잃고 다시 돌아도 같음
});
ok('이전: 깨진 값·이상한 형식에서 터지지 않고 표시를 남김', () => {
  const cases = [
    { dday: '{깨진 json', notes: 'null', records: '[1,', cfg: 'oops' },
    { dday: { date: '내일' }, goals: [1, 2], notes: [1, 2], records: { a: 1 }, cfg: [] },
    { dday: { date: '2027-11-18' }, goals: { dday: { date: '2027-11-11' } }, notes: { a: null, b: 3, c: { cause: 5, stage: 'x' } }, records: [{ conf: null }, { conf: [1] }], cfg: { noise: 7 } },
    { dday: null, notes: { a: { next: 12, done: 0 } }, records: [{ conf: { 1: 1 }, flag: [2] }], cfg: { noise: 'off' } },
  ];
  for (const c of cases) {
    put(c);
    assert.doesNotThrow(() => migrateOld());
    assert.equal(store.get('mig'), 1);
    const once = raw(); mem.delete('md.mig'); migrateOld(); assert.deepEqual(raw(), once);
  }
  // 이미 새 목표가 있으면 옛 디데이로 덮지 않음
  put({ dday: { date: '2027-11-18' }, goals: { dday: { label: '모의고사', date: '2027-06-04' }, targets: {} } }); migrateOld();
  assert.equal(store.get('goals').dday.date, '2027-06-04');
  const c = { a: { cause: 5, stage: 'x' } }; put({ notes: c }); migrateOld();
  assert.deepEqual(store.get('notes').a, { cause: 5, stage: 'x', status: 'open', tries: 0 });
  put({ cfg: { noise: 7 } }); migrateOld(); assert.equal(store.get('cfg').noise, 'normal');
  put({ records: [{ conf: { 1: 1 }, flag: [2] }] }); migrateOld(); assert.deepEqual(store.get('records')[0].flag, [2]);
  // 객체에 원래 있는 이름('constructor' 등)은 소음 프리셋이 아님
  for (const nz of ['constructor', 'toString', '__proto__']) { put({ cfg: { noise: nz } }); migrateOld(); assert.equal(store.get('cfg').noise, 'normal'); }
  put({ cfg: { noise: 'quiet' } }); migrateOld(); assert.equal(store.get('cfg').noise, 'quiet');
  // 디데이 이름이 글자가 아니면 기본 이름
  put({ dday: { name: { a: 1 }, date: '2027-11-18' } }); migrateOld(); assert.equal(store.get('goals').dday.label, '수능');
});
console.log(`레인 18: ${n}개 통과`);
