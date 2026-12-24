// 3차 레인 5: 2028 시간표의 시각 입력은 오류가 있을 때만 오류 문구를 설명으로 읽습니다.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const pub = new URL('../public/', import.meta.url);
const html = fs.readFileSync(new URL('2028.html', pub), 'utf8');
const src = fs.readFileSync(new URL('intro/plan.js', pub), 'utf8');

// 숨긴 요소도 aria-describedby로 직접 가리키면 화면낭독기가 읽으므로, 처음부터 연결해 두지 않습니다.
const tag = html.match(/<input id="day-start"[^>]*>/)[0];
assert.doesNotMatch(tag, /aria-describedby/);
assert.match(html, /<p id="day-error" hidden role="alert">/);

// render 안의 연결 줄을 떼어 내 가짜 입력란으로 돌려 봅니다.
const line = src.match(/^ {2}if \(ok\) input\.removeAttribute\('aria-describedby'\).*$/m)[0];
const run = new Function('ok', 'input', line);
const attrs = new Map();
const input = { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) };
run(false, input); assert.equal(attrs.get('aria-describedby'), 'day-error');
run(true, input); assert.equal(attrs.has('aria-describedby'), false);
console.log('test-r3-5 OK');
