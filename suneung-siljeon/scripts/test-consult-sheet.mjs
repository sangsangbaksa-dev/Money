// 과목 선택부터 실제 인쇄까지. 가상 시험으로만 검사하며 외부 요청은 차단합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { consultData, sampleConsult } from '../public/js/lib/consult-data.js';
import { FAKE } from './fake-account.mjs';

const example = sampleConsult();
assert.deepEqual(example.focus, { from: 16, to: 20, times: 4, count: 5 });
const exam = (id, day, score, qs, extra = {}) => ({
  id, date: `2026-11-${day}`, title: '비공개 시험명', type: 'suneung', sys: 'y28', subject: '국어',
  total: 45, max: 100, score, right: 45 - qs.length, used: 4590,
  wrong: qs.map(q => ({ q, a: '1', k: '2' })), ...extra,
});
const rows = [
  exam('far', 10, 40, [28]),
  exam('a', 11, 82.25, [2, 3, 4, 5, 16]),
  exam('c', 15, 87, [16, 35], { examAt: 1794710600000 }),
  exam('b', 15, 88, [18, 42], { examAt: 1794707000000 }),
  exam('other', 16, 60, [44], { sys: 'y27' }),
  exam('english', 17, 96, [25, 36], { subject: '영어', used: 3845 }),
  exam('custom', 18, 77, [], { type: 'naesin', subject: '개인과목<img src=x>' }),
  exam('d', 20, 91.5, [17, 19], { wrong: [{ q: '017' }, { q: 17 }, { q: 19 }, { q: 0 }, { q: 80 }] }),
  exam('omit', 21, 30, [26]), exam('missing', 22, null, [9]),
  exam('dupe', 23, 53, [15]), exam('dupe', 24, 54, [15]),
  exam('bad', 33, 55, [15]), exam('unk', 25, 50, [], { total: null }),
];
const seed = { mig: 1, seenWelcome: true, records: rows, statSkip: { omit: true },
  notes: { 'd:017': { status: 'done', memo: '공개금지', unit: '학원명' }, 'd:19': { memo: '개인노트' } } };
