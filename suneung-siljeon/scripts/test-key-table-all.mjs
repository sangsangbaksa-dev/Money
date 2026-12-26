// 과목마다 정상 정답표를 모두 넣어 보는 표 테스트: 문항·답·배점이 하나도 밀리지 않고 그대로 읽히는지 봐요 (domain/answer-key.js, exam/score-file.js)
// 실행: suneung-siljeon/ 에서 `node scripts/test-key-table-all.mjs`
import assert from 'node:assert/strict';
// 화면 도구(core/util.js)를 함께 불러오는 파일이라 빈 화면을 흉내 내요
const no = () => {}, el = () => ({ classList: { add: no, remove: no, toggle: no }, style: {}, dataset: {}, append: no, remove: no, setAttribute: no, addEventListener: no, querySelector: () => null, querySelectorAll: () => [] });
globalThis.localStorage = { getItem: () => null, setItem: no, removeItem: no, key: () => null, length: 0 };
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: el, querySelectorAll: () => [], getElementById: () => null, createElement: el, body: el(), documentElement: el(), head: el(), activeElement: null });
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, history: { replaceState: no, pushState: no }, addEventListener: no, removeEventListener: no, scrollTo: no, matchMedia: () => ({ matches: false, addEventListener: no }), requestAnimationFrame: no, cancelAnimationFrame: no, MutationObserver: class { observe() {} disconnect() {} } });
const { parseKey, layoutCheck } = await import('../public/js/domain/answer-key.js'), { subjectSpec, naesinSpec } = await import('../public/js/domain/data.js'), { keyTable } = await import('../public/js/exam/score-file.js');
let pass = 0, fail = 0; const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 5).join(' | ').slice(0, 300)}`); } };
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff, Math.floor(seed / 65536) % n), C = ['', '①', '②', '③', '④', '⑤'];
const specs = { '국어 45': subjectSpec('y28', 'kor'), '수학 옛 배열': subjectSpec('y28', 'math'), '수학 예시 배열': subjectSpec('y28', 'math', 'sample28'), '영어 45': subjectSpec('y28', 'eng'), '한국사 20': subjectSpec('y28', 'hist'), '통합사회 25': subjectSpec('y28', 'tam1'), '통합과학 25': subjectSpec('y28', 'tam2'), '제2외국어 20': subjectSpec('y28', 'lang2'), '2027 국어': subjectSpec('y27', 'kor'), '2027 수학': subjectSpec('y27', 'math'), '2027 탐구 20': subjectSpec('y27', 'tam1'), '내신 30': naesinSpec({ q: 30, subject: '내신' }), '내신 7': naesinSpec({ q: 7, subject: '내신' }) };
if (subjectSpec('y27', 'lang2')) specs['2027 제2외국어 30'] = subjectSpec('y27', 'lang2');
// '배점점': 한 문항이 10점을 넘는 짧은 내신은 '배점' 머리글이 있을 때만 읽는 것이 정해진 규칙이라 빼요
const FORMS = {
  '줄마다 번호 탭 답': (a, p) => '문항번호\t정답\n' + a.map((v, i) => `${i + 1}\t${v}`).join('\n'),
  '줄마다 번호 답': a => a.map((v, i) => `${i + 1}번 ${v}`).join('\n'),
  '번호) 답': a => a.map((v, i) => `${i + 1}) ${v}`).join(' '),
  '번호. 동그라미': (a, p, s) => a.map((v, i) => `${i + 1}. ${s.short?.includes(i + 1) ? v : C[v]}`).join('  '),
  '번호 탭 답 탭 배점': (a, p) => '문항\t정답\t배점\n' + a.map((v, i) => `${i + 1}\t${v}\t${p[i]}`).join('\n'),
  '번호 답 배점점': (a, p) => a.map((v, i) => `${i + 1}번 ${v} ${p[i]}점`).join('\n'),
  '띄어 적은 답': a => a.join(' '),
  '쉼표로 적은 답': a => a.join(', '),
};
for (const [name, spec] of Object.entries(specs)) for (let round = 0; round < 12; round++) {
  const a = Array.from({ length: spec.q }, (_, i) => (spec.short?.includes(i + 1) ? String([rnd(10), rnd(100), rnd(1000)][rnd(3)]) : String(1 + rnd(5)))), p = a.map((_, i) => spec.defaultPts(i + 1));
  const want = Object.fromEntries(a.map((v, i) => [i + 1, v])), sp = { ...spec, nch: {} };
  for (const [form, make] of Object.entries(FORMS)) if (!/배점점/.test(form) || p.every(v => v <= 10)) t(`${name} · ${form}`, () => {
    const r = parseKey(make(a, p, spec), sp); assert.equal(r.why, undefined, r.why); assert.deepEqual({ ...r.key }, want); assert.equal(r.extra, 0); if (/배점/.test(form)) assert.deepEqual({ ...r.pts }, Object.fromEntries(p.map((v, i) => [i + 1, v])));
  });
  const other = spec.name === '수학' && spec !== specs['2027 수학'] ? specs[spec.mathLayout ? '수학 옛 배열' : '수학 예시 배열'] : null;
  const ask = (rows, w, miss = []) => { const k = keyTable(rows, spec, other); assert.equal(k.few, false); if (k.swap) { assert.ok(layoutCheck(k.text, sp, other)?.swap, '배열 안내가 안 뜸'); return; } if (other) assert.equal(layoutCheck(k.text, sp, other), null, '맞는 배열인데 경고가 뜸'); const r = parseKey(k.text, sp); assert.equal(r.why, undefined, r.why); assert.deepEqual(Object.fromEntries(Object.entries(r.key).filter(([, v]) => v !== '')), w); assert.deepEqual(k.missing, miss); if (k.points) assert.deepEqual({ ...r.pts }, Object.fromEntries(rows.filter(x => !miss.includes(x.n)).map(x => [x.n, x.points]))); };
  const rows = a.map((v, i) => ({ n: i + 1, answer: v, points: p[i] })), hole = 1 + rnd(spec.q), less = { ...want }; delete less[hole];
  t(`${name} · 사진 배점까지`, () => ask(rows, want)); t(`${name} · 사진 배점 없음`, () => ask(rows.map(x => ({ ...x, points: 0 })), want));
  t(`${name} · 사진 한 문항 빠짐`, () => ask(rows.filter(x => x.n !== hole), less, [hole])); t(`${name} · 사진 한 문항 빠짐, 배점 없음`, () => ask(rows.filter(x => x.n !== hole).map(x => ({ ...x, points: 0 })), less, [hole]));
  if (!spec.short?.includes(hole)) t(`${name} · 사진 한 문항 이상한 답`, () => ask(rows.map(x => (x.n === hole ? { ...x, answer: '7' } : x)), less, [hole]));
}
// 안 푼 문항을 x나 -로 적은 표: 비워 두거나 못 읽는다고 알려야 하고, 뒤 문항이 한 칸씩 밀리면 안 돼요
// ("1-1, 2-x, 3-3, 4-x"는 x를 건너뛰면 1·2·3·4가 다시 짝이 맞아 2번 답이 3으로 읽혔어요)
for (const [name, spec] of Object.entries(specs)) for (const sep of ['-', ')', '.', ':', '번', '번-', ' - ', ') ', '. ', ' ', '\t']) for (const none of ['x', 'X', '-', '?', '']) for (const count of [1, 2, 3, 4]) t(`${name} · 번호${JSON.stringify(sep)}답, 안 푼 문항 ${count}개 ${none || '빈칸'}`, () => {
  const a = Array.from({ length: spec.q }, (_, i) => (spec.short?.includes(i + 1) ? String(rnd(1000)) : String(1 + rnd(5)))), holes = new Set(count === 2 ? [2, 4] : Array.from({ length: count }, () => 1 + rnd(Math.min(spec.q, 7))));
  const r = parseKey(a.map((v, i) => `${i + 1}${sep}${holes.has(i + 1) ? none : v}`).join('\n'), { ...spec, nch: {} }); if (r.why) return; // 채우지 않고 알리는 것은 괜찮아요
  const got = a.map((v, i) => r.key[i + 1] ?? ''), want = a.map((v, i) => (holes.has(i + 1) ? '' : v)); assert.deepEqual(got, want);
});
for (const [name, spec] of Object.entries(specs)) for (const sep of [') ', '. ', '번 ', ' ', ')']) for (const none of ['x', '?', '-']) for (const per of [5, 100]) if (sep !== ' ' || none !== '-') t(`${name} · 한 줄에 여러 문항 번호${JSON.stringify(sep)}답, 안 푼 문항 ${none}`, () => {
  const a = Array.from({ length: spec.q }, (_, i) => (spec.short?.includes(i + 1) ? String(rnd(1000)) : String(1 + rnd(5)))), holes = new Set([2, 4]);
  const r = parseKey(a.map((v, i) => `${i + 1}${sep}${holes.has(i + 1) ? none : v}${(i + 1) % per ? '  ' : '\n'}`).join(''), { ...spec, nch: {} }); if (r.why) return;
  assert.deepEqual(a.map((v, i) => r.key[i + 1] ?? ''), a.map((v, i) => (holes.has(i + 1) ? '' : v)));
});
console.log(`${pass} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
