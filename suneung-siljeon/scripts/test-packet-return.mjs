// 가상 배부표만 사용한다. 다운로드는 메모리의 링크와 타이머로 관찰한다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parsePackets } from '../public/intro/packet-input.js';
import { makeReturnFile, readReturnFile, saveReturnFile, compareReturn } from '../public/js/lib/packet-return.js';

const row = (seat, ...numbers) => ({ seat, numbers });
const sequence = (size, from = 1) => Array.from({ length:size }, (_, i) => from + i);
const valid = [row(1,2,5,13), row(4,2,13), row(7,5,10), row(5000,9999)];
const responses = parsePackets({mode:'wrong',text:'7 5\n04 -\n1 13,2'}).rows;
const example = compareReturn([...valid].reverse(), [...responses].reverse());
assert.deepEqual(example, {
  students:[
    {seat:1,assigned:[2,5,13],wrong:[2,13],fixed:[5]},
    {seat:4,assigned:[2,13],wrong:[],fixed:[2,13]},
    {seat:7,assigned:[5,10],wrong:[5],fixed:[10]},
    {seat:5000,assigned:[9999],wrong:null,fixed:null},
  ],
  questions:[
    {number:2,assigned:2,submitted:2,wrong:1},
    {number:5,assigned:2,submitted:2,wrong:1},
    {number:10,assigned:1,submitted:1,wrong:0},
    {number:13,assigned:2,submitted:2,wrong:1},
    {number:9999,assigned:1,submitted:0,wrong:0},
  ],
  personal:[row(1,2,13),row(7,5)],
});
const round2 = await readReturnFile(await makeReturnFile(example.personal));
assert.deepEqual(round2, [row(1,2,13),row(7,5)]);
assert.deepEqual(compareReturn(round2, [row(1,13)]).personal, [row(1,13)]);
const perfect = compareReturn(valid, valid.map(r => row(r.seat)));
assert.deepEqual(perfect.personal, []);
assert.ok(perfect.questions.every(q => q.wrong === 0 && q.submitted === q.assigned));
assert.deepEqual(compareReturn(valid, valid).personal, valid);
example.students[0].wrong.length = 0;
example.students[0].assigned.length = 0;
assert.deepEqual(example.personal, round2);
assert.deepEqual(valid[0],row(1,2,5,13));
assert.deepEqual(responses[0],row(1,2,13));

const full = sequence(100,4901).map(seat => row(seat,...sequence(25,9975)));
const big = await makeReturnFile(full);
assert.ok(big.size <= 16 * 1024);
assert.deepEqual(await readReturnFile(big), full);
const partial = compareReturn(full,[row(5000,9999)]);
assert.equal(partial.students.filter(r => r.wrong === null && r.fixed === null).length, 99);
assert.deepEqual(partial.questions.at(-1), {number:9999,assigned:100,submitted:1,wrong:1});
assert.deepEqual(partial.personal,[row(5000,9999)]);

const pending = structuredClone(valid);
const made = makeReturnFile(pending);
pending[0].numbers.pop();
const file = await made;
assert.ok(file instanceof Blob);
assert.equal(file.type, 'application/json');
const text = await file.text(), data = JSON.parse(text);
const { checksum, ...payload } = data;
assert.deepEqual(payload, {format:'suneung-packet-return',version:1,personal:valid});
assert.equal(checksum, createHash('sha256').update(JSON.stringify(payload)).digest('hex'));
assert.equal(text, await (await makeReturnFile([...valid].reverse())).text());
assert.deepEqual(await readReturnFile(new File([file],'별도이름.json',{lastModified:1})),valid);
const read = await readReturnFile(file);
read[0].numbers.pop();
assert.deepEqual(await readReturnFile(file), valid);

const brief = e => e instanceof Error && e.message.length < 85 && /[가-힣]/.test(e.message) &&
  !/개인자료|검사문구|2727/.test(e.message);
const json = obj => new Blob([JSON.stringify(obj)],{ type:'application/json' });
const bad = [
  null, {}, [], [null], [[]], [{}], new Array(1), [row(1,2),row(1,5)],
  [row(1,13,2)], [row(1,2,2)], [row(1,...sequence(26))], [...full,row(1,9999)],
  [row(1,...sequence(25)),row(2,26)], [{seat:1,numbers:'1'}], [{seat:1,numbers:null}],
  ...[true,'1',0,-1,1.2,null,NaN,Infinity,5001].map(n => [row(n,2)]),
  ...[true,'2',0,-1,1.2,null,NaN,Infinity,10000].map(n => [row(1,n)]),
  ...['name','id','title','answers','points','school','created','assigned','order','wrong','submitted','fixed']
    .map(key => [{...row(1,2),[key]:'개인자료'}]),
  [{ seat:1, get numbers() { throw Error('개인자료'); } }],
  [Object.defineProperty(row(1,2),'title',{value:'개인자료'})],
  Object.assign([row(1,2)],{name:'개인자료'}),
  [{seat:1,numbers:Object.assign([2],{answer:1})}],
];
for (const invalid of bad) {
  await assert.rejects(makeReturnFile(invalid),brief);
  assert.throws(() => compareReturn(invalid, responses),brief);
  assert.throws(() => compareReturn(valid, invalid),brief);
}
await assert.rejects(makeReturnFile([row(1)]),brief);
assert.throws(() => compareReturn([row(1)], [row(1)]),brief);
for (const wrong of [[row(2727)], [row(7,2)], [row(4),row(1,2727)], [row(1,2),row(7),row(7,5)]]) {
  assert.throws(() => compareReturn(valid, wrong), brief);
}

