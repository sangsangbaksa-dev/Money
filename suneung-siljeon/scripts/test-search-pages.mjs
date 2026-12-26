// 검색으로 들어오는 공개 페이지(OMR 답안지 인쇄, 2028 시간표, 학원 소개): node scripts/test-search-pages.mjs (브라우저 없이 돕니다)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SUBJECTS, SUBJECTS28 } from '../public/js/domain/data.js';
import { gradeTime, hours, wireGradeTime } from '../public/intro/grade-time.js';

const BASE = 'https://suneungsiljeon.vercel.app/', pub = new URL('../public/', import.meta.url);
const read = f => fs.readFileSync(new URL(f, pub), 'utf8'), has = f => fs.existsSync(new URL(f, pub));
const PAGES = ['omr.html', '2028.html', 'academy.html'], html = Object.fromEntries(PAGES.map(f => [f, read(f)]));
const plain = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const body = s => plain(s.slice(s.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, ''));
const reg = read('js/main.js').split('registerViews({')[1].split('addTool(')[0]; // 첫 줄은 이름만, 다음 줄부터는 '이름: 함수'
const VIEWS = new Set([...reg.split('\n')[0].matchAll(/(\w+)(?=[:,])/g), ...reg.matchAll(/^\s*(\w+): lazy/gm)].map(m => m[1]));

for (const f of PAGES) {
  const s = html[f];
  // 검색 정보
  assert.ok(s.includes(`<link rel="canonical" href="${BASE}${f}">`), f + ' 대표 주소');
  assert.ok(s.includes(`<meta property="og:url" content="${BASE}${f}">`), f + ' 공유 주소');
  assert.ok(read('sitemap.xml').includes(`<loc>${BASE}${f}</loc>`), f + ' sitemap');
  assert.equal([...s.matchAll(/<h1\b/g)].length, 1, f + ' h1은 하나');
  assert.ok(s.match(/<title>([^<]+)<\/title>/)[1].length <= 60, f + ' 제목 길이');
  const desc = s.match(/name="description" content="([^"]+)"/)[1];
  assert.ok(desc.length >= 60 && desc.length <= 160, `${f} 설명 ${desc.length}자`);
  const og = s.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(og.startsWith(BASE) && has(og.slice(BASE.length).split('?')[0]), f + ' 공유 이미지');

  // FAQPage에는 화면에 있는 질문과 답만, 빠짐없이 같은 글로 들어갑니다.
  const ld = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  assert.equal(ld.length, 1, f + ' JSON-LD');
  assert.equal(ld[0]['@type'], 'FAQPage');
  const shown = [...s.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map(m => [plain(m[1]), plain(m[2])]);
  assert.ok(shown.length >= 4, f + ' 질문 수');
  assert.deepEqual(ld[0].mainEntity.map(q => [q.name, q.acceptedAnswer.text]), shown, f + ' 화면과 JSON-LD의 질문');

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

// 답안지 인쇄: 수능 PDF 5개가 실제로 있고, 숨긴 내신용은 내세우지 않습니다.
const omr = html['omr.html'], files = [...omr.matchAll(/href="(pdf\/[^"]+)"/g)].map(m => m[1]);
assert.deepEqual(files, ['kor', 'math', 'eng', 'hist', 'tamgu'].map(k => `pdf/suneung-${k}.pdf`));
for (const f of files) {
  const fd = fs.openSync(new URL(f, pub)), b = Buffer.alloc(5); fs.readSync(fd, b, 0, 5, 0); fs.closeSync(fd);
  assert.equal(b.toString(), '%PDF-', f);
}
assert.doesNotMatch(omr, /naesin|내신/);
assert.match(omr, /한국교육과정평가원의 공식 답안지가 아닙니다/);
// 바깥에서 받는 글꼴·스크립트·이미지가 없습니다.
assert.doesNotMatch(omr, /<(?:script|img)\b[^>]*src="https?:|<link\b[^>]*rel="(?:stylesheet|preconnect|preload)"[^>]*href="https?:|@import/);
// 문항 수와 시간은 앱 데이터와 같습니다.
const row = name => plain(omr.match(new RegExp(`<li><h3>${name}</h3>[\\s\\S]*?</li>`))[0]);
for (const k of ['kor', 'math', 'eng', 'hist']) {
  const { name, q, min } = SUBJECTS28[k];
  assert.ok(row(name).includes(`${q}문항, ${min}분`), name);
  if (k !== 'math') assert.deepEqual([SUBJECTS[k].q, SUBJECTS[k].min], [q, min], name + ' 두 학년도 같음');
}
assert.ok(row('탐구').includes(`각각 ${SUBJECTS28.tam1.q}문항, ${SUBJECTS28.tam1.min}분`));
assert.equal(SUBJECTS.tam1.q, 20); assert.equal(SUBJECTS28.tam2.q, 25);
assert.deepEqual(SUBJECTS.math.short, [16, 17, 18, 19, 20, 21, 22, 29, 30]);
// 교시 시각은 2028 시간표 페이지와 같습니다.
for (const t of [...html['2028.html'].matchAll(/<span class="interval">([\d:]+) – ([\d:]+)<\/span>/g)].slice(0, 6)) assert.ok(omr.includes(`${t[1]}~${t[2]}`), t[0]);

// 세 페이지가 서로 이어집니다.
assert.ok(html['2028.html'].includes('href="omr.html"') && html['academy.html'].includes('href="omr.html"'));
assert.ok(omr.includes('href="2028.html"') && omr.includes('href="academy.html"'));

// 채점 시간 계산: 넣은 숫자만 곱합니다.
assert.deepEqual(gradeTime({ students: '60', exams: '4', minutes: '2' }), { total: 480, sum: '60명 × 4회 × 2분 = 480분', text: '한 달 8시간' });
assert.equal(gradeTime({ students: 35, exams: 3, minutes: 1.5 }).text, '한 달 2시간 38분');
assert.equal(gradeTime({ students: 5, exams: 1, minutes: 3 }).text, '한 달 15분');
assert.equal(hours(60), '1시간');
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
console.log('SEARCH PAGES OK');
