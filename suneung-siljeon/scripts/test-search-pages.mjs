// 검색으로 들어오는 공개 페이지(OMR 답안지 인쇄, 2028 시간표, 타종 소리, 학원 소개)와 학생 안내지: node scripts/test-search-pages.mjs (브라우저 없이 돕니다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NOISE_LABELS, shiftedClock, subjectSpec, SUBJECTS, SUBJECTS28, SUNEUNG_DAY28 } from '../public/js/domain/data.js';
import { scriptFor } from '../public/js/lib/broadcast.js';
import { checkTime, fasterCheck, fitAnswer, gradeTime, hours, wireFit, wireGradeTime } from '../public/intro/grade-time.js';
import { ID_PRINT, sheetPages, sheetSpec, sheetSpecs, sheetSVG } from '../public/intro/omr-sheet.js';
import { NEXT, plan, wireSheets } from '../public/intro/omr-print.js';
import { qrSVG, START, wireHandout } from '../public/intro/handout.js';
import { openPrint, wireCopy } from '../public/intro/print-help.js';
import { cueOf } from '../public/intro/sound-page.js';

const BASE = 'https://suneungsiljeon.vercel.app/', pub = new URL('../public/', import.meta.url);
const read = f => fs.readFileSync(new URL(f, pub), 'utf8'), has = f => fs.existsSync(new URL(f, pub));
const PAGES = ['omr.html', '2028.html', 'sound.html', 'academy.html'], HAND = 'handout.html', INTRO = 'intro.html'; // 안내지는 학원이 여는 페이지라 검색에 내지 않습니다
const html = Object.fromEntries([...PAGES, HAND, INTRO].map(f => [f, read(f)]));
const plain = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const body = s => plain(s.slice(s.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, ''));
const reg = read('js/main.js').split('registerViews({')[1].split('addTool(')[0]; // 첫 줄은 이름만, 다음 줄부터는 '이름: 함수'
const VIEWS = new Set([...reg.split('\n')[0].matchAll(/(\w+)(?=[:,])/g), ...reg.matchAll(/^\s*(\w+): lazy/gm)].map(m => m[1]));

function jpgSize(f) {
  const b = fs.readFileSync(new URL(f, pub));
  assert.equal(b.readUInt16BE(0), 0xffd8, f + ' JPG');
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; }
}

// sitemap: 검색에 낼 문서만, 고친 날과 함께, 한 번씩 적습니다. 검색에서 뺀 문서는 넣지 않습니다.
const urls = [...read('sitemap.xml').matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d\d-\d\d)<\/lastmod><\/url>/g)].map(m => [m[1], m[2]]);
assert.equal(urls.length, (read('sitemap.xml').match(/<url>/g) || []).length); assert.equal(new Set(urls.map(u => u[0])).size, urls.length);
for (const [u, d] of urls) {
  const f = u.slice(BASE.length), s = read(f || 'index.html');
  assert.ok(u.startsWith(BASE) && s.includes(`<link rel="canonical" href="${u}">`), u + ' 대표 주소'); assert.doesNotMatch(s, /content="noindex/, u);
  assert.ok(Date.parse(d) <= Date.now() + 864e5 && d >= '2026-12-26', u + ' 고친 날');
}
for (const f of fs.readdirSync(pub).filter(f => f.endsWith('.html') && f !== 'index.html')) assert.equal(/<meta name="robots" content="noindex">/.test(read(f)), !urls.some(u => u[0] === BASE + f), f + ' 검색 노출과 sitemap');
assert.match(read('robots.txt').replaceAll('\r\n', '\n'), /^User-agent: \*\nAllow: \/\nSitemap: https:\/\/suneungsiljeon\.vercel\.app\/sitemap\.xml\s*$/);
// 앱 주소(/)는 처음 온 사람과 검색 로봇을 소개로 보냅니다. 그래서 대표 주소도 소개로 두고, 제목이 겹치지 않으며, sitemap에는 소개만 적습니다.
{
  const app = read('index.html'), title = f => read(f).match(/<title>([^<]+)<\/title>/)[1], man = JSON.parse(read('manifest.webmanifest'));
  assert.ok(app.includes(`<link rel="canonical" href="${BASE}${INTRO}">`) && /location\.replace\('intro\.html'\)/.test(app)); assert.doesNotMatch(app, /name="robots"/);
  assert.ok(!urls.some(u => u[0] === BASE) && urls.some(u => u[0] === BASE + INTRO));
  assert.equal(title('index.html'), man.short_name, '앱 창 제목은 설치 이름과 같음'); assert.equal(man.short_name, '수능실전');
  const titles = urls.map(u => title(u[0].slice(BASE.length))); assert.equal(new Set([...titles, title('index.html')]).size, titles.length + 1, '페이지마다 다른 제목');
}
// 옛 이름과 옛 배열로 된 PDF는 링크가 없고 검색에도 내지 않습니다.
const sourceVercel=JSON.parse(fs.readFileSync(new URL('../vercel.json', pub),'utf8'));
const deployedVercel=JSON.parse(fs.readFileSync(new URL('../../markingday/vercel.json',pub),'utf8'));
assert.deepEqual(deployedVercel.headers,sourceVercel.headers,'배포 진입점의 헤더가 원본과 다릅니다.');
assert.ok(sourceVercel.headers.find(h => h.source === '/pdf/(.*)').headers.some(h => h.key === 'X-Robots-Tag' && h.value === 'noindex'));

for (const f of [...PAGES, 'timer.html', 'paper-trial.html', 'worksheet.html', 'packets.html', 'return.html']) {
  const s = html[f] || read(f);
  // 검색 정보
  assert.doesNotMatch(s, /noindex/, f);
  assert.ok(s.includes(`<link rel="canonical" href="${BASE}${f}">`), f + ' 대표 주소');
  assert.ok(s.includes(`<meta property="og:url" content="${BASE}${f}">`), f + ' 공유 주소');
  assert.ok(read('sitemap.xml').includes(`<loc>${BASE}${f}</loc>`), f + ' sitemap');
  // PDF를 연 뒤에는 첫 화면을 숨기고 문제 풀이용 제목을 보여 줍니다.
  const initial = f === 'paper-trial.html' ? s.split('<div id="work" hidden>')[0] : s;
  assert.equal([...initial.matchAll(/<h1\b/g)].length, 1, f + ' 첫 화면 h1은 하나');
  assert.ok(s.match(/<title>([^<]+)<\/title>/)[1].length <= 60, f + ' 제목 길이');
  const desc = s.match(/name="description" content="([^"]+)"/)[1];
  assert.ok(desc.length >= 60 && desc.length <= 160, `${f} 설명 ${desc.length}자`);
  const og = s.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(og.startsWith(BASE) && has(og.slice(BASE.length).split('?')[0]), f + ' 공유 이미지');
  // 공유 이미지는 메신저가 두루 읽는 JPG이고, 적어 둔 크기가 파일과 같습니다.
  assert.deepEqual(jpgSize(og.slice(BASE.length).split('?')[0]), ['width', 'height'].map(k => +s.match(new RegExp(`og:image:${k}" content="(\\d+)"`))[1]), f + ' 공유 이미지 크기');
  assert.match(s, /property="og:image:alt" content="[^"]+"/, f); assert.match(s, /name="color-scheme" content="light dark"/, f);

  assert.match(s, /property="og:title" content="[^"]+"/, f);
  assert.match(s, /property="og:description" content="[^"]+"/, f);
}

