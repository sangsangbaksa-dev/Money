// 휴대폰 달력에 넣기(.ics): 파일 형식, 한국 시각과 UTC, 같은 시험의 이름표, 시험 일정 화면의 단추. 실행: node scripts/test-ics.mjs
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';

const mem = {}, noop = () => {};
Object.assign(globalThis, { addEventListener: noop, localStorage: { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } } });
const I = await import('../public/js/lib/ics.js');
const NOW = Date.UTC(2026, 11, 27, 6, 0, 0), bytes = s => new TextEncoder().encode(s).length;
const unfold = s => s.replace(/\r\n /g, '').split('\r\n').slice(0, -1), text = (x, now = NOW) => unfold(I.icsText(x, now));
const field = (lines, k) => lines.filter(l => l.startsWith(k + ':') || l.startsWith(k + ';'));

// 줄: CRLF로만 끝나고, 75바이트를 넘지 않으며, 한글 가운데가 잘리지 않고, 이으면 원래 글입니다.
{
  const long = { id: 'mabc1234', name: '가나다라마바사아자차카타파하거너더러머버', date: '2027-01-03', memo: '수열의 극한부터 미분까지 전부, 확률과 통계는 뺌; 지난번 틀린 문항 다시 보기 😀😀😀😀' };
  const raw = I.icsText(long, NOW);
  assert.ok(raw.endsWith('END:VCALENDAR\r\n')); assert.doesNotMatch(raw.replaceAll('\r\n', ''), /[\r\n]/);
  const rows = raw.split('\r\n'); assert.ok(rows.some(r => r.startsWith(' ')), '접힌 줄이 있음');
  for (const r of rows) { assert.ok(bytes(r) <= 75, `${bytes(r)}바이트: ${r}`); assert.doesNotMatch(r, /\ufffd|[\ud800-\udbff]$|^ ?[\udc00-\udfff]/); }
  assert.deepEqual(field(unfold(raw), 'SUMMARY'), ['SUMMARY:수능실전: ' + long.name]);
  for (let n = 60; n < 90; n++) for (const ch of ['a', '가', '😀']) { const s = 'X:' + ch.repeat(n), f = I.foldLine(s); assert.equal(f.replaceAll('\r\n ', ''), s); assert.ok(f.split('\r\n').every(r => bytes(r) <= 75 && r !== ' ' && r), `${ch} ${n}`); }
  assert.equal(I.foldLine('a'.repeat(75)), 'a'.repeat(75)); assert.equal(I.foldLine('a'.repeat(76)), 'a'.repeat(75) + '\r\n a');
}
// 기호와 줄바꿈. 이름에 든 줄바꿈으로 다른 항목을 끼워 넣을 수 없습니다.
{
  assert.equal(I.escText('a\\b;c,d\r\ne\rf\ng\u0007'), 'a\\\\b\\;c\\,d\\ne\\nf\\ng ');
  const l = text({ id: 'a', name: '중간\r\nATTACH:http://x', date: '2027-01-03', memo: '1,2단원; 끝\n준비물' });
  assert.equal(field(l, 'ATTACH').length, 0); assert.equal(field(l, 'SUMMARY')[0], 'SUMMARY:수능실전: 중간\\nATTACH:http://x');
  assert.equal(field(l, 'DESCRIPTION')[0], 'DESCRIPTION:1\\,2단원\\; 끝\\n준비물\\nhttps://suneungsiljeon.vercel.app/');
}
// 시각이 있는 시험: 한국 시각을 UTC로. 오전 9시 전이면 UTC로는 전날, 해와 달도 넘어갑니다.
{
  const at = (date, time, min) => { const l = text({ id: 'a', name: '국어', date, time, min }); return [field(l, 'DTSTART')[0], field(l, 'DTEND')[0], field(l, 'TRIGGER')[0]]; };
  assert.deepEqual(at('2027-01-03', '08:40', 80), ['DTSTART:20270102T234000Z', 'DTEND:20270103T010000Z', 'TRIGGER:-P1D']);
  assert.deepEqual(at('2027-01-01', '00:10', 30), ['DTSTART:20261231T151000Z', 'DTEND:20261231T154000Z', 'TRIGGER:-P1D']);
  assert.deepEqual(at('2027-03-01', '09:00', 100), ['DTSTART:20270301T000000Z', 'DTEND:20270301T014000Z', 'TRIGGER:-P1D']);
  // 자정 전에 시작해 다음 날 끝나는 시험: 한국 시각 12월 31일 23:30 ~ 1월 1일 01:10
  assert.deepEqual(at('2027-12-31', '23:30', 100), ['DTSTART:20271231T143000Z', 'DTEND:20271231T161000Z', 'TRIGGER:-P1D']);
  assert.deepEqual(at('2027-01-03', '08:40').slice(0, 2), ['DTSTART:20270102T234000Z', undefined]); // 시험 시간을 모르면 끝을 지어내지 않습니다
  assert.deepEqual(at('2027-01-03', '25:00', 80)[0], 'DTSTART;VALUE=DATE:20270103'); // 읽을 수 없는 시각은 하루 종일로
  assert.deepEqual(field(text({ id: 'a', name: '국어', date: '2027-01-03' }), 'DTSTAMP'), ['DTSTAMP:20261227T060000Z']);
  assert.doesNotMatch(I.icsText({ id: 'a', name: '국어', date: '2027-01-03', time: '08:40' }, NOW), /TZID|VTIMEZONE/);
}
// 시각이 없는 시험: 그날 하루 종일, 끝은 다음 날. 알림은 전날 오전 9시(자정 15시간 전)입니다.
for (const [date, end] of [['2027-01-03', '20270104'], ['2027-12-31', '20280101'], ['2028-02-28', '20280229'], ['2028-02-29', '20280301']]) {
  const l = text({ id: 'a', name: '6월 모의평가', date });
  assert.deepEqual([field(l, 'DTSTART'), field(l, 'DTEND'), field(l, 'TRIGGER')], [['DTSTART;VALUE=DATE:' + date.replaceAll('-', '')], ['DTEND;VALUE=DATE:' + end], ['TRIGGER:-PT15H']]);
}
// 알림 시각이 이미 지났으면 알림을 넣지 않고, 넣었다고 말하지도 않습니다.
{
  const x = { id: 'a', name: '국어', date: '2026-12-28' }; // NOW는 한국 시각 12월 27일 오후 3시
  assert.doesNotMatch(I.icsText(x, NOW), /VALARM/); assert.equal(I.alarmText(x, NOW), ''); assert.equal(I.alarmText({ ...x, date: '2026-12-29' }, NOW), '전날 오전 9시');
  assert.match(I.icsText({ ...x, time: '18:00' }, NOW), /TRIGGER:-P1D/); assert.equal(I.alarmText({ ...x, time: '18:00' }, NOW), '하루 전 18:00');
}
// 짜임: 여는 줄과 닫는 줄이 맞고, 꼭 있어야 하는 항목은 하나씩
{
  const l = text({ id: 'a', name: '국어', date: '2027-01-03' }), open = [];
  for (const r of l) { if (r.startsWith('BEGIN:')) open.push(r.slice(6)); if (r.startsWith('END:')) assert.equal(open.pop(), r.slice(4)); } assert.equal(open.length, 0);
  assert.deepEqual([l[0], l[1]], ['BEGIN:VCALENDAR', 'VERSION:2.0']); for (const k of ['PRODID', 'UID', 'DTSTAMP', 'DTSTART', 'SUMMARY', 'URL', 'ACTION', 'TRIGGER']) assert.equal(field(l, k).length, 1, k);
}
// 이름표: 같은 시험이면 언제 받아도 같고, 다른 시험이면 다릅니다. id가 없는 옛 일정도 마찬가지입니다.
{
  const a = { id: 'mabc1234', name: '국어', date: '2027-01-03' }, old = { name: '국어', date: '2027-01-03' }, uid = (x, now) => field(text(x, now), 'UID')[0];
  assert.equal(uid(a), 'UID:mabc1234@suneungsiljeon.vercel.app'); assert.equal(uid(a), uid({ ...a, memo: '범위' }, NOW + 9e7)); assert.notEqual(uid(a), uid({ ...a, id: 'mabc1235' }));
  assert.equal(uid(old), uid({ ...old }, NOW + 9e7)); assert.notEqual(uid(old), uid({ ...old, date: '2027-01-04' })); assert.notEqual(uid(old), uid({ ...old, name: '수학' }));
  for (const x of [old, { ...a, id: 'a b\n;' }, { ...a, id: '가'.repeat(80) }]) assert.match(I.icsUid(x), /^x[0-9a-f]{10,200}@suneungsiljeon\.vercel\.app$/);
}
// 제목: 과목 이름뿐이면 '모의고사'를 붙이고, 학생이 적은 이름은 그대로 둡니다.
assert.deepEqual(['국어', '생활과 윤리', '6월 모의평가', '수능', '우리 학교 기말'].map(I.icsTitle), ['수능실전: 국어 모의고사', '수능실전: 생활과 윤리 모의고사', '수능실전: 6월 모의평가', '수능실전: 수능', '수능실전: 우리 학교 기말']);
assert.equal(I.icsFile({ name: '제2외국어/한문 1회', date: '2027-01-03' }), '수능실전_제2외국어_한문_1회_2027-01-03.ics');

