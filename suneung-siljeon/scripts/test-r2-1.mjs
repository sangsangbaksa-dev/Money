// 2차 레인 1: 체험 화면의 이미지 저장 안내가 글꼴 대기(Promise) 결과에 맞는지, 두 번 누름에도 한 장만 저장하는지 확인합니다.
// 실행: node suneung-siljeon/scripts/test-r2-1.mjs (브라우저 없이 가짜 DOM으로 click 처리기만 부릅니다)
import assert from 'node:assert/strict';

const clicks = [];
let fontState = 'ready', loadResolve, png = true;
const ctx = () => new Proxy({}, {
  get: (t, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
  set: (t, k, v) => { t[k] = v; return true; },
});
const els = {};
const el = key => els[key] ??= { textContent: '', isConnected: true, complete: true, naturalWidth: 0, scrollIntoView() {}, setAttribute() {}, focus() {}, dataset: {} };
const handlers = {};
globalThis.document = {
  body: { append() {} },
  createElement(tag) {
    if (tag === 'dialog') return { set innerHTML(v) {}, setAttribute() {}, dataset: {}, open: false, showModal() { this.open = true; }, querySelector: el, addEventListener: (t, f) => { handlers[t] = f; } };
    if (tag === 'canvas') return { getContext: ctx, toDataURL: () => png ? 'data:image/png;base64,AA' : 'data:,' };
    return { click() { clicks.push(this.download); }, remove() {} };
  },
  getElementById: () => null, querySelector: () => null, addEventListener() {},
  fonts: { check: () => fontState === 'ready', load: () => new Promise(r => { loadResolve = r; }) },
};
globalThis.window = { addEventListener() {} };
globalThis.location = { hash: '#trial', href: 'https://example.test/intro.html?set=20261223&subject=kor#trial' };
globalThis.history = { state: null };

const { initTrial } = await import('./retired-marking/intro/trial.js');
initTrial();
const save = { dataset: { act: 'save' }, isConnected: true };
const press = (detail = 1) => handlers.click({ detail, target: { closest: () => save } });
const receipt = el('.tr-receipt');
const tick = ms => new Promise(r => setTimeout(r, ms));

// 준비 화면에는 점수가 없어 초대장 이름으로 저장되지만, 안내는 누른 버튼(점수 카드 저장)을 따릅니다.
// 1) 글꼴이 준비돼 있으면 바로 저장하고 바로 안내합니다.
press();
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);
assert.equal(receipt.textContent, '점수 카드 다운로드를 요청했습니다.');

// 2) 같은 버튼의 두 번 누름 중 두 번째(detail 2)는 버립니다.
press(2);
assert.equal(clicks.length, 1);

// 3) 글꼴을 기다리는 동안에는 준비 중으로 안내하고, 다시 눌러도 한 장만 저장합니다. 저장이 끝나면 성공을 안내합니다.
clicks.length = 0; fontState = 'loading';
press();
assert.equal(clicks.length, 0);
assert.equal(receipt.textContent, '이미지를 준비하고 있습니다.');
press();
loadResolve([]); await tick(0);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);
assert.equal(receipt.textContent, '점수 카드 다운로드를 요청했습니다.');

// 4) 기다린 뒤 저장에 실패하면(Promise가 false) 실패를 안내합니다.
clicks.length = 0; png = false;
press();
loadResolve([]); await tick(0);
assert.equal(clicks.length, 0);
assert.equal(receipt.textContent, '이미지 저장에 실패했습니다. 화면을 캡처해 주세요.');

// 5) 바로 저장하다 실패하면(예외) 실패를 안내합니다.
fontState = 'ready';
press();
assert.equal(receipt.textContent, '이미지 저장에 실패했습니다. 화면을 캡처해 주세요.');

console.log('test-r2-1 통과');
