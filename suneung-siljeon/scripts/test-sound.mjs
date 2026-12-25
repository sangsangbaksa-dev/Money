// node suneung-siljeon/scripts/test-sound.mjs
import assert from 'node:assert/strict';
import { SUBJECTS28, SUNEUNG_DAY28, subjectSpec } from '../public/js/domain/data.js';
import { prepSeconds, scriptFor, offsetOf } from '../public/js/lib/broadcast.js';
import { openBooklets, soundGroup } from '../public/js/lib/noise-effects.js';
import { broadcastSource, recordingFor } from '../public/js/lib/exam-recordings.js';
import { practiceName, followURL, signal } from '../public/js/lib/practice-voice.js';
import { DAY, setSys, SUBJ } from '../public/js/core/state.js';
import { readFile, readdir, stat } from 'node:fs/promises';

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
  assert.doesNotMatch(scriptFor(key).map(e => [e.text,e.audioText].join(' ')).join(' '), /제[12]선택|회수 시간은 2분|문형/);
  for(const cue of scriptFor(key)){assert.equal(cue.audioText,cue.text);assert.equal(cue.status,'추정');}
}
for(const key of ['tam1','tam2','lang2','naesin'])for(const sys of ['y27','y28'])assert.doesNotMatch(scriptFor(key,sys).find(e=>e.id==='w10').text,/문형/);
assert.equal(prepSeconds('tam2', { sys: 'y27', prep: 'pre' }), 60);
assert.equal(prepSeconds('kor', { prep: 'pre' }), 900);
for (const [key, n] of Object.entries({ kor: 2, math: 8, eng: 14, hist: 19, lang2: 32 })) {
  assert.equal(recordingFor(key, 'in').n, n);
  assert.equal(prepSeconds(key, { prep: 'in' }), key === 'kor' ? 1800 : 900);
  assert.equal(prepSeconds(key, { prep: 'pre' }), key === 'kor' ? 900 : 600);
}
assert.equal(prepSeconds('tam1', { sys: 'y28', prep: 'in' }), 600);
assert.equal(prepSeconds('tam2', { sys: 'y27', prep: 'in' }), 60);
assert.equal(prepSeconds('kor', { prep: '0' }), 0);
assert.equal(recordingFor('kor', 'start').n, 5);
assert.equal(recordingFor('eng', 'start'), undefined);
assert.equal(scriptFor('eng').find(e => e.id === 'start').bell, null);
assert.ok(recordingFor('kor', 'end').bellEnd < 6.45);
assert.equal(SUBJECTS28.lang2.start, '17:35');
const seats = Array.from({ length: 22 }, (_, i) => ({ dist: 1 + i % 3 }));
const turns = [], paper = { page1: {}, page2: {} };
openBooklets(seats, paper, .35, (_, cue) => turns.push(cue), 0);
assert.equal(new Set(turns.map(cue => cue.seat)).size, seats.length);
assert.ok(turns.at(-1).at - turns[0].at > 1.4);
openBooklets(seats, paper, 0, () => assert.fail('종이 소리 0%'), 0);
const group = soundGroup();
const waiting = group.play(new Promise(() => {}), () => assert.fail('취소 후에 재생됨'));
group.stop();
await waiting;

// 음성 파일과 오프라인 목록은 대본에서 도달하는 구간과 정확히 같아야 합니다.
const assets = new Set();
const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const cache = new Set([...sw.matchAll(/'sounds\/practice\/([\w-]+\.mp3)'/g)].map(m => m[1]));
for (const sys of ['y27', 'y28']) {
  for (const key of [...Object.keys(SUBJECTS28), 'naesin']) {
    for (const cue of scriptFor(key, sys)) {
      assert.equal(broadcastSource(key, cue, 'off'), 'none');
      if (key === 'eng' && cue.id === 'start') {
        assert.equal(broadcastSource(key, cue), 'none');
        assert.equal(practiceName(key, cue), null);
        continue;
      }
      assert.equal(broadcastSource(key, cue), 'practice');
      assert.equal(broadcastSource(key, cue, 'bell'), cue.bell ? 'bell' : 'none');
      const file = practiceName(key, cue) + '.mp3';
      assert.ok(cache.has(file), `${key} ${cue.id} ${file} 오프라인 목록 누락`);
      assets.add(file);
      const extra = followURL(key, cue);
      if (extra) assets.add(extra.split('/').at(-1));
      if (cue.id === 'start') assert.equal(extra, null);
      if (key.startsWith('tam') && !cue.id.startsWith('w')) {
        const prefix = sys === 'y27' ? 'choice' : key === 'tam1' ? 'social' : 'science';
        assert.equal(file, prefix + '-' + cue.id + '.mp3');
      }
    }
  }
}
assert.deepEqual(assets, cache);
const folder = new URL('../public/sounds/practice/', import.meta.url);
assert.deepEqual(new Set((await readdir(folder)).filter(f => f.endsWith('.mp3'))), assets);
for (const f of assets) assert.ok((await stat(new URL(f, folder))).size > 4096, f);
const context = {
  sampleRate: 24000,
  createBuffer: (_channels, n, rate) => ({ getChannelData: () => new Float32Array(n), duration: n / rate }),
};
const find = id => scriptFor('kor').find(e => e.id === id);
assert.equal(signal(context, find('w10')), null);
assert.ok(signal(context, find('w10'), true).duration < 1);
assert.ok(Math.abs(signal(context, find('start')).duration - 3.47) < .01);
assert.equal(signal(context, find('start')), signal(context, find('start')));
assert.equal(signal(context, scriptFor('eng').find(e => e.id === 'start')), null);

for(const invalid of ['constructor','__proto__','toString',{},null]){
  assert.equal(setSys(invalid),'y28');assert.equal(SUBJ(),SUBJECTS28);assert.equal(subjectSpec(invalid,'kor'),SUBJECTS28.kor);
  assert.equal(subjectSpec('y28',invalid),undefined);
}
setSys('y28');
assert.deepEqual(DAY('fourth').filter(x => x.key).map(x => x.key), ['hist', 'tam1', 'tam2']);
assert.equal(DAY('day5').at(-1).end, '18:05');
for (const scope of ['day', 'fourth', 'day5']) {
  const schedule = DAY(scope);
  for (const [i, slot] of schedule.entries()) {
    if (slot.brk) assert.equal(slot.min, minutes(schedule[i + 1].start) - minutes(schedule[i - 1].end));
    else assert.equal(minutes(slot.end) - minutes(slot.start), SUBJECTS28[slot.key].min);
  }
}
setSys('y27');
assert.deepEqual(DAY('fourth'), DAY());
assert.deepEqual(DAY('day5'), DAY());

console.log('SOUND OK');
