// 3차 레인 16: 엑셀 답 붙여넣기 경계값·성능 (node suneung-siljeon/scripts/test-r3-16.mjs)
import { parsePasted, parseRoster, pasteSummary, planFill } from '../public/js/domain/academy-paste.js';
import { nameLabels, parentSmsRows } from '../public/js/domain/academy.js';
import { csvCell } from '../public/js/core/csv.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('실패:', m); } };
const R = [{ id: 'a', name: '김민준' }, { id: 'b', name: '이서연' }, { id: 'c', name: '박지호' }];
const got = (t, n = 5) => parsePasted(t, R, n, 5).rows.map(r => `${r.sid}:${r.ans.join('')}`).join(' ');

// 전각 숫자·전각 빼기·①②③
ok(got('김민준\t１３２４５') === 'a:13245', '전각 숫자 한 칸');
ok(got('김민준 １３２４５') === 'a:13245', '전각 숫자 띄어쓰기');
ok(got('김민준\t１－２４５') === 'a:10245', '전각 빼기는 안 칠한 문항');
ok(got('김민준 ①③②④⑤') === 'a:13245', '①②③ 띄어쓰기');
ok(got('김민준\t중2\t①③②④⑤') === 'a:13245', '학년 칸 뒤 ①②③');

// 엑셀 셀 안 줄바꿈(따옴표로 묶인 여러 줄)
ok(got('이름\t메모\t1\t2\t3\t4\t5\n김민준\t"지각\n조퇴"\t1\t3\t2\t4\t5\n이서연\t\t2\t2\t2\t2\t2') === 'a:13245 b:22222', '셀 안 줄바꿈');
ok(got('"김민준"\t13245\n"이서\n연"\t22222') === 'a:13245 b:22222', '이름 칸 줄바꿈');
ok(got('김민준\t"13245\n이서연\t22222\n박지호\t33333').endsWith('b:22222 c:33333'), '닫히지 않은 따옴표는 다음 줄을 먹지 않음');

// Object 속성 이름이 명단에 있는 이름처럼 보이지 않게
const p = parsePasted('constructor\t13245\n__proto__\t13245\ntoString 13245', R, 5, 5);
ok(!p.rows.length && p.unknown.length === 3, 'constructor·__proto__는 명단에 없는 이름');

// 아주 긴 줄·많은 줄에서 멈추지 않음(예전 정규식은 3만 칸 공백에 1초 넘게 걸림)
const time = t => { const a = performance.now(); parsePasted(t, R, 45, 5); return performance.now() - a; };
ok(time('김민준' + ' '.repeat(50000) + 'x') < 200, '공백 5만 칸 줄');
ok(time('김민준' + '\t'.repeat(50000) + '1') < 200, '탭 5만 칸 줄');
ok(time(Array.from({ length: 5000 }, (_, i) => `학생${i} ` + '1 3 2 4 5 '.repeat(9)).join('\n')) < 1000, '5000줄');

// 엑셀이 답을 숫자로 바꾼 칸: 1.32451E+19를 답으로 읽으면 엉뚱한 점수가 돼요
{ const q = parsePasted('김민준\t1.32451E+19\n이서연\t중2\t1.3E+14\n박지호\t13245132451324500000', R, 20, 5);
  ok(q.rows.map(r => r.sid).join() === 'c' && q.sci.join() === '김민준,이서연', '1.32451E+19는 답으로 읽지 않고 알림');
  ok(q.zero.join() === '박지호' && /16번부터 모두 0인 줄: 박지호/.test(pasteSummary(q, planFill(q, {}, 20))), '16자리부터 0으로 바뀐 답은 알림'); }
// 한 칸에 이어 적은 답이 짧으면(맨 앞 0이 지워짐, 한 문항 빠뜨림) 누구인지 알려요. 문항마다 칸이 있는 표의 끝 빈칸은 정상
{ const q = parsePasted('김민준\t1324\n이서연\t1\t3\t2\t4\t', R, 5, 5);
  ok(q.short.join() === '김민준(4/5)' && q.rows.length === 2, '짧은 답 알림'); }
