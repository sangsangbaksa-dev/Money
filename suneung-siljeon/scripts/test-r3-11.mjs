// 3차 레인 11: AI 코치 답이 늦게 왔을 때 화면 처리와 초점 (브라우저 없이 가짜 DOM으로)
// node suneung-siljeon/scripts/test-r3-11.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = new URL('../public/js/', import.meta.url);
const fn = (file, name, deps) => {
  const src = readFileSync(new URL(file, js), 'utf8');
  const start = src.indexOf(`export function ${name}(`), end = src.indexOf('\nexport ', start + 1);
  const body = src.slice(start, end < 0 ? undefined : end).replace('export function', 'return function');
  return new Function(...Object.keys(deps), body)(...Object.values(deps));
};
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const el = (extra = {}) => ({ hidden: true, innerHTML: '', dataset: {}, removed: false, focused: false, tabIndex: 0,
  remove() { this.removed = true; }, focus() { this.focused = true; }, insertAdjacentHTML() {}, ...extra });

// 화면을 하나 만들고, 답이 오기 전에 바꿀 수 있게 해요
const setup = recId => {
  const dom = {};
  const page = id => { const btn = el(), out = el(), box = el({ dataset: { rec: String(id) } }); return { '#aicoach': btn, '#coachout': out, '#coachbox': box }; };
  Object.assign(dom, page(recId));
  const $ = (s, root) => (root ? dom[s] : dom[s]) || null;
  let release; const wait = new Promise(r => { release = r; });
  const saved = [], document = { body: {} }; document.activeElement = document.body;
  const store = { get: (k, d) => (k === 'records' ? [{ id: 'A' }] : d), set: (k, v) => saved.push([k, v]) };
  const bind = fn('exam/coach.js', 'bindCoach', { $, store, toast: () => {}, isPlus: () => true, askAI: () => wait, rich: t => t, today: () => '2026-12-23',
    isObj, coachPayload: () => ({}), freeReady: () => true, FREE_DAYS: 7, document });
  return { dom, page, bind, saved, release, document };
};

{ // 다른 시험 결과 화면으로 옮긴 뒤 답이 오면: 기록에는 저장, 지금 화면에는 쓰지 않음
  const t = setup('A'); const rec = { id: 'A' };
  t.bind(rec); const click = t.dom['#aicoach'].onclick();
  Object.assign(t.dom, t.page('B'));
  t.release({ text: '코칭 A' }); await click;
  assert.equal(rec.coach, '코칭 A');
  assert.equal(t.saved.find(([k]) => k === 'records')?.[1][0].coach, '코칭 A', '기록에는 저장');
  assert.equal(t.dom['#coachout'].innerHTML, '', 'B 결과의 코치 칸에는 A 코칭을 쓰지 않음');
  assert.equal(t.dom['#coachout'].hidden, true);
}
{ // 같은 결과를 다시 연 경우: 새 화면에 보여 주고 새 버튼을 없앰
  const t = setup('A'); const rec = { id: 'A' };
  t.bind(rec); const click = t.dom['#aicoach'].onclick();
  Object.assign(t.dom, t.page('A'));
  t.release({ text: '코칭 A' }); await click;
  assert.equal(t.dom['#coachout'].innerHTML, '코칭 A');
  assert.equal(t.dom['#coachout'].hidden, false);
  assert.ok(t.dom['#aicoach'].removed, '다시 연 화면의 버튼도 없앰');
}
{ // 그대로 기다린 경우: 버튼이 사라지면서 초점이 코칭 칸으로 옮겨감
  const t = setup('A'); const rec = { id: 'A' }, btn = t.dom['#aicoach'], out = t.dom['#coachout'];
  t.bind(rec); const click = btn.onclick();
  t.release({ text: '코칭' }); await click;
  assert.ok(btn.removed);
  assert.equal(out.tabIndex, -1); assert.ok(out.focused, '초점이 body로 떨어지지 않음');
}
{ // 기다리는 동안 단원이나 메모를 적고 있었으면 커서를 빼앗지 않음
  const t = setup('A'), out = t.dom['#coachout'];
  t.bind({ id: 'A' }); const click = t.dom['#aicoach'].onclick();
  t.document.activeElement = { id: 'rmemo' };
  t.release({ text: '코칭' }); await click;
  assert.equal(out.innerHTML, '코칭'); assert.equal(out.focused, false, '적던 칸의 커서를 빼앗음');
}
for (const typing of [false, true]) { // 복기 질문도 같음: 누른 버튼에 있던 초점만 새 질문으로 옮김
  const btn = el(), out = el({ isConnected: true }), document = { body: {}, activeElement: btn };
  let release; const wait = new Promise(r => { release = r; });
  fn('exam/reflect.js', 'bindReflect', { askAI: () => wait, reflectPayload: () => ({wrong:[{q:3}]}), accountGuard: () => () => true, reflectBasis: () => 'fixture', freshReflect: () => true, esc: String, $$: () => [], document })(btn, out, { id: 'A', wrong: [{ q: 3 }] });
  const click = btn.onclick({ currentTarget: btn });
  if (typing) document.activeElement = { id: 'rmemo' };
  release({ questions: [{ q: 3, ask: '왜 골랐나요?' }] }); await click;
  assert.match(out.innerHTML, /왜 골랐나요/); assert.equal(out.focused, !typing);
}
{ // 실패(null)면 아무것도 바꾸지 않음
  const t = setup('A'); const rec = { id: 'A' };
  t.bind(rec); const click = t.dom['#aicoach'].onclick();
  t.release(null); await click;
  assert.equal(rec.coach, undefined); assert.equal(t.saved.length, 0); assert.equal(t.dom['#aicoach'].removed, false);
}
console.log('3차 레인 11 통과');
