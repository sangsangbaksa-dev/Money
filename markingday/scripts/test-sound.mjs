// node markingday/scripts/test-sound.mjs
import assert from 'node:assert/strict';
import { SUBJECTS28, SUNEUNG_DAY28 } from '../public/js/domain/data.js';
import { prepSeconds, scriptFor, offsetOf } from '../public/js/lib/broadcast.js';
import { openBooklets, soundGroup } from '../public/js/lib/noise-effects.js';
import { recordingFor } from '../public/js/lib/exam-recordings.js';

const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
for (const { key, start, end } of SUNEUNG_DAY28.filter(s => s.key)) {
  const { min } = SUBJECTS28[key];
  assert.equal(minutes(end) - minutes(start), min);
  const times = scriptFor(key).map(e => offsetOf(e, min * 60));
  assert.deepEqual([...times].sort((a, b) => a - b), times);
  assert.equal(times.filter(t => t === 0).length, 1);
  assert.equal(times.at(-1), min * 60);
}
for (const key of ['tam1', 'tam2']) {
  assert.equal(SUBJECTS28[key].q, 25);
  assert.equal(SUBJECTS28[key].min, 40);
  assert.equal(prepSeconds(key, { sys: 'y28', prep: 'pre' }), 600);
  assert.doesNotMatch(scriptFor(key).map(e => e.text).join(' '), /제[12]선택|회수 시간은 2분/);
}
assert.equal(prepSeconds('tam2', { sys: 'y27', prep: 'pre' }), 60);
assert.equal(prepSeconds('kor', { prep: 'pre' }), 900);
assert.equal(prepSeconds('kor', { prep: '0' }), 0);
assert.equal(recordingFor('kor', 'start').n, 5);
assert.equal(recordingFor('eng', 'start'), undefined);
assert.equal(scriptFor('eng').find(e => e.id === 'start').bell, null);
assert.ok(recordingFor('kor', 'end').bellEnd < 6.45);
assert.equal(SUBJECTS28.lang2.start, '17:35');
const seats = Array.from({ length: 22 }, (_, i) => ({ dist: 1 + i % 3 }));
const turns = [], paper = { page1: {} };
openBooklets(seats, paper, .35, (_, cue) => turns.push(cue), 0);
assert.equal(new Set(turns.map(cue => cue.seat)).size, seats.length);
assert.ok(turns.at(-1).at - turns[0].at > 1.4);
openBooklets(seats, paper, 0, () => assert.fail('종이 소리 0%'), 0);
const group = soundGroup();
const waiting = group.play(new Promise(() => {}), () => assert.fail('취소 후에 재생됨'));
group.stop();
await waiting;
console.log('SOUND OK');
