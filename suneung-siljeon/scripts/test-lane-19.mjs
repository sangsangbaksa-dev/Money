// 레인 19: 스터디방 오류 문구(why)와 코드·닉네임 정리 확인. node suneung-siljeon/scripts/test-lane-19.mjs
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location ??= { search: '', hash: '', href: 'http://localhost/' };
const R = await import('../public/js/lib/room.js');
const cases = [
  ['invalid code', '코드가 맞지 않습니다'],
  ['too many tries', '10분 뒤'],
  ['room full', '20명'],
  ['owner only', '방장만'],
  ['JWT expired', '로그인이 필요'],
  ["Could not find the function public.sr_join(p_code, p_nick) in the schema cache", '준비하고'],
  ['relation "public.sr_daily" does not exist', '준비하고'],
  ['new row for relation "sr_members" violates check constraint "sr_members_nick_check"', '연결이 불안정'],
  ['Failed to fetch', '연결이 불안정'],
];
for (const [m, want] of cases) {
  const got = R.why(new Error(m));
  assert.ok(got.includes(want), `${m} → ${got}`);
  assert.ok(got.endsWith('.'), `마침표: ${got}`);
}
assert.equal(R.cleanCode(' ab12-cd34x '), 'AB12CD34');
assert.equal(R.cleanNick('  공부   왕  '), '공부 왕');
// 복사한 안내 문장째 붙여도 코드만 (방 이름에 8자 영문·숫자가 있어도 맨 뒤 코드)
assert.equal(R.cleanCode('수능실전 스터디방 "SAT12345 모임" 초대 코드: k7mp2qxa'), 'K7MP2QXA');
assert.equal(R.cleanCode('ABCD 1234'), 'ABCD1234');
assert.equal(R.cleanCode(null), '');
console.log('test-lane-19 ok', cases.length + 5);
