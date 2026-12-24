// 2차 레인 5: 2028 시간표의 시각 읽기와 저장 안내, 스타일 주소를 확인합니다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validClock, clockMinutes } from '../public/js/domain/data.js';

const pub = new URL('../public/', import.meta.url);
const src = fs.readFileSync(new URL('intro/plan.js', pub), 'utf8');
const pick = name => src.match(new RegExp(`^const ${name} = .*$`, 'm'))[0];
const { valid, hm, toMinutes } = new Function('validClock', 'clockMinutes',
  [pick('valid'), pick('hm'), pick('toMinutes')].join('\n') + '\nreturn { valid, hm, toMinutes };')(validClock, clockMinutes);

for (const t of ['08:40', '23:59', '00:00', '08:40:00', '19:05:30', '07:00:00.000']) assert.ok(valid(t), t);
for (const t of ['', '24:00', '8:40', '08:60', '08:40:60', '08:40:', 'ab:cd']) assert.ok(!valid(t), t);
assert.equal(toMinutes('08:40'), 520);
assert.equal(toMinutes('08:40:00'), 520);
assert.equal(toMinutes('19:05:30.123'), 1145);
assert.equal(hm('08:40:00'), '08:40');
assert.ok(!valid(null));

// savePlan이 Promise를 돌려주면 결과를 기다린 뒤 안내합니다.
assert.match(src, /await result/);

// 소개 페이지와 같은 캐시 주소로 공용 레이아웃을 불러옵니다.
const layout = doc => fs.readFileSync(new URL(doc, pub), 'utf8').match(/href="(intro\/layout\.css[^"]*)"/)[1];
assert.equal(layout('2028.html'), layout('intro.html'));
console.log('test-r2-5 OK');
