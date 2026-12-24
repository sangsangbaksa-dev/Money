// 3차 레인 1: 체험 화면 접근성. 빈 안내(role=status)가 접근성 트리에서 빠지지 않는지,
// Web Audio가 없는 기기에서 키보드로 누른 '준비 방송 듣기'가 막혀도 포커스가 창 안에 남는지 확인합니다.
// 실행: node suneung-siljeon/scripts/test-r3-1.mjs (브라우저 없이 가짜 DOM으로 click 처리기만 부릅니다)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/intro/trial.css', import.meta.url), 'utf8');
const empty = css.match(/\.tr-msg:empty\s*\{([^}]*)\}/)?.[1] ?? '';
assert.ok(empty, '.tr-msg:empty 규칙이 있어야 합니다');
assert.doesNotMatch(empty, /display\s*:\s*none|visibility\s*:\s*hidden/, '빈 안내를 접근성 트리에서 빼면 새 문구를 못 읽습니다');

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

const { initTrial } = await import('../public/intro/trial.js');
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