for (const f of PAGES) {
  const s = html[f];
  // FAQPage에는 화면에 있는 질문과 답만, 빠짐없이 같은 글로 들어갑니다.
  const ld = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  assert.equal(ld.length, 1, f + ' JSON-LD');
  assert.equal(ld[0]['@type'], 'FAQPage');
  const shown = [...s.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => [plain(m[1]), plain(m[2])]);
  assert.ok(shown.length >= 4, f + ' 질문 수');
  assert.deepEqual(ld[0].mainEntity.map(q => [q.name, q.acceptedAnswer.text]), shown, f + ' 화면과 JSON-LD의 질문');

}
for (const f of [...PAGES, HAND, INTRO]) {
  const s = html[f];
  // 스타일·스크립트·그림 파일이 있습니다.
  for (const [, u] of s.matchAll(/<(?:link|script|img)\b[^>]*\b(?:href|src)="([^"]+)"/g)) if (!/^https?:/.test(u)) assert.ok(has(u.split('?')[0]), `${f} 자산 ${u}`);
  // 링크: 파일과 같은 문서 안의 위치가 있고, 앱 링크는 앱이 아는 과목과 화면입니다.
  const ids = new Set([...s.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  for (const [, raw] of s.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    if (/^https:/.test(raw)) { assert.match(s, new RegExp(`href="${raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" target="_blank" rel="noopener noreferrer"`), raw); continue; }
    const u = new URL(raw.replace(/&amp;/g, '&'), BASE + f), file = u.pathname.slice(1), hash = u.hash.slice(1);
    assert.equal(u.origin + '/', BASE, raw);
    if (file === f) { assert.ok(!hash || ids.has(hash), `${f} ${raw} 위치`); continue; }
    if (file) { assert.ok(has(file), `${f} → ${raw}`); if (hash && file.endsWith('.html')) assert.ok(read(file).includes(`id="${hash}"`), raw); continue; }
    if (hash) assert.ok(VIEWS.has(hash), `${f} → 앱 화면 ${hash}`);
    const pick = u.searchParams.get('practice');
    if (pick) assert.ok(Object.hasOwn(SUBJECTS28, pick) || ['day', 'day5', 'fourth'].includes(pick), `${f} 과목 ${pick}`);
  }
  // docs/COPY.md: 해요체와 광고 상투어
  const text = body(s);
  assert.doesNotMatch(text, /(?:해요|돼요|이에요|예요|어요|아요)[.?!\s]/, f + ' 해요체');
  assert.doesNotMatch(s.replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/g, ''), /나만의|한눈에|한곳에서|손쉽게|한 번에|완벽/, f + ' 상투어');
}

// ───── 답안지 인쇄 ─────
const omr = html['omr.html'];
assert.doesNotMatch(omr, /href="pdf\/|내신|마킹데이/); // 옛 이름과 옛 배열로 된 PDF를 주지 않습니다
assert.match(omr, /한국교육과정평가원의 공식 답안지가 아닙니다/);
// 바깥에서 받는 글꼴·스크립트·이미지가 없습니다.
for (const f of ['omr.html', 'sound.html', HAND]) assert.doesNotMatch(html[f], /<(?:script|img)\b[^>]*src="https?:|<link\b[^>]*rel="(?:stylesheet|preconnect|preload)"[^>]*href="https?:|@import/, f);
// 문항 배열: 과목·학년도별 문항 수, 객관식·단답형 번호
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), at = (y, k) => sheetSpec(y, k);
assert.deepEqual(sheetSpecs('y28').map(s => [s.name, s.q]), [['국어', 45], ['수학', 30], ['영어', 45], ['한국사', 20], ['통합사회', 25], ['통합과학', 25], ['제2외국어/한문', 20]]);
assert.deepEqual(sheetSpecs('y27').map(s => [s.name, s.q]), [['국어', 45], ['수학', 30], ['영어', 45], ['한국사', 20], ['탐구', 20], ['제2외국어/한문', 30]]);
assert.deepEqual([at('y28', 'math').marks, at('y28', 'math').short, at('y28', 'math').choices], [range(1, 21), range(22, 30), []]);
assert.deepEqual([at('y27', 'math').marks, at('y27', 'math').short, at('y27', 'math').choices], [[...range(1, 15), ...range(23, 28)], [...range(16, 22), 29, 30], ['확률과 통계', '미적분', '기하']]);
assert.deepEqual([at('y27', 'kor').choices.length, at('y27', 'kor').from, at('y28', 'kor').choices.length], [2, 35, 0]);
assert.ok(at('y27', 'tam1').pair && !at('y27', 'tam1').form && !at('y28', 'tam1').pair); // 2027까지의 탐구는 한 장에 두 과목
for (const y of ['y28', 'y27']) assert.ok(at(y, 'lang2').pickName && !at(y, 'lang2').form && !at(y, 'lang2').short.length); // 5교시: 문형 없이 고른 과목 이름을 적습니다. 5지선다는 2028 예시문항 자료집 7쪽 표와 2027 시행세부계획에서 확인
for (const bad of [['y27', 'tam2'], ['y29', 'kor'], ['y28', 'naesin'], ['toString', 'kor'], ['y28', undefined]]) assert.equal(sheetSpec(...bad), undefined);
for (const y of ['y28', 'y27']) for (const s of sheetSpecs(y)) {
  const app = subjectSpec(y, s.key, 'sample28'), v = sheetSVG(s), id = `${y} ${s.key}`;
  assert.deepEqual([s.q, s.min, s.short], [app.q, app.min, app.short || []], id + ' 앱 배열과 같음');
  assert.deepEqual([...s.marks, ...s.short].sort((a, b) => a - b), range(1, s.q), id + ' 빠진 번호 없음');
  // 그림에 문항 번호가 하나씩, 칸은 객관식 5개, 단답형 29개(백의 자리에 0이 없음), 수험번호 68개, 문형·선택과목 칸만큼 있습니다.
  const nums = [...v.matchAll(/font-weight="700" fill="#232a40">(\d+)(번?)</g)];
  assert.deepEqual(nums.filter(m => !m[2]).map(m => +m[1]), s.pair ? [...s.marks, ...s.marks] : s.marks, id + ' 객관식 번호');
  assert.deepEqual(nums.filter(m => m[2]).map(m => +m[1]), s.short, id + ' 단답형 번호');
  const ovals = [...v.matchAll(/M(-?[\d.]+) (-?[\d.]+)a1\.75 2\.9 0 1 0 3\.5 0/g)].map(m => [+m[1], +m[2]]);
  assert.equal(ovals.length, s.marks.length * (s.pair ? 10 : 5) + s.short.length * 29 + 68 + (s.form ? 2 : 0) + s.choices.length, id + ' 칸 수');
  // 칸이 종이 안에 있고 서로 겹치지 않습니다.
  for (const [x, cy] of ovals) assert.ok(x >= 0 && x + 3.5 <= 281 && cy - 2.9 >= 0 && cy + 2.9 <= 192, `${id} 종이 밖 ${x},${cy}`);
  ovals.forEach(([x, cy], i) => ovals.slice(i + 1).forEach(([x2, y2]) => assert.ok(Math.abs(x - x2) >= 3.6 || Math.abs(cy - y2) >= 6, `${id} 겹침 ${x},${cy}`)));
  assert.ok(v.includes('수능실전 · 연습용, 실제 시험 답안지가 아닙니다') && !/마킹데이|평가원|NaN|undefined/.test(v), id);
}
// 인쇄 답안지와 앱의 실물 배치 답안지(exam/omr-form.js)는 단마다 든 번호, 단답형이 놓인 줄, 자리마다 인쇄된 숫자가 같습니다.
{
  const stub = () => new Proxy(() => {}, { get: (_, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : k === 'then' ? undefined : stub(), apply: () => stub(), set: () => true });
  const put = { document: stub(), window: globalThis, addEventListener: () => {}, removeEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 }, location: { hash: '', search: '', pathname: '/', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' } };
  const was = Object.fromEntries(Object.keys(put).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const k in put) Object.defineProperty(globalThis, k, { value: put[k], configurable: true, writable: true });
  const { realForm } = await import('../public/js/exam/omr-form.js'), { ID_DIGITS } = await import('../public/js/exam/candidate.js');
  assert.deepEqual(ID_PRINT, ID_DIGITS, '수험번호 자리마다 인쇄된 숫자');
  const byPlace = (a, b) => a.y - b.y || a.x - b.x, tidy = g => ({ cols: g.cols.sort(byPlace).map(c => c.qs), short: g.short.sort(byPlace).map(c => c.q), split: g.short.filter(c => c.y === g.short[0].y).length });
  const inApp = (y, k) => {
    const sess = { key: k, spec: subjectSpec(y, k, 'sample28'), marks: {} }, h = realForm(sess, { sub: k.replace(/\d$/, ''), title: '', year: 2027, hint: () => '', val: () => null }), g = { cols: [], short: [] };
    for (const part of h.split('<div class="sx ').slice(1)) {
      const kind = part.match(/^[\w-]+/)[0], [x, top] = ['x', 'y'].map(v => +part.match(new RegExp(`--${v}:([\\d.]+)`))[1]);
      if (kind === 'col') g.cols.push({ x, y: top > 400 ? 1 : 0, qs: [...part.matchAll(/<(?:span class="n"|i class="n0")>(\d+)</g)].map(m => +m[1]) });
      if (kind === 'sq') { g.short.push({ x, y: top > 400 ? 1 : 0, q: +part.match(/class="n">(\d+)</)[1] }); assert.equal((part.match(/data-v=/g) || []).length, 29); }
    }
    return tidy(g);
  };
  const onPaper = (y, k) => {
    const g = { cols: [], short: [] }, cols = new Map();
    for (const [, x, ty, q, unit] of sheetSVG(sheetSpec(y, k)).matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*font-weight="700" fill="#232a40">(\d+)(번?)</g)) {
      const low = +ty > 98 ? 1 : 0;
      if (unit) g.short.push({ x: +x, y: low, q: +q });
      else { if (!cols.has(x)) cols.set(x, { x: +x, y: low, qs: [] }); cols.get(x).qs.push(+q); }
    }
    g.cols = [...cols.values()]; return tidy(g);
  };
  for (const y of ['y28', 'y27']) for (const { key } of sheetSpecs(y)) assert.deepEqual(onPaper(y, key), inApp(y, key), `${y} ${key} 앱 답안지와 인쇄 답안지의 배열`);
  assert.deepEqual(onPaper('y27', 'math'), { cols: [range(1, 10), range(11, 15), range(23, 28)], short: [16, 17, 18, 19, 20, 21, 22, 29, 30], split: 2 });
  assert.deepEqual(onPaper('y27', 'tam1').cols, [range(1, 20), range(1, 20)]);
  for (const k in was) { if (was[k]) Object.defineProperty(globalThis, k, was[k]); else delete globalThis[k]; }
}
// 여러 과목은 시험 순서대로, 과목마다 같은 장수씩 이어집니다.
const pick = (year, keys, copies) => sheetPages({ year, keys, copies }).map(s => s.key).join();
assert.equal(pick('y28', ['tam2', 'kor'], '1'), 'kor,tam2');
assert.equal(pick('y27', ['math', 'tam1', 'tam2'], '2'), 'math,math,tam1,tam1');
assert.equal(pick('y28', [], 3), ''); assert.equal(sheetPages({ year: 'y28', keys: ['kor'], copies: 999 }).length, 10);
assert.equal(plan({ year: 'y28', keys: ['kor', 'math'], copies: 2 }).text, '국어, 수학 모두 4장');
assert.ok(omr.includes(`role="status">${plan({ year: 'y28', keys: ['kor'], copies: 1 }).text}<`), '처음 보이는 안내');
// 고르는 칸의 문항 수와 시간은 앱 자료와 같습니다.
const boxes28 = [...omr.matchAll(/<input type="checkbox" name="subject" value="(\w+)"(?: data-year="(y\d\d)")?[^>]*><span><b>([^<]+)<\/b><small>(\d+)문항, (\d+)분</g)].map(m => ({ k: m[1], y: m[2], v: [m[3], +m[4], +m[5]] }));
for (const y of ['y28', 'y27']) assert.deepEqual(boxes28.filter(b => !b.y || b.y === y).map(b => b.v), sheetSpecs(y).map(s => [s.name, s.q, s.min]), y + ' 고르기');
assert.match(omr, /2027학년도까지 16~22번과 29~30번, 2028학년도 공개 예시문항은 22~30번/); assert.match(omr, /제2외국어\/한문은 30문항에서 20문항으로/);
// 인쇄하면 답안지만 나옵니다.
assert.match(omr, /@page\{size:A4 landscape;margin:8mm\}/); assert.match(omr, /body>\*:not\(#sheets\)\{display:none!important\}/); assert.match(omr, /\n<div id="sheets"/);

// 고르기 화면: 학년도를 바꾸면 탐구가 바뀌고, 하나도 안 고르면 인쇄를 막습니다.
const label = () => ({ hidden: false }), sub = (value, year, checked = false) => { const l = label(); return { name: 'subject', value, checked, disabled: false, dataset: { year }, closest: () => l, l }; };
{
  const subs = [sub('kor', undefined, true), sub('math'), sub('eng'), sub('hist'), sub('tam1', 'y28'), sub('tam2', 'y28'), sub('tam1', 'y27'), sub('lang2', 'y28'), sub('lang2', 'y27')], on = {}, ids = {};
  const doc = { getElementById: k => (ids[k] ||= { attrs: {}, setAttribute(n, v) { this.attrs[n] = v; } }) }, form = { querySelectorAll: () => subs, elements: { year: { value: 'y28' }, copies: { value: '1' } }, addEventListener: (t, fn) => { on[t] = fn; } };
  let printed = 0; wireSheets(form, doc, () => { printed++; });
  const count = () => (ids.sheets.innerHTML.match(/<svg/g) || []).length, change = target => on.change({ target }), submit = () => on.submit({ preventDefault() {} });
  assert.equal(count(), 1); assert.match(ids.preview.innerHTML, /2028학년도 국어/); assert.ok(subs[6].l.hidden && !subs[4].l.hidden);
  subs[5].checked = true; change(subs[5]);
  assert.equal(count(), 2); assert.equal(ids['preview-name'].textContent, '통합과학 답안지, 25문항'); assert.equal(ids['make-app'].attrs.href, './?practice=tam2&omr=paper28#setup');
  form.elements.year.value = 'y27'; change({ name: 'year' });
  assert.equal(count(), 1); assert.match(ids.preview.innerHTML, /2027학년도까지 국어/); assert.ok(subs[4].l.hidden && subs[4].disabled && !subs[6].l.hidden); assert.equal(ids['make-app'].attrs.href, './?practice=kor&omr=paper27#setup');
  submit(); assert.equal(printed, 1);
  assert.equal(ids['make-next'].textContent, NEXT.y27); assert.match(NEXT.y27, /2027학년도까지.*종이/);
  subs[0].checked = false; change(subs[0]);
  assert.equal(ids['make-print'].disabled, true); assert.match(ids['make-status'].textContent, /과목을 하나 이상/); assert.equal(count(), 1); submit(); assert.equal(printed, 1);
  assert.equal(ids['make-app'].hidden, true, '빈 선택에서는 시험 설정 버튼을 숨깁니다.');
  // 제2외국어/한문을 고른 채 학년도를 바꾸면 그 학년도의 답안지로 이어집니다.
  subs[8].checked = true; change(subs[8]);
  assert.equal(ids['make-app'].hidden, false);
  assert.equal(ids['make-app'].attrs.href, './?practice=lang2&omr=paper27#setup');
  assert.equal(ids['preview-name'].textContent, '제2외국어/한문 답안지, 30문항'); assert.equal(count(), 1);
  form.elements.year.value = 'y28'; subs[4].checked = subs[5].checked = false; change({ name: 'year' });
  assert.ok(subs[7].checked && !subs[7].l.hidden && subs[8].l.hidden); assert.equal(ids['preview-name'].textContent, '제2외국어/한문 답안지, 20문항');
  assert.equal(ids['make-app'].attrs.href, './?practice=lang2&omr=paper28#setup'); assert.equal(ids['make-next'].textContent, NEXT.y28);
}
assert.ok(omr.includes(`<p id="make-next">${NEXT.y28}</p>`), '처음 보이는 다음 할 일');
// 화면이 넓어도 인쇄 단추 바로 아래에 시험 설정으로 가는 길이 있습니다.
assert.ok(omr.indexOf('id="make-print"') < omr.indexOf('id="make-app"') && omr.indexOf('id="make-app"') < omr.indexOf('</form>'));

// ───── 타종 소리 ─────
const sound = html['sound.html'], day = [...SUNEUNG_DAY28.filter(x => x.key), { key: 'lang2', ...SUBJECTS28.lang2 }];
const trs = [...sound.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => m[1]);
assert.equal(trs.length, day.length);
day.forEach(({ key, start, end }, i) => {
  const off = id => scriptFor(key, 'y28').find(x => x.id === id).off / 60;
  assert.deepEqual(trs[i].match(/\d\d:\d\d/g), [shiftedClock(start, off('pre')), shiftedClock(start, off('ready')), start, end], key + ' 타종 시각');
  assert.equal([...trs[i].matchAll(/data-play="(\w+):/g)].every(m => m[1] === key), true);
});
assert.ok(!sound.includes('data-play="eng:start"') && /13:10<\/b>종 없음/.test(sound)); // 영어 본령은 종이 없습니다
// 버튼마다 재생할 파일이 있고 이름이 있습니다.
const plays = [...sound.matchAll(/data-play="([^"]+)" data-name="([^"]+)" aria-pressed="false"/g)];
assert.equal(plays.length, (sound.match(/data-play=/g) || []).length); assert.equal(plays.length, 4 + 27 + 4 + 7);
for (const [, play] of plays) {
  const cue = cueOf(play);
  if (cue.room) { assert.ok(Object.hasOwn(NOISE_LABELS, cue.room), play); continue; }
  assert.ok(cue.subject ? cue.urls.length : cue.entry.bell, play);
  for (const u of cue.urls) assert.ok(fs.existsSync(new URL(u)), `${play} ${u}`);
}
// 무엇이 녹음이고 무엇이 만든 소리인지 적습니다.
for (const re of [/평가원의 공식 방송이 아닙니다/, /녹음이 아니라 브라우저가 계산해 만드는 소리/, /합성 음성\(Supertonic 3\)/, /공개 음원\(CC0\)/]) assert.match(sound, re);

// ───── 학생 안내지 ─────
const hand = html[HAND];
assert.match(hand, /<meta name="robots" content="noindex">/); assert.ok(!read('sitemap.xml').includes(HAND));
assert.deepEqual([...hand.matchAll(/<tr><td>(\d)교시<\/td><th scope="row">([^<]+)<\/th><td>([\d:]+)~([\d:]+)<\/td><td>(\d+)문항<\/td><td>(\d+)분/g)].map(m => m.slice(1)),
  day.map(({ key, start, end }) => { const s = SUBJECTS28[key]; return [String(s.period), s.name, start, end, String(s.q), String(s.min)]; }), '안내지 시간표');
assert.match(hand, /@page\{size:A4 portrait/); assert.match(qrSVG(START), /<path d="(?:M\d+ \d+h1v1h-1z){300,}"/);
assert.doesNotMatch(read('intro/handout.js'), /localStorage|sessionStorage|fetch\(|sendBeacon|innerHTML = [^q]/); // 넣은 글을 저장·전송·HTML로 쓰지 않습니다
assert.doesNotMatch(hand, /<form[^>]*\baction=/);
{
  const names = [{}, {}], ids = {}, on = {}, el = { academy: { value: '' }, word: { value: '' } };
  const doc = { getElementById: k => (ids[k] ||= k === 'handout-form' ? { elements: el, addEventListener: (t, fn) => { on[t] = fn; } } : {}), querySelectorAll: () => names };
  let printed = 0; wireHandout(doc, () => { printed++; });
  assert.ok(names[0].hidden && ids['h-word'].hidden);
  el.academy.value = ' 가나 <b>학원 '; el.word.value = '토요일에 만나요'; on.input();
  assert.deepEqual([names[0].textContent, names[1].hidden, ids['h-word'].hidden, ids['h-word-text'].textContent], ['가나 <b>학원', false, false, '토요일에 만나요']);
  on.submit({ preventDefault() {} }); assert.equal(printed, 1);
}

assert.match(hand, /홈에서 과목만 고르고 '시험 시작'을/); assert.match(read('js/views/home.js'), /id="quick-go">시험 시작</);
for (const label of ['시계·방송만', '예비령부터', '본령 전 대기', '시험 화면']) assert.ok(hand.includes(label) && read('js/exam/setup.js').includes(label), '안내지에 적은 설정 이름 ' + label);
for (const label of ['틀린 번호만 고르기']) assert.ok(hand.includes(label) && read('js/exam/score.js').includes(label), '안내지에 적은 채점 이름 ' + label);

// ───── 소개 첫 화면 ─────
{
  const intro = html[INTRO], main = intro.slice(intro.indexOf('<main'), intro.indexOf('</main>'));
  for (const f of ['omr.html', 'sound.html', '2028.html', 'academy.html']) assert.ok(main.includes(`href="${f}"`), '소개 본문에서 ' + f);
  assert.match(intro.match(/<section class="hero"[\s\S]*?<\/section>/)[0], /<a class="btn go" href="\.\/#setup" data-app>모의고사 시작<\/a>[\s\S]*href="academy\.html"/);
  const og = intro.match(/property="og:image" content="([^"]+)"/)[1]; assert.deepEqual(jpgSize(og.slice(BASE.length)), [1200, 630]); assert.ok(intro.includes('og:image:width" content="1200"') && intro.includes('og:image:height" content="630"') && read('index.html').includes(og));
  // 질문의 숫자와 이름은 앱과 같습니다.
  assert.match(intro, /글자를 선택할 수 있는 PDF\(60MB까지\)는 이 기기에서 읽습니다\..*파일은 전송하지 않습니다\./);
  assert.match(intro, /스캔한 정답표는.*전송에 동의하면 OpenAI로 보냅니다\..*1회/);
  const file = read('js/exam/score-file.js'); assert.match(file, /6장까지[\s\S]*3MB 미만/); assert.match(intro, /사진\(6장까지\)이나 PDF\(3MB 미만\)/);
  assert.ok(intro.includes(`하루 ${read('js/services/ai.js').match(/AI_LIMIT = (\d+)/)[1]}회까지`)); assert.match(intro, /‘시계·방송만’/);
}
// 가입 전 화면의 '가입 없이 이용하기'는 네 칸(좁은 화면은 두 칸씩)이라 링크도 네 개입니다.
assert.deepEqual([...read('js/views/welcome.js').match(/class="install-more"[\s\S]*?<\/nav>/)[0].matchAll(/<a href="([^"]+)"/g)].map(m => m[1]), ['sound.html', 'omr.html', '2028.html', 'academy.html']);
assert.match(read('css/access.css'), /\.install-more\{display:grid;grid-template-columns:repeat\(4,/);

// ───── 찾아온 사람이 할 일 ─────
// 답안지, 소리, 시간표는 머리글과 마지막 자리에서 시험 보기로, 학원 소개는 첫 화면에서 예시 반과 가입으로 갑니다.
for (const f of ['omr.html', 'sound.html', '2028.html']) assert.match(html[f].match(/<header[\s\S]*?<\/header>/)[0], /<a class="btn[^"]*" href="\.\/#setup" data-app>/, f + ' 머리글');
for (const f of ['omr.html', 'sound.html']) assert.match(html[f].match(/<section class="cta"[\s\S]*?<\/section>/)[0], /<div class="btnrow"><a class="btn" href="\.\/(?:\?practice=\w+)?#setup" data-app>/, f + ' 마지막 자리');
const academyHero = html['academy.html'].match(/<div class="hero">[\s\S]*?<div class="sheet">/)[0];
const heroActions = [...academyHero.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(m => [m[1], m[2]]);
for (const [dest, label] of [
  ['/?demo=scan#acdemo', '사진 채점 체험'], ['/?demo=retake#acdemo', '재시험 만들기'],
  ['/#academy', '내 반 만들기'], ['/#acdemo', '반 성적표'],
  ['packets.html', '가입 없이 복습지 만들기'],
  ['/?demo=packet#acdemo', '개인 복습지'], ['return.html', '복습지 채점'], ['return.html#clinic', '10분 보강'],
  ['/?demo=followup#acdemo', '반복 오답'], ['/?demo=parent#acdemo', '학부모 리포트'],
]) assert.deepEqual(heroActions.filter(([href]) => href === dest), [[dest, label]]);
// 시간표의 오프라인 질문도 다른 질문과 같은 목록에 있고 따로 꾸미지 않습니다.
assert.match(html['2028.html'].match(/<div class="plan-faq">[\s\S]*?<\/div>/)[0], /<details id="offline" hidden><\/details>/);
assert.doesNotMatch(read('intro/plan.css'), /#offline/);
// 기출로 연습하는 답의 숫자는 앱 자료와 같습니다.
const same = k => ['q', 'min'].every(p => SUBJECTS[k][p] === SUBJECTS28[k][p]);
assert.ok(['kor', 'eng', 'hist', 'math'].every(same) && !['tam1', 'lang2'].some(same)); assert.notDeepEqual(at('y27', 'math').short, at('y28', 'math').short);
assert.match(html['2028.html'], /국어, 영어, 한국사는 문항 수와 시간이 2028학년도와 같습니다/); assert.match(read('js/exam/setup.js'), /수능 체제 <select name="sys">[\s\S]{0,120}'2027까지/);

// 인쇄가 되지 않는 앱 안의 브라우저: 인쇄가 시작됐다는 신호가 없을 때만 주소 복사를 보여 줍니다.
for (const f of ['omr.html', HAND]) { assert.ok(html[f].includes(`<b>suneungsiljeon.vercel.app/${f}</b>`), f); assert.match(html[f], /id="print-help" hidden/); }
{
  const t = new EventTarget(), wait = ms => new Promise(r => setTimeout(r, ms)), help = { hidden: true };
  globalThis.addEventListener = t.addEventListener.bind(t); globalThis.removeEventListener = t.removeEventListener.bind(t);
  openPrint(help, () => t.dispatchEvent(new Event('beforeprint')), 5); await wait(30); assert.equal(help.hidden, true);
  openPrint(help, () => {}, 5); await wait(30); assert.equal(help.hidden, false);
  help.hidden = true; openPrint(help, () => { throw Error('막힘'); }, 5); assert.equal(help.hidden, false);
  delete globalThis.addEventListener; delete globalThis.removeEventListener;
  const btn = {}, note = {}, box = { querySelector: q => ({ button: btn, b: { textContent: 'suneungsiljeon.vercel.app/omr.html' } })[q] || note }, got = [];
  wireCopy(box, async u => { got.push(u); }); await btn.onclick(); assert.deepEqual(got, [BASE + 'omr.html']); assert.match(note.textContent, /복사했습니다/);
  wireCopy(box, async () => { throw Error('막힘'); }); await btn.onclick(); assert.match(note.textContent, /길게 눌러/);
}

// v368을 설치한 사람이 새 페이지를 열면 페이지와 새 파일은 서버에서, 그때 이미 있던 파일은 v368 저장본에서 옵니다(sw.js).
// 옛 저장본에 없는 이름을 부르면 페이지 전체가 멈추므로(답안지 미리보기가 비고 인쇄 단추가 안 눌림), 옛 파일에서는 그때도 있던 이름만 씁니다.
const V368 = { './public-page.js': ['publicPage'], './qr.js': ['drawCode'], './trial-audio.js': ['playTrialAudio', 'stopTrialAudio'], '../js/domain/data.js': ['subjectSpec'], '../js/lib/noise.js': ['ac', 'previewSound', 'stopPreview'], '../js/lib/noise-synth.js': ['roomIR'], '../js/lib/practice-voice.js': ['followURL', 'practiceURL', 'signal'] };
const NEW = ['omr-print.js', 'omr-sheet.js', 'print-help.js', 'sound-page.js', 'handout.js', 'grade-time.js'];
for (const f of NEW) for (const [, names, from] of read('intro/' + f).matchAll(/^import \{([^}]+)\} from '([^']+)';/gm)) {
  if (NEW.includes(from.slice(2))) continue;
  assert.ok(V368[from], `${f} → ${from}: 옛 저장본에 있는 파일인지 확인하고 표에 적어 주세요`); for (const n of names.split(',').map(x => x.trim())) assert.ok(V368[from].includes(n), `${f}이 옛 ${from}에 없는 ${n}을 부름`);
}
// 공개 페이지를 열어 둔 탭도 새 버전으로 바꿔도 되는지 묻는 말에 답합니다. 답하지 않으면 그 탭을 닫을 때까지 앱이 옛 버전에 머뭅니다.
for (const f of ['omr-print.js', 'sound-page.js', 'handout.js', 'grade-time.js']) assert.match(read('intro/' + f), /publicPage\(/, f);

// 앱 주소를 처음 여는 사람: 자리를 정한 주소(#…, 연습·로그인·인증 주소)는 앱이 열고, 그냥 온 사람만 소개로 갑니다. 설치한 앱과 기록이 있는 사람은 늘 앱입니다.
{
  const redirects = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(text => text.includes("location.replace('intro.html')"));
  assert.equal(redirects.length, 1);
  const visit = new Function('location','matchMedia','localStorage','window','navigator','document',redirects[0]);
  const open = (addr, { app = false, keys = [], web = false, standalone = false } = {}) => {
    const u = new URL(addr, BASE), storage = Object.fromEntries(keys.map(k => [k,'1']));
    let to = '';
    visit({hash:u.hash, search:u.search, replace:x => {to=x;}}, () => ({matches:app}),
      {...storage, getItem:k => storage[k] ?? null}, {}, {standalone},
      {documentElement:{hasAttribute:k => web && k === 'data-member-app'}});
    return to;
  };
  for (const a of ['/', '/?utm_source=x', '/?demo=scan', '/?s=zzz']) assert.equal(open(a), 'intro.html', a);
  for (const a of ['/?demo=scan#acdemo', '/#academy', '/?practice=kor', '/?practice=kor#setup', '/?auth=login', '/?utm_source=x&auth=login', '/?code=abc', '/?token_hash=abc&type=email', '/?error=access_denied', '/#access_token=abc']) assert.equal(open(a), '', a);
  assert.equal(open('/', { app: true }), ''); assert.equal(open('/', { keys: ['md.records'] }), ''); assert.equal(open('/', { keys: ['md.seenWelcome'] }), '');
  assert.equal(open('/', {web:true, keys:['md.seenWelcome']}), 'intro.html');
  assert.equal(open('/', {web:true, standalone:true}), '');
  for (const key of ['md.owner','md.examRun','md.records']) assert.equal(open('/', {web:true, keys:[key]}), '', key);
}

// 페이지가 서로 이어집니다.
for (const [f, to] of [['omr.html', ['sound.html', '2028.html', 'academy.html']], ['sound.html', ['omr.html', '2028.html', 'academy.html']], ['2028.html', ['omr.html', 'sound.html', 'academy.html']], ['academy.html', ['omr.html', 'sound.html', '2028.html', HAND]], [HAND, ['omr.html', 'academy.html']]])
  for (const t of to) assert.ok(html[f].includes(`href="${t}"`), `${f} → ${t}`);
// 학원 소개는 맞는지 묻는 질문, 채점 시간 계산, 해 보는 순서, 안 되는 것, 질문 순서이고 새 기능을 적습니다.
assert.deepEqual([...html['academy.html'].matchAll(/<section[^>]*aria-labelledby="(\w+)"/g)].map(m => m[1]).filter(k => ['fit', 'time', 'how', 'lack', 'faq'].includes(k)), ['fit', 'time', 'how', 'lack', 'faq']);
assert.match(html['academy.html'], /<dt>다음 수업 계획<\/dt>/); assert.match(html['academy.html'], /채점하던 답은 그 기기에 남아/);

// 채점 시간 계산: 넣은 숫자만 곱합니다.
assert.deepEqual(gradeTime({ students: '60', exams: '4', minutes: '2' }), { total: 480, sum: '60명 × 4회 × 2분 = 480분', text: '한 달 8시간' });
assert.equal(gradeTime({ students: 35, exams: 3, minutes: 1.5 }).text, '한 달 2시간 38분');
assert.equal(gradeTime({ students: 5, exams: 1, minutes: 3 }).text, '한 달 15분');
assert.equal(hours(60), '1시간');
for (const students of [1, 3, 60, 4999, 5000]) for (const exams of [1, 4, 100]) {
  for (const minutes of [0.1, 0.25, 0.99, 1, 2, 120]) for (const prep of [0, 0.1, 1, 15, 20, 1440]) {
    const v = { students, exams, minutes, prep }, hand = gradeTime(v).total, max = fasterCheck(v);
    if (max) assert.ok(checkTime({ ...v, check: max }, hand).total < hand);
    if (max < 3600) assert.ok(checkTime({ ...v, check: max + 1 }, hand).total >= hand - 1e-7);
  }
}
for (const [bad, v] of [['students', { students: '', exams: 4, minutes: 2 }], ['students', { students: 2.5, exams: 4, minutes: 2 }], ['exams', { students: 5, exams: 0, minutes: 2 }], ['minutes', { students: 5, exams: 4, minutes: '-1' }], ['minutes', { students: 5, exams: 4, minutes: 'abc' }]]) assert.deepEqual(gradeTime(v), { bad });
const ac = html['academy.html'], first = gradeTime(Object.fromEntries([...ac.matchAll(/<input name="(\w+)"[^>]*value="([^"]+)"/g)].map(m => [m[1], m[2]])));
assert.ok(ac.includes(`<b data-out>${first.text}</b><span data-sum>${first.sum}</span>`), '처음 보이는 결과');
assert.doesNotMatch(body(ac), /\d+\s*% (?:절약|단축|감소)|\d+배/);
// 잘못 넣으면 결과를 비우고 이유를 알립니다. 고치면 다시 계산합니다.
const box = (name, value) => ({ name, value, a: {}, setAttribute(k, v) { this.a[k] = v; }, removeAttribute(k) { delete this.a[k]; } });
const boxes = [box('students', '60'), box('exams', '4'), box('minutes', '')], el = { out: {}, sum: {}, err: { id: 'gt-err' } }, on = {};
wireGradeTime({ querySelector: q => el[q.match(/data-(\w+)/)[1]], querySelectorAll: () => boxes, addEventListener: (t, fn) => { on[t] = fn; } });
assert.equal(el.err.hidden, false); assert.equal(el.out.textContent, ''); assert.equal(boxes[2].a['aria-describedby'], 'gt-err');
boxes[2].value = '2'; on.input();
assert.equal(el.err.hidden, true); assert.equal(el.out.textContent, '한 달 8시간'); assert.deepEqual(boxes[2].a, {});
// 재 본 시간은 비워 두고, 넣었을 때만 비교합니다. 더 오래 걸리면 그대로 많다고 적습니다.
assert.match(ac, /<input name="check"(?![^>]*value=)[^>]*>초/);
assert.equal(checkTime({ students: '60', exams: '4', check: ' ' }, 480), null);
assert.deepEqual(checkTime({ students: '60', exams: '4', check: '30' }, 480), { total: 120, text: '찍고 확인하는 시간은 한 달 2시간입니다. 직접 채점할 때보다 6시간 덜 걸립니다.' });
assert.match(checkTime({ students: 60, exams: 4, check: 150 }, 480).text, /10시간입니다\. 직접 채점할 때보다 2시간 더 걸립니다\.$/); assert.match(checkTime({ students: 60, exams: 4, check: 120 }, 480).text, /때와 같습니다/);
assert.match(ac, /<input name="prep"(?![^>]*value=)[^>]*>분/);
const timeWithPrep = prep => checkTime({ students: '60', exams: '4', check: '30', prep }, 480);
assert.equal(timeWithPrep('15').total, 180);
assert.match(timeWithPrep('15').text, /준비.*3시간.*5시간 덜 걸립니다/);
assert.match(timeWithPrep(90).text, /때와 같습니다/);
assert.match(timeWithPrep(100).text, /40분 더 걸립니다/);
assert.equal(timeWithPrep('2.5').total, 130);
const tiny = gradeTime({ students: 1, exams: 1, minutes: 0.1 });
assert.equal(tiny.text, '한 달 1분 미만');
assert.doesNotMatch(tiny.sum, /= 1분/);
assert.match(checkTime({ students: 1, exams: 1, check: 5 }, tiny.total).text, /차이는 한 달 1분 미만/);
assert.match(checkTime({ students: 1, exams: 1, check: 35 }, 1.49).text, /차이는 한 달 1분 미만/);
assert.match(checkTime({ students: 1, exams: 1, check: 30, prep: 0.1 }, 0.6).text, /같습니다/);
assert.deepEqual(timeWithPrep(''), timeWithPrep(0));
for (const prep of [-1, 'abc', 1441]) assert.deepEqual(timeWithPrep(prep), { bad: 'prep' });
for (const check of ['0', '-3', '3601', 'abc']) assert.deepEqual(checkTime({ students: 60, exams: 4, check }, 480), { bad: 'check' }, check);
{
  const bs = [box('students', '60'), box('exams', '4'), box('minutes', '2'), box('check', '')], e = { out: {}, sum: {}, err: { id: 'gt-err' }, diff: { id: 'gt-diff', textContent: '처음 글' } }, ev = {};
  wireGradeTime({ querySelector: q => e[q.match(/data-(\w+)/)[1]], querySelectorAll: () => bs, addEventListener: (t, fn) => { ev[t] = fn; } });
  assert.match(e.diff.textContent, /119초 이내/); bs[3].value = '30'; ev.input(); assert.match(e.diff.textContent, /6시간 덜 걸립니다/);
  bs.push(box('prep', ''));
  bs[4].validity = { badInput: true };
  ev.input();
  assert.equal(bs[4].a['aria-invalid'], 'true');
  assert.match(e.diff.textContent, /추가 준비/);
  bs[4].validity.badInput = false;
  bs[3].value = '0'; ev.input(); assert.equal(bs[3].a['aria-describedby'], 'gt-diff'); assert.match(e.diff.textContent, /3600까지/); assert.equal(e.out.textContent, '한 달 8시간'); assert.equal(e.err.hidden, true);
  bs[3].value = ''; ev.input(); assert.match(e.diff.textContent, /119초 이내/); assert.deepEqual(bs[3].a, {});
}

// 우리 학원에 맞나요: 첫 화면 바로 아래. 질문과 기준은 자바스크립트가 없어도 읽을 수 있고, 하나라도 '아니요'면 까닭을 적습니다.
const fitBox = ac.match(/<form class="rows fit" id="fit-form">([\s\S]*?)<\/form>\s*<p[^>]*id="fit-out"[^>]*>([\s\S]*?)<\/p>/), asks = ['mc', 'twice', 'printer'];
assert.ok(ac.indexOf('aria-labelledby="fit"') > ac.indexOf('class="hero"') && ac.indexOf('aria-labelledby="fit"') < ac.indexOf('aria-labelledby="time"'));
assert.deepEqual([...fitBox[1].matchAll(/type="radio" name="(\w+)" value="(\w)"/g)].map(m => m[1] + m[2]), asks.flatMap(k => [k + 'y', k + 'n'])); assert.doesNotMatch(fitBox[1], /hidden|checked/);
assert.match(fitBox[2], /^<span data-fit="ask">[^<]*조건[^<]*<\/span>[\s\S]*data-fit="compare" hidden>[^<]*준비 시간/); assert.match(fitBox[2], /data-fit="yes" hidden>[\s\S]*href="\/\?demo=scan#acdemo"/);
assert.deepEqual(fitAnswer({}), { show: 'ask' }); assert.deepEqual(fitAnswer({ mc: 'y', twice: 'y' }), { show: 'ask' }); assert.deepEqual(fitAnswer({ mc: 'y', twice: 'y', printer: 'y' }), { show: 'yes' });
assert.deepEqual(fitAnswer({ mc: 'y', twice: 'n', printer: 'y' }), { show: 'compare' }); for (const [k, re] of [['mc', /서술형/], ['printer', /프린터가 없으면/]]) { const r = fitAnswer({ mc: 'y', twice: 'y', printer: 'y', [k]: 'n' }); assert.equal(r.show, 'no'); assert.match(r.text, /^지금은 맞지 않습니다\. /); assert.match(r.text, re); }
{
  const inputs = asks.flatMap(name => ['y', 'n'].map(value => ({ name, value, checked: false }))), spans = ['ask', 'no', 'yes'].map(k => ({ dataset: { fit: k }, hidden: k !== 'ask' })), ev = {}, seen = () => spans.filter(s => !s.hidden).map(s => s.dataset.fit);
  const pick = (n, v) => { for (const i of inputs) if (i.name === n) i.checked = i.value === v; ev.change(); };
  wireFit({ querySelectorAll: () => inputs, addEventListener: (t, fn) => { ev[t] = fn; } }, { querySelectorAll: () => spans }); assert.deepEqual(seen(), ['ask']);
  pick('printer', 'n'); assert.deepEqual(seen(), ['no']); assert.match(spans[1].textContent, /프린터/); pick('mc', 'y'); pick('twice', 'y'); assert.deepEqual(seen(), ['no']); pick('printer', 'y'); assert.deepEqual(seen(), ['yes']); assert.equal(spans[1].textContent, '');
}
assert.doesNotMatch(read('intro/grade-time.js'), /fetch\(|localStorage|sendBeacon/);
// 첫 대상은 5지선다인 영어입니다. 예시 표와 예시 반의 과목이 같습니다.
assert.match(ac, /<caption>고2 A반 영어<\/caption>/); assert.doesNotMatch(ac, /중2|이차함수/); assert.match(read('js/domain/academy-demo.js'), /subject: '영어'/);
// 저장을 맡는 회사는 처리방침과 같고, 반을 지우면 명단, 시험, 채점 결과가 함께 지워집니다.
{
  const kept = ac.match(/<h2 id="data">[\s\S]*?<\/section>/)[0], sql = fs.readFileSync(new URL('../supabase/migrations/004_academy.sql', pub), 'utf8');
  for (const n of ['Supabase', 'Vercel', '해외에 있을 수 있습니다']) assert.ok(kept.includes(n) && read('privacy.html').includes(n), n);
  assert.match(kept, /반을 지우면 그 반의 명단과 시험, 채점 결과도 함께/); assert.equal((sql.match(/class_id uuid not null references public\.ac_classes\(id\) on delete cascade/g) || []).length, 2); assert.match(sql, /exam_id uuid not null references public\.ac_exams\(id\) on delete cascade/);
}
// 등급컷 질문: 두 페이지의 답이 같고, 앱의 이름과 같습니다.
{
  const cut = f => plain(html[f].match(/<summary>학력평가 날 등급컷도 나오나요\?<\/summary>\s*<p>([\s\S]*?)<\/p>/)[1]);
  assert.equal(cut('2028.html'), cut(INTRO)); assert.match(cut(INTRO), /^자동으로 나오지 않습니다\./); assert.match(read('js/exam/score.js'), /<summary><b>등급컷<\/b>/);
  for (const n of ['영어', '한국사', '제2외국어/한문']) assert.ok(cut(INTRO).includes(n)); assert.match(read('js/widgets/stats.js'), /const ABS28 = \{\s*영어:[^\n]*\s*한국사:[^\n]*\s*'제2외국어\/한문':/);
}
console.log('SEARCH PAGES OK');
process.exit(0); // 앱 모듈이 켜 둔 타이머 때문에 끝나지 않는 것을 막습니다
