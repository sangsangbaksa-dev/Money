// 3차 레인 1: 체험 화면 접근성. 빈 안내(role=status)가 접근성 트리에서 빠지지 않는지,
// Web Audio가 없는 기기에서 키보드로 누른 '준비 방송 듣기'가 막혀도 포커스가 창 안에 남는지 확인합니다.
// 실행: node suneung-siljeon/scripts/test-r3-1.mjs (브라우저 없이 가짜 DOM으로 click 처리기만 부릅니다)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./retired-marking/intro/trial.css', import.meta.url), 'utf8');
const empty = css.match(/\.tr-msg:empty\s*\{([^}]*)\}/)?.[1] ?? '';
assert.ok(empty, '.tr-msg:empty 규칙이 있어야 합니다');
assert.doesNotMatch(empty, /display\s*:\s*none|visibility\s*:\s*hidden/, '빈 안내를 접근성 트리에서 빼면 새 문구를 못 읽습니다');

// 고른 버튼을 색으로만 알리지 않게: class의 on과 aria-pressed가 같은 조건이어야 합니다
const view = n => readFileSync(new URL(`../public/js/views/${n}.js`, import.meta.url), 'utf8');
// 오답노트는 복습 상태와 과목을 두 템플릿으로 반복합니다. 실제 버튼 전체와 선택창은 test-study-growth.mjs에서 검사합니다.
// 덱 전체와 개별 덱은 같은 버튼으로 만듭니다. 별도 모듈로 나눈 덱·퀴즈와 긴 목록의 선택 상태도 확인합니다.
const PICKS = { academy: 4, 'academy-exam': 1, notes: 2, cards: 4, 'card-library': 1, 'card-quiz': 1, study: 2, room: 3, course: 1 };
for (const [n, count] of Object.entries(PICKS)) {
  const tags = [...view(n).matchAll(/<button [^`]*?class="(?:chipb )?\$\{(.+?) \? '(on)?' : '(?:on)?'\}"[^`]*?>/g)];
  assert.equal(tags.length, count, `${n}.js 고르는 버튼 수`);
  for (const [tag, cond, on] of tags) assert.ok(tag.includes(`aria-pressed="\${${on ? cond : '!' + cond}}"`), `${n}.js: ${tag}`);
}
for (const type of ['data-st=', 'data-s=', 'data-filter=']) assert.ok(view('notes').includes(type), '오답 필터 ' + type);
for (const n of ['room', 'course']) assert.match(view(n), /toggle\('on', x === b\); x\.setAttribute\('aria-pressed', String\(x === b\)\)/, `${n}.js 누를 때도 함께 바뀜`);
// 창은 이름이 있는 dialog이고, 닫으면 누르던 버튼으로 초점이 돌아갑니다
for (const [n, id, btn] of [['cards', 'fcnewh', 'fcnew'], ['room', 'srnickh', 'sr-nick']]) {
  assert.ok(view(n).includes(`role="dialog" aria-modal="true" aria-labelledby="${id}"><h3 id="${id}">`), `${n}.js 창 이름`);
  assert.ok(view(n).includes(`.cancel = () => $('#${btn}')?.focus(`), `${n}.js 초점 되돌리기`);
}

const els = {}, handlers = {};
const el = key => els[key] ??= {
  key, textContent: '', innerHTML: '', hidden: false, disabled: false, isConnected: true, dataset: {},
  scrollIntoView() {}, setAttribute() {}, focus() { document.activeElement = this; },
};
globalThis.document = {
  activeElement: null,
  body: { append() {} },
  createElement: () => ({ set innerHTML(v) {}, setAttribute() {}, dataset: {}, open: false, showModal() { this.open = true; }, querySelector: el, querySelectorAll: () => [], addEventListener: (t, f) => { handlers[t] = f; } }),
  getElementById: () => null, querySelector: () => null, addEventListener() {},
};
globalThis.window = { addEventListener() {} };
globalThis.location = { hash: '#trial', href: 'https://example.test/intro.html#trial' };
globalThis.history = { state: null };

const { deckBar } = await import('../public/js/views/card-library.js');
const decks = ['가', '나', '다'].map(name => ({ id: name, name }));
for (const selected of ['', '가', '나']) {
  const chips = deckBar(decks.slice(0, 2), selected);
  assert.equal(chips.match(/aria-pressed="true"/g)?.length, 1);
  assert.ok(chips.includes(`data-dk="${selected}" aria-pressed="true"`));
  const menu = deckBar(decks, selected);
  assert.equal(menu.match(/ selected>/g)?.length, 1);
  assert.ok(menu.includes(`value="${selected}" selected>`));
}

const { initTrial } = await import('./retired-marking/intro/trial.js');
initTrial();
const sample = el('[data-act="preview"]'), sound = el('[data-act="sound"]');
sample.dataset.act = 'preview';
sample.focus();
handlers.click({ detail: 0, target: { closest: () => sample } });
assert.equal(sample.disabled, true, 'Web Audio가 없으면 무음으로 바뀌어 듣기 버튼이 막힙니다');
assert.equal(document.activeElement, sound, '막힌 버튼 대신 소리 버튼으로 포커스를 옮깁니다');
assert.equal(el('.tr-msg').textContent, '이 기기에서는 무음으로 진행합니다.');

// 포커스가 다른 곳이면 옮기지 않습니다.
sound.dataset.act = 'sound';
handlers.click({ detail: 0, target: { closest: () => sound } }); // 소리 켜기 → 듣기 버튼 다시 열림
assert.equal(sample.disabled, false);
el('.tr-body').focus();
handlers.click({ detail: 0, target: { closest: () => sound } }); // 무음
assert.equal(sample.disabled, true);
assert.equal(document.activeElement, el('.tr-body'));
console.log('test-r3-1 통과');
