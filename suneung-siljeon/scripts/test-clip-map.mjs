// 합성 문서와 메모리 파일만 사용한다. 실제 파일명·문제지·학생 기록은 읽지 않는다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ClipError } from '../public/js/lib/clip-document.js';
import { makeClipMap, readClipMap } from '../public/js/lib/clip-map.js';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = new Uint8Array([65, 66, 67, 68, 69, 70]).subarray(1, 5);
const doc = (data = bytes) => ({
  numPages: 4, fingerprints: ['synthetic-id'], name: 'private-name.pdf',
  async getData() { return data; },
});
const row = (number, page = 1) => ({ number, page, rect: { left: 0, top: .125, right: 1, bottom: .625 } });
const rows = [row(9999, 4), row(9999, 1), row(7, 2), row(1)];
const file = text => new Blob([text], { type: 'application/json' });
const json = object => file(JSON.stringify(object));
const book = doc();
const first = await makeClipMap(book, rows);
assert.ok(first instanceof Blob);
assert.equal(first.type, 'application/json');
assert.ok(first.size > 0 && first.size <= 16 * 1024);
const text = await first.text(), packet = JSON.parse(text);
assert.deepEqual(Object.keys(packet), ['format', 'version', 'pdf', 'rows', 'checksum']);
assert.equal(packet.format, 'suneung-clip-map');
assert.equal(packet.version, 1);
assert.equal(packet.pdf, sha(bytes));
assert.deepEqual(packet.rows, rows);
const { checksum, ...payload } = packet;
assert.equal(checksum, sha(JSON.stringify(payload)));
assert.doesNotMatch(text, /private-name|synthetic-id|blob:|data:|\/|\\/);

// PDF와 위치표의 이름이나 날짜가 달라도 같은 원문이면 읽는다. 이미 읽은 결과를 다시 사용하지 않는다.
const renamed = { ...doc(bytes.slice()), name: 'renamed.pdf', fingerprints: [null] };
const saved = new File([first], 'moved.json', { lastModified: 1 });
assert.equal(await (await makeClipMap(renamed, rows)).text(), text);
assert.deepEqual(await readClipMap(renamed, saved), rows);
const loaded = await readClipMap(book, first);
loaded[0].rect.top = .1;
assert.deepEqual(await readClipMap(book, first), rows);
const pending = structuredClone(rows);
const writing = makeClipMap(book, pending);
pending[0].rect.bottom = .91;
pending.reverse();
assert.equal(await (await writing).text(), text, '저장 버튼을 누른 시점의 선택 영역');

const fails = (promise, hint = /위치표/) => assert.rejects(promise, error =>
  error instanceof ClipError && hint.test(error.message) && error.message.length < 80 &&
  !error.message.includes('private-name'));
const changed = doc(bytes.slice());
await readClipMap(changed, first);
(await changed.getData())[bytes.length - 1] += 1;
await fails(readClipMap(changed, first), /다른 PDF/);
await fails(readClipMap({ ...book, numPages: 3 }, first), /쪽/);
await fails(makeClipMap({ ...book, numPages: 3 }, rows), /쪽/);
for (const faulty of [null, {}, doc(null), doc(new Uint8Array()), doc('private-name.pdf'),
  { ...book, numPages: NaN }, { ...book, get numPages() { throw Error('private-name.pdf'); } },
  { ...book, getData() { throw Error('private-name.pdf'); } }]) {
  await fails(makeClipMap(faulty, rows), /PDF/);
  await fails(readClipMap(faulty, first), /PDF/);
}

// 최대치에서도 비율을 생략하거나 반올림하지 않는다.
const full = Array.from({ length: 40 }, (_, i) => ({
  number: Math.min(i + 1, 25), page: 4,
  rect: { left: .012345678912345678, top: .23456789123456789, right: .912345678912345678, bottom: .98765432123456789 },
}));
const limit = await makeClipMap(book, full);
assert.ok(limit.size < 16 * 1024);
assert.deepEqual(await readClipMap(book, limit), full);
const whole = [{ number: 1, page: 1, rect: { left: 0, top: 0, right: 1, bottom: 1 } }];
assert.deepEqual(await readClipMap(book, await makeClipMap(book, whole)), whole);

let readCount = 0;
const untouched = { ...book, getData() { readCount++; return bytes; } };
const wrongRows = [
  null, {}, [], [null], [{}], [[row(1)]], [row(1), row(2), row(1)],
  [...full, row(25)], [...full.slice(0, 25), row(26)],
  ...[0, -1, 1.2, 10000, '1', null, true, NaN, Infinity].map(number => [row(number)]),
  ...[0, -1, 1.2, '1', null, true, Number.MAX_SAFE_INTEGER + 1].map(page => [row(1, page)]),
  [{ ...row(2), rect: null }], [{ ...row(2), rect: {} }],
  ...[{ left: -1e-9 }, { top: -.02 }, { bottom: 1.1 }, { right: 1.1 }, { left: 1 }, { top: .625 },
    { bottom: .01 }, { left: '0' }, { bottom: NaN }, { top: Infinity }, { right: true },
    { top: null }, { top: undefined }, { path: 'private-name.pdf' }]
    .map(rect => [{ ...row(1), rect: { ...row(1).rect, ...rect } }]),
  ...['name', 'seat', 'answer', 'score', 'title', 'url', 'path', 'time', 'student', 'personal', 'image']
    .map(key => [{ ...row(1), [key]: 'private-name.pdf' }]),
];
for (const bad of wrongRows) {
  await fails(makeClipMap(untouched, bad));
  const invalid = { ...payload, rows: bad };
  await fails(readClipMap(untouched, json({ ...invalid, checksum: sha(JSON.stringify(invalid)) })));
}
await fails(makeClipMap(untouched, new Array(4)));

// 깨진 파일이나 다른 종류의 JSON은 PDF 전체를 다시 읽기 전에 거른다.
const corrupted = structuredClone(packet);
corrupted.rows[0].rect.left = .01;
for (const wrong of [
  null, {}, file(''), file('x'.repeat(16 * 1024 + 1)), file(text.slice(0, -1)), file('%PDF'),
  Object.assign(file(text), { async text() { throw Error('private-name.pdf'); } }),
  json(null), json([]), json(''), json({}), json(payload), json(corrupted),
  json({ ...packet, format: 'other' }), json({ ...packet, title: 'private-name.pdf' }),
  json({ ...packet, checksum: '0'.repeat(64) }), json({ ...packet, pdf: packet.pdf.slice(0, 48) }),
  file(text.replace('"rows":', '"rows":"private-name.pdf","rows":')),
  file(text.replace('"number":9999', '"number":1,"number":9999')),
  file(text.replace('"rect":', '"__proto__":{},"rect":')),
]) await fails(readClipMap(untouched, wrong));
await fails(readClipMap(untouched, json({ ...packet, version: 2 })), /버전/);
await fails(readClipMap(untouched, json({ ...packet, version: '1' })), /버전/);
assert.equal(readCount, 0);
console.log('위치표 검사 통과 · 같은 원본, 다쪽 순서, 25문항·40영역, 손상·다른 PDF·추가 정보 차단');
