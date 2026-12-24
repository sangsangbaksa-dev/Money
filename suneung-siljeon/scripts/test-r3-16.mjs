// 3차 레인 16: 엑셀 답 붙여넣기 경계값·성능 (node suneung-siljeon/scripts/test-r3-16.mjs)
import { parsePasted } from '../public/js/domain/academy-paste.js';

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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