// 앞으로 볼 시험에만 단추가 있습니다.
assert.deepEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2027-02-30', undefined].map(date => I.canAddCal({ name: '국어', date }, '2026-12-27')), [false, false, true, false, false]);
{
  const { renderExamCalendar } = await import('../public/js/widgets/stats.js'), pad = n => String(n).padStart(2, '0');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  mem['md.exams'] = JSON.stringify([{ id: 'past1', name: '지난 시험', date: day(-3) }, { id: 'today1', name: '오늘 시험', date: day(0) }, { id: 'next1', name: '국어', date: day(9), memo: '범위' }]);
  const rows = [], box = { isConnected: true, innerHTML: '', querySelector: () => ({ elements: {} }), querySelectorAll: () => box.innerHTML.split('<li ').slice(1).map((html, i) => (rows[i] = { html, note: {}, querySelector: q => q === '.exics' ? rows[i].note : {} })) };
  renderExamCalendar(box);
  assert.deepEqual(rows.map(r => [/<b>([^<]+)/.exec(r.html)[1], r.html.includes('data-ics')]), [['오늘 시험', false], ['국어', true], ['지난 시험', false]]);
  // 누르면 그 시험의 파일을 받고, 어떻게 넣는지와 앱 안 브라우저에서 할 일을 알려 줍니다.
  const made = [], blobs = [], { createObjectURL, revokeObjectURL } = URL; URL.createObjectURL = b => { blobs.push(b); return 'blob:x'; }; URL.revokeObjectURL = noop;
  globalThis.document = { createElement: () => { const a = { click() { made.push(a.download); }, remove: noop }; return a; }, body: { append: noop } };
  const press = i => rows[i].onclick({ target: { closest: () => ({ dataset: { ics: '1' } }) } });
  press(1); assert.deepEqual(made, [`수능실전_국어_${day(9)}.ics`]); assert.equal(blobs[0].type, 'text/calendar;charset=utf-8');
  assert.match(await blobs[0].text(), /UID:next1@[\s\S]*SUMMARY:수능실전: 국어 모의고사\r\n/); assert.match(rows[1].note.textContent, /달력에 추가하세요\. 알림은 전날 오전 9시입니다\. 카카오톡[\s\S]*Safari나 Chrome/);
  document.createElement = () => { throw Error('막힘'); }; press(1); assert.match(rows[1].note.textContent, /만들지 못했습니다/); assert.equal(made.length, 1);
  Object.assign(URL, { createObjectURL, revokeObjectURL });
}
console.log('ICS OK');
process.exit(0);
