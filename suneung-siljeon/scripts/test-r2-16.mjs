// 2차 레인 16: 붙여넣기 회귀 확인(숫자 붙은 이름, 뒤쪽 점수 칸, 학생 줄을 머리글로 보지 않기). node suneung-siljeon/scripts/test-r2-16.mjs
import assert from 'node:assert/strict';
const PA = await import('../public/js/domain/academy-paste.js');
const st = [{ id: 'a', name: '김민준2' }, { id: 'b', name: '이서연' }, { id: 'c', name: '박하준' }];
const ans = (t, n = 5, r = st) => Object.fromEntries(PA.parsePasted(t, r, n).rows.map(x => [x.name, x.ans.join('')]));
let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('  ok  ', name); };
t('탭 없는 줄: 숫자로 끝나는 이름', () => assert.deepEqual(ans('김민준2 13245\n이서연 1 3 2 4 5'), { 김민준2: '13245', 이서연: '13245' }));
t('탭 없는 줄: 숫자 이름 + 띄어 쓴 답', () => assert.deepEqual(ans('김민준2 1 3 - 4 5'), { 김민준2: '13045' }));
t('답 칸 뒤 점수 칸은 답이 아님', () => assert.deepEqual(ans('이서연\t1\t3\t2\t4\t5\t85\n박하준\t2\t\t1\t\t\t100점'), { 이서연: '13245', 박하준: '201' }));
t('한 칸 답 앞 반·번호 칸은 예전처럼', () => assert.deepEqual(ans('이서연\t3반\t13245\n박하준\t1\t2\t13245'), { 이서연: '13245', 박하준: '13245' }));
t('이름이 "이름"인 학생 줄은 머리글 아님', () => {
  const r = [...st, { id: 'x', name: '이름' }];
  assert.deepEqual(ans('이름\t12345\n이서연\t54321', 5, r), { 이름: '12345', 이서연: '54321' });
});
t('"학생" 칸이 있는 학생 줄은 머리글 아님', () => assert.deepEqual(ans('이서연\t13245\n박하준\t학생\t54321'), { 이서연: '13245', 박하준: '54321' }));
t('첫 줄이 학생, 셋째 줄 머리글이면 위 줄도 읽음', () => {
  const p = PA.parsePasted('이서연\t11111\n제목\n이름,1번,2번,3번,4번,5번\n박하준,1,2,3,4,5', st, 5);
  assert.deepEqual(p.rows.map(r => r.name + r.ans.join('')), ['이서연11111', '박하준12345']); assert.deepEqual(p.unknown, []);
});
t('한글 이름은 대소문자 통일 영향 없음', () => assert.deepEqual(ans('이 서연\t13245'), { 이서연: '13245' }));
console.log(`\n${ok} passed`);