const metadata = { ...data, name:'개인자료' };
const modified = structuredClone(data);
modified.personal[0].numbers[0] = 1;
let opened = false;
const large = Object.assign(new Blob([' '.repeat(16 * 1024 + 1)]), {text() { opened = true; }});
for (const invalid of [
  null, {}, new Blob(), large, new Blob(['%PDF']), new Blob([text.slice(0,-1)]), json([]), json(null),
  json(metadata), json(modified), json({ ...data, version:2 }), json({ ...data, format:'suneung-clip-map' }),
  json({ ...data, checksum:'0'.repeat(64) }), json({ ...data, checksum:'개인자료' }), json(payload),
  json({ ...data, personal:[row(1)] }), json({ ...data, personal:[{...row(1,2),name:'개인자료'}] }),
  new Blob([text.replace('"seat":1,','"seat":2727,"seat":1,')]),
  new Blob([text.replace('"personal":','"personal":[],"personal":')]),
  new Blob([text.replace('"numbers":','"__proto__":{},"numbers":')]),
  Object.assign(new Blob([text]),{async text() { throw Error('개인자료'); }}),
]) await assert.rejects(readReturnFile(invalid),brief);
assert.equal(opened,false);

// 명시적 호출만 다운로드한다. 저장 전에 취소하거나 선택을 바꾸면 파일도 임시 주소도 남기지 않는다.
const old = {timer:globalThis.setTimeout,doc:globalThis.document,create:URL.createObjectURL,revoke:URL.revokeObjectURL};
const timers = [], urls = new Map(), clicks = [];
let created = 0, failClick = false;
try {
  URL.createObjectURL = blob => {
    const url = 'blob:unit-' + ++created;
    urls.set(url,blob);
    return url;
  };
  URL.revokeObjectURL = url => assert.equal(urls.delete(url),true);
  globalThis.setTimeout = (fn,ms) => { assert.ok(ms > 0 && ms <= 30000); timers.push(fn); };
  globalThis.document = { createElement(tag) {
    assert.equal(tag,'a');
    return {click() {
      if (failClick) throw Error('검사문구');
      clicks.push({name:this.download,file:urls.get(this.href)});
    }};
  }};
  assert.equal(await saveReturnFile(valid, () => false), false);
  let live = true;
  const interrupted = saveReturnFile(valid, () => live);
  live = false;
  assert.equal(await interrupted,false);
  const edits = structuredClone(valid);
  const delayed = saveReturnFile(edits);
  edits[0].numbers.pop();
  assert.equal(await delayed,false);
  assert.equal(created,0);
  assert.equal(await saveReturnFile(valid, () => !urls.size),false);
  assert.equal(urls.size,0);
  failClick = true;
  await assert.rejects(saveReturnFile(valid),brief);
  assert.equal(urls.size,0);
  assert.equal(clicks.length,0);
  failClick = false;
  assert.equal(await saveReturnFile(valid.slice(0,3)),true);
  assert.equal(clicks.length,1);
  assert.equal(clicks[0].name,'수능실전-배부표-3명.json');
  assert.deepEqual(await readReturnFile(clicks[0].file),valid.slice(0,3));
  assert.equal(timers.length,1);
  timers[0]();
  const three = valid.slice(0,3);
  for (const batch of [{index:1,total:1},{index:2,total:3},{index:3,total:12}])
    assert.equal(await saveReturnFile(three, () => true, batch),true);
  assert.deepEqual(clicks.slice(1).map(item => item.name),[
    '수능실전-개별연습-배부표-3명.json', '수능실전-개별연습-배부표-2묶음(총3)-3명.json',
    '수능실전-개별연습-배부표-03묶음(총12)-3명.json',
  ]);
  for (const {file} of clicks.slice(1)) assert.equal(await file.text(),await clicks[0].file.text());
  for (const batch of [{index:0,total:1},{index:3,total:2},{index:'x',total:3},{index:1,total:13}])
    await assert.rejects(saveReturnFile(three,() => true,batch),brief);
  assert.equal(clicks.length,4);
  for (const clear of timers.slice(1)) clear();
  assert.equal(urls.size,0);
} finally {
  globalThis.setTimeout = old.timer;
  if (old.doc === undefined) delete globalThis.document;
  else globalThis.document = old.doc;
  URL.createObjectURL = old.create;
  URL.revokeObjectURL = old.revoke;
}
console.log('배부표 검사 통과 · 100명×25문항, 미확인·모두 맞힘·재오답 구분, 손상·추가 정보 거부, 저장 취소·주소 정리');
