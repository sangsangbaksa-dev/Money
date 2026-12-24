// 레인 16: 학원 답 붙여넣기(머리글·따옴표 CSV·빈 칸·대소문자) 확인. node suneung-siljeon/scripts/test-lane-16.mjs
import assert from 'node:assert/strict';
const PA = await import('../public/js/domain/academy-paste.js');
const st = [{ id: 'a', name: '김민준' }, { id: 'b', name: '이서연' }, { id: 'c', name: 'Kim Mina' }];
const ans = (t, n = 3, r = st) => Object.fromEntries(PA.parsePasted(t, r, n).rows.map(x => [x.name, x.ans.join('')]));
let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  ok  ', name); };
t('따옴표 안 쉼표는 칸을 나누지 않음(머리글 칸 위치 유지)', () => assert.deepEqual(ans('이름,반,1번,2번,3번\n김민준,"중2, 3반",1,2,3'), { 김민준: '123' }));
t('따옴표로 묶은 답 한 칸', () => assert.deepEqual(ans('김민준,"1,2,3"\n"이서연","3""2""1"'), { 김민준: '123', 이서연: '321' }));
t('닫히지 않은 따옴표는 예전처럼 쉼표마다', () => assert.deepEqual(ans('김민준,"1,2,3'), { 김민준: '23' }));
t('영문 이름 대소문자', () => assert.deepEqual(ans('kim mina\t123'), { 'Kim Mina': '123' }));
t('제목 줄 아래 머리글', () => {
  const p = PA.parsePasted('1학기 중간고사\n등수,이름,점수,만점,틀린 문항,1번,2번,3번\n1,김민준,100,100,,2,4,1', st, 3);
  assert.deepEqual(p.rows.map(r => r.ans.join('')), ['241']); assert.deepEqual(p.unknown, []);
});
t('BOM 붙은 머리글', () => assert.deepEqual(ans('\ufeff이름,1번,2번,3번\n이서연,3,,1'), { 이서연: '301' }));
t('성함 머리글', () => assert.deepEqual(ans('번호\t성함\t1\t2\t3\n1\t김민준\t1\t2\t3'), { 김민준: '123' }));
t('문항 수보다 칸이 많으면 앞 빈 칸은 문항 아님', () => assert.deepEqual(ans('김민준\t\t1\t3\t2'), { 김민준: '132' }));
t('칸 수가 문항 수와 같으면 앞 빈 칸은 1번 빈칸', () => assert.deepEqual(ans('김민준\t\t3\t2'), { 김민준: '032' }));
t('빈 줄·탭만 있는 줄 무시', () => assert.deepEqual(ans('\n\t\t\n김민준\t123\n\n,,,\n'), { 김민준: '123' }));
t('띄어 쓴 답(cut 정규식 유지)', () => assert.deepEqual(ans('김민준 1 3 2\n이 서연 1 - 2', 3), { 김민준: '132', 이서연: '102' }));
t('같은 이름 둘은 dup, 대소문자만 달라도', () => {
  const p = PA.parsePasted('Lee\t123\n김민준\t111', [{ id: 'x', name: 'lee' }, { id: 'y', name: 'LEE' }, { id: 'a', name: '김민준' }], 3);
  assert.deepEqual(p.dup, ['Lee']); assert.deepEqual(p.rows.map(r => r.sid), ['a']);
});
t('같은 학생 두 줄이면 아래 줄, twice에 이름', () => {
  const p = PA.parsePasted('김민준\t111\n김 민준\t222', st, 3);
  assert.deepEqual(p.rows.map(r => r.ans.join('')), ['222']); assert.deepEqual(p.twice, ['김민준']);
});
console.log(`\n${ok} passed`);
