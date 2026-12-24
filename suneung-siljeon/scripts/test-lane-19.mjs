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
  ['new row for relation "sr_members" violates check constraint "sr_members_nick_check"', '1~12자'],
  ['new row for relation "sr_members" violates check constraint "sr_members_nick_len"', '1~12자'],
  ['new row violates row-level security policy for table "sr_daily"', '연결이 불안정'],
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
// 복사 단추가 만드는 문장: 문장째, 주소만, 앞뒤에 다른 말이 붙어도 같은 코드
const room = { name: '3반 STUDYSET & "친구들" 코드: ABCDEFGH', code: 'K7MP2QXA' }, sent = R.inviteText(room, 'https://suneungsiljeon.vercel.app');
assert.match(sent, /초대 코드: K7MP2QXA\nhttps:\/\/suneungsiljeon\.vercel\.app\/\?room=K7MP2QXA#room$/);
for (const v of [sent, sent.split('\n')[0], sent.split('\n')[1], sent.toLowerCase(), `[민수] [오후 9:12] ${sent}\n얼른 들어와 SAMANTHA`, sent.normalize('NFD'), '초대 코드：Ｋ７ＭＰ２ＱＸＡ', '코드 k7mp-2qxa', 'k7mp2qxa 이걸로 들어와'])
  assert.equal(R.cleanCode(v), 'K7MP2QXA', v);
// 코드가 없는 글은 아무 8자나 잘라 보내지 않음(틀린 시도 10번 제한에 걸리지 않게)
for (const v of ['수능실전 스터디방 들어와 https://suneungsiljeon.vercel.app/', '스터디방 같이 하자', 'https://suneungsiljeon.vercel.app/#room']) assert.equal(R.cleanCode(v), '', v);
assert.equal(R.cleanCode('AB12'), 'AB12');
// 들어가기 칸이 붙여 넣은 문장을 자르지 않아야 함(maxlength가 9여서 "수능실전 스터디방"까지만 들어갔음)
const { readFileSync } = await import('node:fs'), view = readFileSync(new URL('../public/js/views/room.js', import.meta.url), 'utf8');
assert.ok(+view.match(/name="code" maxlength="(\d+)"/)[1] >= sent.length * 2);
console.log('test-lane-19 ok');