assert.equal(consultData([], '국어', () => []), null);

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch(), errors = [];
const p = await browser.newPage({ serviceWorkers: 'block', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
p.setDefaultTimeout(12000);
p.on('pageerror', err => errors.push(err.message));
let payment = false;
await p.route('**/*', route => {
  const u = new URL(route.request().url());
  if (payment && u.hostname === 'esm.sh') return route.fulfill({ contentType: 'text/javascript',
    headers: { 'access-control-allow-origin': '*' }, body: FAKE });
  if (u.origin !== 'http://localhost') return route.abort();
  if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'application/javascript',
    body: 'export const CONFIG=' + JSON.stringify(payment ? { SUPABASE_URL: 'https://fake.supabase.co',
      SUPABASE_ANON_KEY: 'test', CHECKOUT_URL: 'https://pay.test/start',
      PORTAL_URL: 'https://pay.test/manage', PRICE_LABEL: '가상 금액' } : {}) + ';' });
  const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
  return file.startsWith(root) && /\.(html|css|js|svg|webmanifest|webp)$/.test(file) ? route.fulfill({ path: file }) : route.abort();
});
await p.addInitScript(data => {
  for (const [key, value] of Object.entries(data)) localStorage.setItem('md.' + key, JSON.stringify(value));
  window.prints = 0;
  window.print = () => window.prints++;
}, seed);
const view = p.locator('#cs-paper'), subject = p.locator('#cs-subject');
const print = p.locator('#cs-print'), open = p.locator('#cs-open');
const safe = /비공개 시험명|학원명|공개금지|개인과목|개인노트|>영어</;
const snapshot = () => p.evaluate(() => ['records', 'statSkip', 'notes'].map(k => localStorage.getItem('md.' + k)));
try {
  await p.goto('http://localhost/#report');
  await open.waitFor();
  const before = await snapshot();
  await open.click();
  assert.equal(await open.getAttribute('aria-expanded'), 'true');
  assert.equal(await subject.locator('option').count(), 3);
  assert.equal(await subject.evaluate(el => el.selectedOptions[0].text), '국어');
  assert.doesNotMatch(await view.innerHTML(), safe);
  assert.match(await view.innerText(), /첫 회보다 9.25점 높음/);
  assert.deepEqual(await view.locator('tbody td:first-of-type').allTextContents(), ['82.25', '88', '87', '91.5']);
  assert.equal(await view.locator('tbody tr:last-child td:last-child').textContent(), '1개');
  assert.match(await view.innerText(), /4회에 걸쳐 오답이 남은 구간.*16~20번.*복습할 문항 4개/s);
  assert.doesNotMatch(await view.locator('ul').innerText(), /17번/);
  for (const width of [195, 320, 360, 768, 1280]) {
    await p.setViewportSize({ width, height: 850 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, String(width));
  }
  await subject.selectOption({ label: '개인과목<img src=x>' });
  assert.match(await view.innerText(), /선택 과목 상담표/);
  assert.doesNotMatch(await view.innerHTML(), safe);
  await subject.selectOption({ label: '영어' });
  assert.match(await view.innerText(), /영어 상담표.*첫 기록.*64:05/s);
  await subject.selectOption({ label: '국어' });
  assert.deepEqual(await snapshot(), before);
  for (const scheme of ['light', 'dark']) {
    await p.setViewportSize({ width: 360, height: 800 });
    await p.emulateMedia({ colorScheme: scheme, media: 'screen' });
    await print.click();
    assert.ok(await p.locator('body.printing-consult .cs-selected').count());
    await subject.selectOption({ label: '영어' });
    assert.match(await view.innerText(), /국어 상담표/);
    await p.emulateMedia({ colorScheme: scheme, media: 'print' });
    const text = await p.locator('body').innerText();
    assert.doesNotMatch(text, /개인과목|개인노트|공개금지|학원명|비공개 시험명|영어|종합 성적|PDF 저장|리포트|로그인/);
    assert.match(text, /국어 상담표.*다시 풀 날짜/s);
    const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
    const data = pdf.toString('latin1');
    assert.equal((data.match(/\/Type\s*\/Page\b/g) || []).length, 1, scheme + ' A4 1쪽');
    assert.match(data, /\/MediaBox\s*\[0 0 59\d[\d.]* 84\d[\d.]*\]/);
    await p.evaluate(() => dispatchEvent(new Event('afterprint')));
    await p.emulateMedia({ media: 'screen' });
  }
  assert.deepEqual(await snapshot(), before);
  await p.evaluate(() => localStorage.setItem('md.statSkip', JSON.stringify({ omit: true, d: true })));
  await print.click();
  assert.equal(await p.evaluate(() => window.prints), 2, '통계 제외 상태가 바뀌면 바로 인쇄하지 않음');
  assert.doesNotMatch(await view.innerText(), /91\.5/);
  await p.click('#rpprint');
  assert.equal(await p.evaluate(() => window.prints), 2, '종합 리포트도 통계에서 뺀 시험을 재검사');
  await open.click();
  await p.evaluate(() => dispatchEvent(new Event('md-wipe')));
  await print.click();
  assert.equal(await p.evaluate(() => window.prints), 2);
  await p.goto('http://localhost/?preview#plus');
  const preview = p.locator('#cs-example');
  const saved = await snapshot();
  await preview.locator('summary').click();
  assert.match(await preview.innerText(), /가상 기록.*예시입니다/s);
  assert.deepEqual(await snapshot(), saved);
  const mock = await preview.locator('.cs-sheet').innerText();
  // 공개 소개와 계정 화면에서 예시가 달라지지 않게 같은 내용을 대조합니다.
  await p.goto('http://localhost/intro.html#consult');
  const demo = p.locator('#consult-sample .cs-sheet');
  await demo.waitFor();
  assert.equal((await demo.innerText()).replace(/\s/g, ''), mock.replace(/\s/g, ''));
  assert.doesNotMatch(await demo.innerHTML(), safe);
  assert.deepEqual(await snapshot(), saved);
  await p.locator('#consult summary').press('Enter');
  assert.equal(await demo.isVisible(), false);
  await p.locator('.guide-links a[href="#features"]').click();
  await p.locator('#features a[href="#consult"]').click();
  assert.equal(await demo.isVisible(), true);
  await p.locator('#consult summary').press('Enter');
  await p.locator('.guide-links a[href="#price"]').click();
  await p.locator('#price a[href="#consult"]').click();
  assert.equal(await demo.isVisible(), true);
  assert.equal(await p.locator('#consult a[data-app]').getAttribute('href'), './?practice=kor#setup');
  assert.deepEqual(await snapshot(), saved);
  payment = true;
  await p.addInitScript(() => {
    const user = { id: 'student', user_metadata: { kind: 'student' } };
    localStorage.setItem('fake.user', JSON.stringify(user));
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
  });
  await p.goto('http://localhost/?configured#report');
  await p.locator('#rpgo').waitFor();
  assert.equal(await p.locator('#cs-open,.rpmore,.rplock').count(), 0);
  await preview.locator('summary').click();
  assert.match(await preview.innerText(), /가상 기록/);
  assert.deepEqual(errors, []);
  console.log('CONSULT SHEET OK · 최근 동일 구성 4회, 중복·제외·해결, 개인 정보, 인쇄 잠금, 명암별 A4 한 장, 예시와 결제 상태');
} finally { await browser.close(); }
