// 가입·전송·인쇄 안내 확인: 간편 로그인 체크, 가입 문구, 명단 안내, AI 전송 창, 실전쌤 화면, 확인 문항 인쇄, 처리방침
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-notice.mjs`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (s, c, next) => (s.startsWith('https://esm.sh/') ? { url: 'fake:sb', shortCircuit: true } : s.endsWith('/config.js') ? { url: 'fake:cfg', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'fake:sb' ? { format: 'module', source: 'export const createClient = () => globalThis.fakeServer();', shortCircuit: true }
    : u === 'fake:cfg' ? { format: 'module', source: "export const CONFIG = { SUPABASE_URL: 'https://fake.invalid', SUPABASE_ANON_KEY: 'k' };", shortCircuit: true } : next(u, c)),
});

const noop = () => {}, els = {}, many = {}, mem = {}, calls = [], made = [], shown = [];
const cls = () => ({ add: noop, remove: noop, toggle: noop, contains: () => false });
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', checked: false, hidden: false, disabled: false, isConnected: true, offsetWidth: 0, classList: cls(), style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, getAttribute: () => null, append: noop, appendChild: noop, remove() { this.isConnected = false; }, before: noop, after: noop, closest: () => null, addEventListener: noop, removeEventListener: noop,
  insertAdjacentHTML: noop, scrollIntoView: noop, focus() { document.activeElement = this; }, querySelector: () => null, querySelectorAll: () => [], ...o });
const memory = () => ({ getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } });
globalThis.localStorage = memory(); globalThis.sessionStorage = memory();
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
Object.assign(globalThis, { window: globalThis, location: { hash: '#account', href: 'http://x/#account', pathname: '/', search: '?auth=login', origin: 'http://x' }, history: { state: null, replaceState: noop },
  addEventListener: noop, removeEventListener: noop, scrollTo: noop, matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }) });
globalThis.document = { querySelector: s => els[s] || null, querySelectorAll: s => many[s] || [], getElementById: id => els['#' + id] || null, createElement: () => { const d = fakeEl(), parts = {}; d.querySelector = s => (parts[s] ||= fakeEl()); made.push(d); return d; },
  addEventListener: noop, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), activeElement: null };
els['#app'] = fakeEl({ append: d => shown.push(d) }); els['#tabs'] = fakeEl();
globalThis.fakeServer = () => ({ auth: { onAuthStateChange: noop, getSession: async () => ({ data: { session: null } }), signInWithPassword: async () => { calls.push('login'); return { data: {} }; }, signInWithOAuth: async ({ provider }) => { calls.push('social:' + provider); return {}; } } });
globalThis.fetch = async (u, o) => (String(u).includes('/auth/v1/settings') ? { ok: true, json: async () => ({ external: { google: true } }) }
  : o?.method === 'HEAD' ? { ok: true, headers: { get: () => 'openai-v1' } } : { ok: false, json: async () => ({}) });

const pub = f => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'), plain = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const wait = async ok => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 2)); assert.ok(ok(), '기다리던 상태가 되지 않음'); };
let pass = 0; const test = async (name, f) => { await f(); pass++; console.log('  ok   ' + name); };

// 로그인·가입 폼에서 실제로 쓰는 칸만 흉내 내요
const { account } = await import('../public/js/views/account.js');
function form(up) {
  const button = fakeEl({ dataset: { social: 'google' } }), submit = fakeEl(), box = fakeEl(), error = fakeEl();
  const section = fakeEl({ hidden: true, querySelector: () => box, querySelectorAll: () => [button] });
  const input = name => fakeEl({ name, value: '' });
  const elements = { email: input('email'), pw: input('pw'), agree: input('agree'), namedItem: () => null, ...(up ? { pw2: input('pw2'), name: input('name'), kind: { value: 'student' } } : {}) };
  const tab = m => fakeEl({ dataset: { mode: m } }), tabs = [tab('up'), tab('in')];
  const f = fakeEl({ elements, dataset: {}, querySelector: s => (s === '.access-social' ? section : s === 'button[type=submit]' ? submit : fakeEl({ dataset: { student: '' } })), querySelectorAll: s => (s === '[data-mode]' ? tabs : []) });
  for (const s of ['.access-poster h2', '.access-heading p', '.access-example', '.access-demo', '.access-sample', '.access-demo span', '.access-sample b', '.access-sample small']) els[s] = fakeEl();
  els['#auth'] = f; els['#autherr'] = error; els['#reset'] = up ? null : fakeEl();
  return { f, button, section, error, elements, tabs };
}
const html = () => els['#app'].innerHTML, agreeText = '만 14세 이상이며 이용약관에 동의합니다.';

await test('로그인 탭: 간편 로그인은 체크를 받은 뒤 진행하고, 이메일 로그인은 체크 없이 됨', async () => {
  const L = form(false); account();
  const social = html().match(/<section class="access-social"[\s\S]*?<\/section>/)[0];
  assert.ok(plain(social).includes(agreeText)); assert.match(social, /name="agree"/); assert.ok(social.indexOf('name="agree"') < social.indexOf('<div></div>'), '체크 칸이 단추보다 앞');
  assert.match(plain(social), /처음 쓰는 계정이면 가입까지 함께 됩니다/); assert.match(social, /privacy\.html/); assert.doesNotMatch(html(), /것으로 봅니다/);
  assert.equal(html().match(/name="agree"/g).length, 1); assert.doesNotMatch(social, /required/);
  await wait(() => !L.section.hidden);
  await L.button.onclick(); assert.deepEqual(calls, []); assert.match(L.error.textContent, /약관/); assert.equal(document.activeElement, L.elements.agree);
  L.elements.agree.checked = true; await L.button.onclick(); assert.deepEqual(calls, ['social:google']);
  L.elements.agree.checked = false; L.elements.email.value = 'demo@example.invalid'; L.elements.pw.value = 'local-test-only';
  await L.f.onsubmit({ preventDefault: noop }); assert.deepEqual(calls, ['social:google', 'login']);
});
await test('가입 탭: 체크 문구와 처리방침 안내가 나뉘어 있고, 체크 없이는 가입·간편 로그인이 안 됨', async () => {
  const before = els['#auth'], U = form(true); els['#auth'] = before;
  const tab = before.querySelectorAll('[data-mode]')[0]; els['#auth'] = U.f; tab.onclick(); calls.length = 0;
  const label = html().match(/<label class="access-agree">[\s\S]*?<\/label>/)[0];
  assert.equal(plain(label).trim(), agreeText); assert.doesNotMatch(label, /privacy\.html/); assert.match(label, /required/); assert.equal(html().match(/name="agree"/g).length, 1);
  assert.match(html(), /<p class="access-privacy[^>]*>[^<]*<a href="privacy\.html"[^>]*>개인정보 처리방침<\/a>/); assert.equal(html().match(/class="access-privacy/g).length, 1);
  await wait(() => !U.section.hidden);
  await U.button.onclick(); assert.deepEqual(calls, []); assert.match(U.error.textContent, /약관/);
  Object.assign(U.elements.email, { value: 'demo@example.invalid' }); U.elements.pw.value = U.elements.pw2.value = 'local-test-only'; U.error.textContent = '';
  await U.f.onsubmit({ preventDefault: noop }); assert.deepEqual(calls, []); assert.match(U.error.textContent, /약관/);
});
await test('가입 단추와 간편 로그인 단추가 처리방침 안내와 이어지고, 체크 오류가 간편 로그인 칸 안에서도 오류 색으로 보임', () => {
  const s = pub('js/views/account.js'), css = pub('css/access.css');
  assert.match(html(), /<button class="btn pri big" type="submit" aria-describedby="access-privacy">/); assert.equal(html().match(/id="access-privacy"/g).length, 1);
  assert.match(s, /data-social="\$\{k\}" aria-describedby="access-privacy"/); assert.match(css, /\.access-social p:not\(\.auth-err\)\{/); assert.doesNotMatch(css, /\.access-social p\{/);
});
await test('명단 일괄 등록 칸 바로 위에 동의 안내가 보임', () => {
  const card = pub('js/views/academy.js').match(/<h3>명단 일괄 등록<\/h3>[\s\S]*?<textarea id="acpaste"/)[0];
  assert.match(card, /필요한 동의를 받은 뒤 등록해 주세요\. 만 14세 미만 학생은 보호자\(법정대리인\)의 동의를 받아야 합니다\./); assert.match(card, /연락처는 비워 두어도 채점할 수 있습니다/);
});
await test('AI 전송 창: 안내가 펼쳐져 있고, 받는 곳과 자료 권한 안내가 체크 칸보다 앞에 있음', async () => {
  const { aiNotice } = await import('../public/js/services/ai-notice.js'); made.length = 0;
  const answer = aiNotice.confirm('ask', { question: '가상 질문' }); await wait(() => made.length);
  const d = made[0], h = d.innerHTML; assert.match(h, /<details open>/);
  for (const t of ['받는 곳: OpenAI OpCo, LLC', '최대 30일', '직접 만들었거나 이용할 권한이 있는 자료만 보내 주세요.']) assert.ok(h.includes(t) && h.indexOf(t) < h.indexOf('type="checkbox"'), t);
  // 창이 열릴 때 화면 읽기 프로그램이 보낼 내용과 받는 곳을 함께 읽습니다.
  for (const id of h.match(/aria-describedby="([^"]+)"/)[1].split(' ')) assert.ok(h.includes(`id="${id}"`), id); assert.match(h, /aria-describedby="ai-payload ai-key"/);
  d.cancel(); assert.equal(await answer, false);
});
await test('실전쌤 화면 제목 아래에 생성형 AI 안내가 한 번 나옴', () => {
  const s = pub('js/views/ai-hub.js'), hub = s.slice(s.indexOf('export function aiHub'));
  assert.equal((hub.match(/생성형 AI\(OpenAI\)로 답을 만듭니다/g) || []).length, 1); assert.ok(hub.indexOf('생성형 AI') > hub.indexOf('pageTitle(') && hub.indexOf('생성형 AI') < hub.indexOf('aipair'));
});
await test('확인 문항 인쇄물과 재시험 인쇄물에 AI가 만든 문항이라는 표시가 한 번씩 있음', async () => {
  const { aiNotice } = await import('../public/js/services/ai-notice.js'), keep = aiNotice.confirm, fetched = globalThis.fetch; aiNotice.confirm = async () => true;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ text: '1. 오해\n2. 짚을 말\n3. 확인 문항\n가상 문항\n---\n정답 1' }) });
  const { wireCrowd } = await import('../public/js/views/academy-crowd.js');
  mem['md.acq'] = JSON.stringify({ x: ['가상 문항 글 하나', '가상 문항 글 둘'] });
  const st = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, name: '가상 ' + id })), x = { id: 'x', title: '가상 시험', subject: '수학', n: 2, answers: [1, 1], points: [50, 50] };
  const print = fakeEl({ addEventListener(k, f) { this['on' + k] = f; } }), host = fakeEl({ querySelector: s => (s === '[data-mrp]' ? print : null) }), b = fakeEl({ dataset: { mr: '1' } });
  els['#acmr1'] = host; many['[data-mr]'] = [b]; shown.length = 0;
  wireCrowd({ org: { name: '가상 학원' }, cls: { name: '가상 반', grade: '' } }, x, { got: st.map(s => ({ s, r: { answers: [2, 1], score: 50 } })) });
  await b.onclick(); assert.match(host.innerHTML, /확인 문항만 인쇄/); globalThis.print = noop; print.onclick();
  assert.equal(shown.length, 1); assert.match(shown[0].innerHTML, /가상 문항/); assert.equal(shown[0].innerHTML.match(/AI가 만든 문항입니다\./g).length, 1); assert.doesNotMatch(shown[0].innerHTML, /정답 1/);
  assert.equal(pub('js/views/academy-types.js').match(/AI가 만든 문항입니다\./g).length, 1);
  aiNotice.confirm = keep; globalThis.fetch = fetched;
});
await test('시험지 올리기 안내에 직접 만들었거나 허락받은 시험지만 올려 달라는 말이 있음', async () => {
  const { tagField } = await import('../public/js/views/academy-types.js');
  assert.match(plain(tagField({ tags: [] })), /직접 만들었거나 이용 허락을 받은 시험지만 올려 주세요\. 전송에 동의하면/);
});
await test('처리방침이 앱의 실제 동작과 같음', async () => {
  const p = pub('privacy.html'), t = plain(p), { isSyncKey } = await import('../public/js/lib/account.js');
  for (const k of ['quiz', 'vocab', 'summary', 'essay']) assert.ok(isSyncKey('ai2.' + k), k); assert.match(t, /퀴즈, 단어장, 요약과 첨삭 결과도 내 계정에 저장/);
  assert.match(pub('js/lib/account.js'), /https:\/\/esm\.sh\//); assert.match(pub('index.html'), /cdn\.jsdelivr\.net/); assert.match(t, /글꼴은 jsDelivr에서, 로그인 기능 파일은 esm\.sh에서/);
  const root = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.match(root('supabase/migrations/006_study_rooms.sql'), /returns table \(mid text, nick text, badges int, today int, week int/); assert.match(t, /닉네임, 오늘과 이번 주 공부 시간, 배지 수/);
  assert.match(root('api/ai.js'), /MEMO_MS = 7 \* 864e5/); assert.match(t, /서버 메모리에 최대 7일/); assert.match(root('api/ai.js'), /who = me\.id \? `u:\$\{me\.id\}`/); assert.match(t, /같은 회원에게는 같은 값/);
  assert.match(t, /싱가포르에 있는 서버/); assert.match(t, /미국에 있는 서버/); assert.match(t, /이름은 선택 항목/); assert.match(t, /계정 종류\(학생 또는 학원\)/);
  // 불러온 방송 파일은 로그아웃할 때 지우는 자료에 들어 있지 않습니다.
  assert.doesNotMatch(pub('js/lib/exam-recordings.js'), /md-wipe|onLocalWipe/); assert.match(pub('js/services/broadcast-panel.js'), />녹음 삭제</); assert.match(t, /방송 파일은 로그아웃해도 그 기기에 남으며, 시험장 소리 설정의 ‘녹음 삭제’로/);
  assert.doesNotMatch(t, /[[\]]/); assert.doesNotMatch(t, /탈퇴 (버튼|단추|메뉴)/);
});
console.log(`R2 NOTICE OK · ${pass}개`);
process.exit(0);
