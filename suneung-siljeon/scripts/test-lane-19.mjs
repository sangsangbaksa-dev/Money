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
// 12자에서 자를 때 그림 글자가 반쪽만 남으면 서버가 요청을 거절함
assert.equal(R.cleanNick('가나다라마바사아자차카😀'), '가나다라마바사아자차카'); assert.equal(R.cleanNick('가나다라마바사아자차😀'), '가나다라마바사아자차😀');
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
for (const v of ['STUDY 2반 10시', 'MATH 3반 245쪽 풀자', '10월 25일 MATH 7시', '2026-12-24 저녁 8시 30분 모임']) assert.equal(R.cleanCode(v), '', v);
for (const v of ['코드 K7MP 2QXA 야', '1반 K7MP 2QXA', '수능실전 스터디방 "2028반" 초대 코드: K7MP 2QXA']) assert.equal(R.cleanCode(v), 'K7MP2QXA', v);
assert.equal(R.cleanCode('AB12'), 'AB12');
// 들어가기 칸이 붙여 넣은 문장을 자르지 않아야 함(maxlength가 9여서 "수능실전 스터디방"까지만 들어갔음)
const { readFileSync } = await import('node:fs'), view = readFileSync(new URL('../public/js/views/room.js', import.meta.url), 'utf8');
assert.ok(+view.match(/name="code" maxlength="(\d+)"/)[1] >= sent.length * 2);

// 느린 망: 방 만들기 답이 15초를 넘겨도 서버에는 방이 생겨 있음. 실패로만 알리면 다시 눌러 같은 방이 두 개가 되므로 목록을 다시 불러와 보여 줘야 함
const { registerHooks } = await import('node:module');
if (!registerHooks) console.log('  건너뜀: 이 Node에는 registerHooks가 없음');
else {
  const user = { id: 'u1', user_metadata: {} }, rows = [], toasts = [], realTimeout = globalThis.setTimeout; let slow = true, creates = 0;
  globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, ms === 15000 ? 30 : Math.min(ms || 0, 5), ...a); // 15초를 줄여서 확인
  const reply = data => { const o = { select: () => o, eq: () => o, update: () => o, upsert: () => o, delete: () => o, maybeSingle: async () => ({ data: null, error: null }), then: (y, n) => Promise.resolve({ data, error: null }).then(y, n) }; return o; };
  globalThis.__sb = { from: t => ({ ...reply(t === 'sr_members' ? rows : []), then: undefined }), auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user } }, error: null }) },
    rpc: (n, p) => { if (n !== 'sr_create') return reply([]); creates++; rows.push({ nick: p.p_nick, room: { id: 'room-000' + creates, name: p.p_name, code: 'K7MP2QXA', owner: 'u1' } }); return slow ? new Promise(() => {}) : reply('room-000' + creates); } };
  registerHooks({ resolve: (s, c, next) => (s.startsWith('https://esm.sh/') ? { url: s, format: 'module', shortCircuit: true } : next(s, c)),
    load: (u, c, next) => (u.startsWith('https://esm.sh/') ? { format: 'module', shortCircuit: true, source: 'export const createClient = () => globalThis.__sb;' } : next(u, c)) });
  const mk = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, append() {}, remove() {}, setAttribute() {}, addEventListener() {}, querySelector: () => mk(), querySelectorAll: () => [], focus() {}, set textContent(v) { toasts.push(v); }, get textContent() { return ''; } });
  const els = {}, app = mk(), body = Object.assign(mk(), { dataset: { view: 'room' } });
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 }; globalThis.addEventListener ??= () => {};
  globalThis.document = { body, documentElement: mk(), visibilityState: 'visible', addEventListener() {}, createElement: mk, querySelectorAll: () => [], querySelector: s => (s === '#app' ? app : s === '.dlg' ? null : (els[s] ||= mk())) };
  const wait = ms => new Promise(r => realTimeout(r, ms)), { room: openRoom } = await import('../public/js/views/room.js'), acct = await import('../public/js/lib/account.js');
  await acct.init(); await openRoom(); assert.match(app.innerHTML, /친구와 함께 공부하기/);
  const make = () => els['#sr-new'].onsubmit({ preventDefault() {}, target: { elements: { name: { value: '3반 독서실' }, nick: { value: '콕이' } } } });
  make(); await wait(120);
  assert.equal(creates, 1); assert.ok(toasts.some(t => /응답이 늦어/.test(t)), toasts.join('|')); assert.ok(!toasts.some(t => /만들어졌습니다/.test(t)));
  assert.match(app.innerHTML, /3반 독서실/, '이미 만들어진 방이 화면에 보이지 않음');
  toasts.length = 0; slow = false; make(); await wait(60); assert.equal(creates, 2); assert.ok(toasts.some(t => /만들어졌습니다/.test(t)), '한 번 늦은 뒤 단추가 잠김');
}
console.log('test-lane-19 ok');
process.exit(0);