// 한 칸에 두 개를 적은 문항은 사진 채점처럼 빈칸
ok(got('이름\t1번\t2번\t3번\t4번\t5번\n김민준\t1\t3,4\t2\t4\t5번') === 'a:10245', '두 개 적은 칸은 빈칸');
// 이름 앞의 학년·반·번호 칸, 메모장 번호
ok(got('중2\tA반\t3\t김민준\t1\t3\t2\t4\t5\n1학년\t이서연\t22222\n3 박지호 33333') === 'a:13245 b:22222 c:33333', '학년·반·번호가 앞에 있는 줄');
// 답 앞에 반 칸이 끼면 대부분 넘쳐서 막혀요. 끝 문항을 비운 학생 한 명만 밀린 답으로 채워지지 않게
{ const q = parsePasted('김민준\t3\t1\t3\t2\t4\t5\n이서연\t3\t2\t2\t2\t2\t2\n박지호\t3\t1\t3\t2\t4\t', R, 5, 5);
  ok(!q.rows.length && q.over.join() === '김민준,이서연,박지호', '반 칸이 낀 표는 안 넘친 줄도 비움'); }

// 명단: 이름 앞의 학년·반·번호 칸, 번호가 붙은 이름, 학생 연락처
const L = t => parseRoster(t).map(s => [s.name, s.grade, s.contact].join('/')).join(' ');
ok(L('중2\tA반\t1\t김민준\t010-1111-2222\n1\t1\t5\t이서연\t010-3333-4444') === '김민준/중2/010-1111-2222 이서연//010-3333-4444', '학년·반·번호 칸 뒤 이름');
ok(L('1. 김민준\n2) 이서연 중2\n3 박지호') === '김민준// 이서연/중2/ 박지호//', '이름 앞 번호 떼기');
ok(L(', 중2\n이반\t중2') === '이반/중2/', '이름 칸이 빈 줄은 그대로 제외, 이반은 이름');
ok(L('김민준\t010-1111-2222\t010-3333-4444') === '김민준//010-3333-4444', '학생 번호는 학년 칸에 넣지 않음');
ok(L('이름\t학생 연락처\n김민준\t010-1111-2222') === '김민준//', '학생 연락처를 학부모 연락처로 쓰지 않음');

// 나눠 주는 종이(shared)에는 어떤 칸에 든 전화번호도 나오지 않아요
{ const two = [{ id: 'a', name: '김민준', grade: '010-1111-2222', parent_contact: '010-9999-1234' }, { id: 'b', name: '김민준', grade: '01033334444', parent_contact: '010-9999-5678' }, { id: 'c', name: '이서연 (010-5555-6666)', grade: '중2' }];
  const v = Object.values(nameLabels(two, true));
  ok(v.join() === '김민준 (A),김민준 (B),이서연', '답안지 이름에 전화번호 없음: ' + v);
  ok(parsePasted('김민준 (B)\t13245', two, 5, 5).rows[0]?.sid === 'b', '답안지에 찍힌 이름으로도 붙여 넣기'); }

// 학부모 문자 파일: 예전에 +82로 저장된 번호도 010으로, 수식처럼 시작하는 칸은 글자로
{ const x = { id: 'x', n: 1, answers: [1], title: 'T', exam_date: '2026-12-01' };
  const r = parentSmsRows([{ id: 'a', name: '=1+1', parent_contact: '+82 10-1111-2222' }], [x], { x: { a: { answers: [1], score: 10, max: 10, wrong: [] } } });
  ok(r[1][1] === '010-1111-2222' && csvCell(r[1][1]) === '010-1111-2222', '+82 번호'); ok(csvCell(r[1][0]) === `"'=1+1"`, '수식 막기'); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
