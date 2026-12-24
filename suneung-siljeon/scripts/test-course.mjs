// 고교학점제 과목 선택 순수 함수 테스트 (의존성 없음). 실행: suneung-siljeon/ 에서 `node scripts/test-course.mjs`
import assert from 'node:assert/strict';
import fs from 'node:fs';
const C = await import('../public/js/domain/course.js');
const D = JSON.parse(fs.readFileSync(new URL('../public/data/course-reco.json', import.meta.url), 'utf8'));
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}\n       ${e.message}`); } };
const names = C.catalogNames(D);

test('데이터: 모든 권장 행에 있는 출처·확인 날짜', () => {
  for (const r of D.reco) { const s = D.sources[r.src]; assert.ok(s, `출처 없음: ${r.univ} ${r.unit}`); assert.match(s.url, /^https:\/\//); assert.match(s.checked, /^\d{4}-\d\d-\d\d$/); }
  for (const id of [...D.suneung.src, ...D.catalog.src]) assert.ok(D.sources[id], id);
});
test('데이터: 권장 행의 학과 묶음이 majors에 있음', () => { const ids = new Set(D.majors.map(m => m.id)); for (const r of D.reco) assert.ok(ids.has(r.major) || r.major === '*nat', r.major); });
test('parseOffered: 번호·학점·로마 숫자 표기 맞추기', () => {
  assert.deepEqual(C.parseOffered('1. 미적분2 (4학점)\n- 기하, 영어 II; 물리학\n물리학', names), ['미적분Ⅱ', '기하', '영어Ⅱ', '물리학']);
});
test('parseOffered: 엑셀·한글 표에서 복사한 탭 구분', () => {
  assert.deepEqual(C.parseOffered('미적분2\t4\n기하\t영어 II\t3학점', names), ['미적분Ⅱ', '기하', '영어Ⅱ']);
});
test('parseOffered: 과목 뒤에 붙은 학점은 떼고, 이름의 숫자는 남김', () => {
  assert.deepEqual(C.parseOffered('대수(4), 미적분Ⅰ(4)\n화학[4]\n물리학 4\n영어 1, 미적분 2 4\n수학 1', names), ['대수', '미적분Ⅰ', '화학', '물리학', '영어Ⅰ', '미적분Ⅱ', '수학 1']);
});
test('makePlans: 2학년·의예과·학기당 5과목이면 학기마다 5과목', () => {
  const offered = ['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하', '물리학', '화학', '생명과학', '역학과 에너지', '물질과 에너지', '화학 반응의 세계', '세포와 물질대사', '생물의 유전', '영어Ⅰ', '영어Ⅱ', '문학'];
  for (const list of [offered, []]) {
    const R = C.makePlans(D, { grade: 2, major: C.matchMajor('의예과', D.majors), offered: list, records: [], per: 5 });
    for (const p of R.plans) {
      assert.deepEqual(p.sems.map(s => s.subjects.length), [5, 5], p.title);
      const at = {}; p.sems.forEach((s, i) => s.subjects.forEach(n => { at[n] = i; }));
      for (const [n, pre] of Object.entries(C.PREREQ)) if (at[n] != null && at[pre] != null) assert.ok(at[pre] <= at[n], `${pre} → ${n}`);
    }
  }
});
test('matchMajor: 화학공학은 화학이 아니라 화학공학 묶음', () => {
  assert.equal(C.matchMajor('화학공학과', D.majors).id, 'chemeng');
  assert.equal(C.matchMajor('응용화학과', D.majors).id, 'chem');
  assert.equal(C.matchMajor('간호학과', D.majors).id, 'nurse');
  assert.equal(C.matchMajor('경영학과', D.majors).id, 'hum');
  assert.equal(C.matchMajor('', D.majors), null);
});
test('recoFor: 자연계열이면 한양대 자연 전체 행도 붙음', () => {
  const rows = C.recoFor(D, C.matchMajor('컴퓨터공학과', D.majors));
  assert.ok(rows.some(r => r.univ === '한양대')); assert.ok(rows.some(r => r.univ === '연세대'));
});
test('makePlans: 1학년은 네 학기, 학기당 과목 수 지킴, 앞 과목이 먼저', () => {
  const offered = ['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '기하', '물리학', '화학', '역학과 에너지', '전자기와 양자', '영어Ⅰ', '영어Ⅱ', '문학', '독서와 작문', '화법과 언어', '인공지능 수학', '정보', '생명과학'];
  const R = C.makePlans(D, { grade: 1, major: C.matchMajor('컴퓨터공학과', D.majors), offered, records: [], per: 4 });
  assert.ok(R.plans.length >= 2 && R.plans.length <= 3);
  for (const p of R.plans) {
    assert.equal(p.sems.length, 4);
    const at = {}; p.sems.forEach((s, i) => s.subjects.forEach(n => { at[n] = i; }));
    for (const [n, pre] of Object.entries(C.PREREQ)) if (at[n] != null && at[pre] != null) assert.ok(at[pre] <= at[n], `${pre} → ${n}`);
    assert.ok(p.sems.every(s => s.subjects.length <= 4 || s === p.sems.at(-1)));
  }
  const sunPlan = R.plans.find(p => p.key === 'sun'); assert.ok(sunPlan.sunCount >= R.plans.at(-1).sunCount - 0);
  // 문장 어미보다 실제로 선택한 심화 과목과 2028 수능·내신 안내가 함께 표시되는지 확인합니다.
  const advanced = R.plans.flatMap(p => p.sems.flatMap(s => s.subjects.filter(n => C.DEEP_MATH.includes(n)).map(n => [p, n])));
  assert.ok(advanced.length, '심화 수학을 포함한 계획');
  for (const [plan, name] of advanced) {
    assert.ok(plan.cons.some(t => t.includes(name) && t.includes('2028 수능에 없') && t.includes('내신')), name + ' 내신 부담 안내');
  }
});
test('makePlans: 자리가 있으면 앞 과목과 뒤 과목을 다른 학기에 둠', () => {
  const offered = ['대수', '미적분Ⅰ', '확률과 통계', '미적분Ⅱ', '물리학', '화학', '역학과 에너지', '영어Ⅰ', '영어Ⅱ', '문학', '독서와 작문', '화법과 언어', '생명과학', '지구과학'];
  let pairs = 0;
  for (const grade of [1, 2]) for (const per of [3, 4, 5]) for (const name of ['의예과', '컴퓨터공학과', '경영학과']) for (const p of C.makePlans(D, { grade, major: C.matchMajor(name, D.majors), offered, records: [], per }).plans) {
    const at = {}; p.sems.forEach((s, i) => s.subjects.forEach(n => { at[n] = i; }));
    for (const [n, pre] of Object.entries(C.PREREQ)) if (at[n] != null && at[pre] != null && !(p.sems.length < 3 && at[C.PREREQ[pre]] != null)) { pairs++; // 세 단계를 두 학기에 듣는 경우는 겹칠 수밖에 없어요
      assert.ok(at[pre] < at[n], `${grade}학년 ${per}과목 ${name}: ${pre} → ${n} ${JSON.stringify(p.sems)}`); }
  }
  assert.ok(pairs > 20);
});
test('makePlans: 학교에 없는 권장 과목을 알려 줌', () => {
  const R = C.makePlans(D, { grade: 1, major: C.matchMajor('의예과', D.majors), offered: ['대수', '미적분Ⅰ', '화학', '생명과학'], records: [] });
  assert.ok(R.missing.includes('미적분Ⅱ'));
});
test('scoreSummary: 같은 날 여섯 번 봤으면 가장 먼저 본 시험이 빠져요', () => {
  const s = C.scoreSummary([0, 100, 100, 100, 100, 100].map(score => ({ subject: '국어', score, max: 100, date: '2026-12-24' })));
  assert.equal(s.by['국어'].pct, 100); assert.equal(s.by['국어'].n, 5);
});
test('scoreSummary: 기록에서 가장 약한 영역', () => {
  const s = C.scoreSummary([{ subject: '국어', score: 80, max: 100, date: '2026-12-01' }, { subject: '수학', score: 40, max: 100, date: '2026-12-02' }]);
  assert.equal(s.weak, '수학'); assert.equal(s.by['수학'].pct, 40);
});
test('makePlans: 3학년은 마지막 학기 하나, 학과 미확인이면 권장 행 없음', () => {
  const R = C.makePlans(D, { grade: 3, major: C.matchMajor('조리학과', D.majors), offered: [], records: [] });
  assert.equal(R.sems.length, 1); assert.equal(R.rows.length, 0);
});
console.log(`\n${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
