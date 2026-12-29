// 이어 묻기 칸(services/followup.js)과 사진 풀이의 "확인 필요" 처리 테스트. 화면은 필요한 만큼만 흉내 내고 바깥 요청은 하지 않아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-followup.mjs`
import assert from 'node:assert/strict';
const mem = new Map(); globalThis.MK_THINK_MS = 0;
globalThis.localStorage = { get length() { return mem.size; }, key: i => [...mem.keys()][i] ?? null, getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
// 흉내 낸 요소: 안쪽 요소는 이름으로 하나씩 만들어 두고 계속 같은 것을 돌려줘요
const el = () => { const kids = new Map(), e = { className: '', innerHTML: '', textContent: '', value: '', dataset: {}, isConnected: true, disabled: false, children: [], nextElementSibling: null, classList: { add() {}, remove() {}, contains: c => e.className.split(' ').includes(c) }, setAttribute() {}, append() {}, focus() { e.focused = true; }, addEventListener() {}, insertAdjacentHTML(_, h) { e.innerHTML += h; }, querySelector(s) { if (!kids.has(s)) kids.set(s, el()); return kids.get(s); }, querySelectorAll: () => [], after(x) { x.prev = e; e.nextElementSibling = x; }, remove() { e.isConnected = false; if (e.prev) e.prev.nextElementSibling = null; } }; return e; };
const body = el(); globalThis.document = { createElement: el, body, documentElement: el(), head: el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, activeElement: null };
globalThis.window = globalThis; const L = {}; globalThis.addEventListener = (n, f) => { (L[n] ||= new Set()).add(f); }; globalThis.removeEventListener = (n, f) => L[n]?.delete(f); const fire = n => [...(L[n] || [])].forEach(f => f({}));
globalThis.location = { hash: '', origin: 'http://x' }; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
let sent = [], reply = null; globalThis.fetch = async (u, o) => { assert.equal(String(u), 'api/ai', '바깥 요청 ' + u); sent.push(JSON.parse(o.body)); return reply(); };
const ok = o => () => ({ ok: true, status: 200, json: async () => o }), off = () => ({ ok: false, status: 502, json: async () => ({ error: '실패' }) });
const { followBox, followPayload, FOLLOW_MAX } = await import('../public/js/services/followup.js'), { aiLeft } = await import('../public/js/services/ai.js'), { parsePhoto } = await import('../public/js/domain/photo.js');
const { aiNotice } = await import('../public/js/services/ai-notice.js');
aiNotice.confirm = async () => true;
let pass = 0; const t = async (name, fn) => { mem.clear(); sent = []; await fn(); pass++; console.log(`  ok   ${name}`); };
const PREV = '1) 식을 세워요. 2) 완전제곱식으로 바꿔요.', send = async (box, q) => { const i = box.querySelector('input'); i.value = q; await box.querySelector('form').onsubmit({ preventDefault() {} }); return i; };

await t('보내는 내용: 길이를 줄이고, 연습 문제는 빼고, 주고받은 것은 마지막 두 번만', () => {
  const p = followPayload({ subject: '수학', topic: 'ㄱ'.repeat(900), prev: '앞의 풀이'.repeat(900) + '\n===\n연습 문제' }, 'ㄴ'.repeat(900), [1, 2, 3].map(n => ({ q: 'q' + n, a: 'a'.repeat(2000) })));
  assert.deepEqual([p.topic.length, p.prev.length, p.q.length, p.hist.length, p.hist[0].q, p.hist[0].a.length], [400, 2400, FOLLOW_MAX, 2, 'q2', 700]);
  assert.equal(followPayload({ prev: '풀이\n===\n연습 문제' }, 'q').prev, '풀이'); assert.equal('hist' in followPayload({ prev: 'a' }, 'q'), false);
});
await t('묻기: 답이 아래에 쌓이고, 다음 질문에는 앞에서 주고받은 것이 같이 감', async () => {
  const host = el(), got = [], box = followBox(host, { subject: '수학', topic: '최솟값', prev: PREV }, (q, a) => got.push([q, a])), left = aiLeft();
  reply = ok({ text: '<b>첫</b> 답' }); const i = await send(box, '2)번이 이해가 안 돼요'); assert.equal(sent[0].kind, 'follow'); assert.deepEqual(sent[0].payload, { subject: '수학', topic: '최솟값', prev: PREV, q: '2)번이 이해가 안 돼요' });
  const log = box.querySelector('.aiflog'); assert.ok(log.innerHTML.includes('&lt;b&gt;첫') && !log.innerHTML.includes('<b>첫')); assert.equal(i.value, ''); assert.equal(aiLeft(), left - 1); assert.match(box.querySelector('small').textContent, new RegExp(`${left - 1}번 남음`));
  reply = ok({ text: '둘째 답' }); await send(box, '그다음은요?'); assert.deepEqual(sent[1].payload.hist, [{ q: '2)번이 이해가 안 돼요', a: '<b>첫</b> 답' }]); assert.deepEqual(got.map(x => x[1]), ['<b>첫</b> 답', '둘째 답']);
});
await t('실패하면 적은 글이 남고 횟수를 쓰지 않음. 빈 질문은 보내지 않음', async () => {
  const box = followBox(el(), { prev: PREV }), left = aiLeft(); reply = off; const i = await send(box, '다시 알려 주세요'); assert.equal(i.value, '다시 알려 주세요'); assert.equal(box.querySelector('.aiflog').innerHTML, ''); assert.equal(aiLeft(), left);
  sent = []; await send(box, ' '); assert.equal(sent.length, 0);
});
await t('기다리는 동안 계정이 바뀌거나 칸이 사라지면 그리지 않음', async () => {
  const box = followBox(el(), { prev: PREV }); reply = () => { fire('md-user'); return ok({ text: '늦은 답' })(); }; await send(box, '질문입니다'); assert.equal(box.querySelector('.aiflog').innerHTML, '');
  const b2 = followBox(el(), { prev: PREV }); reply = () => { b2.remove(); return ok({ text: '늦은 답' })(); }; await send(b2, '질문입니다'); assert.equal(b2.querySelector('.aiflog').innerHTML, '');
});
await t('새 답이 오면 묻기 칸을 새로 바꾸고, 답이 없으면 치움', () => {
  const host = el(), a = followBox(host, { prev: PREV }), b = followBox(host, { prev: PREV + ' 새 답' }); assert.equal(a.isConnected, false); assert.equal(host.nextElementSibling, b); assert.equal(followBox(host, null), null); assert.equal(host.nextElementSibling, null); assert.equal(followBox(null, { prev: PREV }), null);
});
await t('사진 풀이: "확인 필요"가 붙은 풀이는 정답을 저장하지 않음', () => {
  const s = '문제: a\n1) 풀이\n**정답**: ③\n확인 필요: 풀이에서 나온 값과 고른 정답이 서로 다릅니다.\n===\n새 문제\n---\n정답: ②', r = parsePhoto(s); assert.equal(r.warn, true); assert.equal(r.k, ''); assert.ok(r.solve.includes('확인 필요'));
  const ok2 = parsePhoto(s.replace(/확인 필요.*\n/, '')); assert.equal(ok2.warn, false); assert.equal(ok2.k, '3');
  assert.equal(parsePhoto(s.replace(/확인 필요.*\n/, '').replace('정답: ②', '확인 필요: 이 문제의 풀이와\n정답: ②')).k, '3'); // 연습 문제 쪽 안내는 원래 문제 정답과 상관없어요
});
console.log(`FOLLOWUP OK (${pass})`);
process.exit(0); // 화면 모듈의 타이머가 남아 있어 끝나면 바로 닫아요
