// 공개 페이지의 안내가 실제 기능과 맞는지, 링크와 고지한 판 번호가 파일과 같은지 봅니다: node scripts/test-bug30-r2-public.mjs (브라우저 없이 돕니다)
import assert from 'node:assert/strict';
import fs from 'node:fs';

const pub = new URL('../public/', import.meta.url), BASE = 'https://suneungsiljeon.vercel.app/';
const read = f => fs.readFileSync(new URL(f, pub), 'utf8'), has = f => fs.existsSync(new URL(f, pub));

// 1. 제공하는 문제에 대한 설명이 체험 문제와 AI 변형 문제가 있는 실제 기능과 같습니다.
{
  const terms = read('terms.html');
  assert.ok(has('practice.html') && has('handouts/math-practice.pdf'));
  for (const f of ['terms.html', 'handout.html']) assert.doesNotMatch(read(f), /시험 문제[는를] 제공하지/, f);
  assert.match(terms, /기출문제와 다른 출판사의 문제는 제공하지 않습니다\. 체험용 수학 문제는 직접 만들었고, 실전쌤과 학원용의 변형 문제는 AI가 만듭니다\./);
  assert.match(terms, /다른 사람에게 나눠 주거나 판매하려면 권리자의 허락을 받아야 합니다/);
  assert.match(read('handout.html'), /기출문제를 제공하지 않으며/);
}

// 2. 화면 답안지 머리글은 연습용임을 밝히고 칸을 넘치지 않습니다.
{
  const src = read('js/exam/omr-form.js'), [, x0, x1, tpl] = src.match(/at\((\d+), \d+, (\d+), \d+, 'fyear', `([^`]+)`\)/);
  const css = read('css/omr-form.css').match(/\.real \.fyear\{font-size:calc\(([\d.]+) \* var\(--p\)\)[^}]*letter-spacing:-([\d.]+)em/);
  // 글자 폭을 넉넉히 잡습니다: 한글 1em, 숫자 0.65em, 빈칸 0.35em
  for (const year of ['2027', '2028']) {
    const text = tpl.replace('${year}', year), em = [...text].reduce((n, c) => n + (c === ' ' ? .35 : /\d/.test(c) ? .65 : 1) - css[2], 0);
    assert.equal(text, year + '학년도 수능 대비 연습용 답안지');
    assert.ok(em * css[1] < x1 - x0 - 40, `머리글 폭 ${(em * css[1]).toFixed(0)} / ${x1 - x0}`);
  }
  assert.match(read('intro.html'), /연습용 양식입니다\. 평가원의 공식 답안지가 아닙니다\./);
}

// 3. 설치 이름과 설명은 문제지를 직접 준비하는 앱임을 알립니다.
{
  const man = JSON.parse(read('manifest.webmanifest')), desc = read('index.html').match(/name="description" content="([^"]+)"/)[1];
  assert.equal(man.short_name, '수능실전'); assert.ok(man.name.startsWith('수능실전 · '));
  for (const s of [man.description, desc]) assert.match(s, /^가지고 있는 모의고사를 /);
  for (const s of [man.name, man.description, desc]) assert.doesNotMatch(s, /실감/);
}

// 4. 문제나 답안지를 보여 주는 공개 페이지마다 같은 안내가 있습니다.
for (const f of ['intro.html', '2028.html', 'omr.html', 'sound.html', 'academy.html', 'practice.html', 'handout.html'])
  assert.match(read(f), /실제 시험 기관과 관련이 없는 연습용 서비스입니다/, f);

// 5·6. 방송 자료의 이용 조건과 합성 음성 표시
assert.match(read('sound.html'), /이용 조건은 게시한 기관에서 확인하세요\. 이용할 권한이 있는 파일만/); assert.doesNotMatch(read('sound.html'), /그 녹음을 쓸 수 있습니다/);
assert.match(read('js/services/broadcast-panel.js'), /이용 조건은 게시한 기관에서 확인/);
assert.match(read('intro.html'), /id="sound-types">합성 음성 준비 방송과 본령, 21초</); assert.match(read('intro.html'), /기본 방송은 합성 음성으로 만든 연습용입니다/);

// 7. 오픈소스 고지의 판 번호와 저작권 줄이 실제로 쓰는 파일과 같습니다.
{
  const page = read('licenses.html'), pdf = read('vendor/pdfjs/pdf.min.mjs'), three = read('vendor/three/three.min.js');
  assert.match(read('terms.html'), /href="licenses\.html"/);
  assert.ok(page.includes('pdf.js ' + pdf.match(/pdfjsVersion = ([\d.]+)/)[1]) && read('vendor/pdfjs/VERSION').includes(pdf.match(/pdfjsVersion = ([\d.]+)/)[1]));
  assert.ok(page.includes('core-js ' + pdf.match(/version:"([\d.]+)",mode:[^}]{0,80}Denis Pushkarev/s)?.[1]) || page.includes('core-js ' + pdf.match(/push\(\{version:"([\d.]+)"/)[1]));
  assert.ok(page.includes('2013–2025 Denis Pushkarev (zloirock.ru)') && pdf.includes('2013–2025 Denis Pushkarev (zloirock.ru)'));
  assert.match(page, /The above copyright notice and this permission notice shall be included in\s+all copies/);
  assert.ok(page.includes('three.js r188') && three.includes('="188"')); assert.ok(page.includes(read('vendor/three/LICENSE').match(/Copyright .+/)[0].trim()));
  assert.ok(page.includes('Pretendard ' + read('index.html').match(/pretendard@([\d.]+)\//)[1]));
  // 라이선스 원문이 있는 폴더는 모두 이 페이지에서 갈 수 있습니다.
  for (const d of ['vendor/pdfjs/', 'vendor/pdfjs/cmaps/', 'vendor/pdfjs/standard_fonts/', 'vendor/pdfjs/iccs/', 'vendor/three/'])
    for (const f of fs.readdirSync(new URL(d, pub)).filter(f => /^LICENSE/.test(f))) assert.ok(page.includes(`href="${d + f}"`), d + f);
}

// 8. 구독을 관리할 주소까지 있어야 구매 주소가 생깁니다. 지금은 모두 비어 있어 구매 버튼이 없습니다.
{
  const src = read('js/config.js'), account = read('js/lib/account.js');
  for (const k of ['CHECKOUT_URL', 'PORTAL_URL', 'PRICE_LABEL']) assert.match(src, new RegExp(`${k}: ''`));
  const { CONFIG } = await import('../public/js/config.js'), { hasCheckout, portalUrl } = await import('../public/js/lib/account.js');
  const set = (CHECKOUT_URL, PORTAL_URL, PRICE_LABEL = '예시') => { Object.assign(CONFIG, { CHECKOUT_URL, PORTAL_URL, PRICE_LABEL }); return hasCheckout(); };
  const buy = 'https://pay.example.com/buy', manage = 'https://pay.example.com/manage';
  assert.equal(set('', '', ''), false);
  for (const bad of ['', '   ', 'http://pay.example.com/manage', '준비 중', undefined]) { assert.equal(set(buy, bad), false, '관리 주소 ' + bad); assert.equal(portalUrl(), null); }
  assert.equal(set(buy, manage), true); assert.equal(set('', manage), false);
  assert.match(account, /export function checkoutUrl\(\) \{\s*const u = checkout\(\);/); // 화면의 구매 주소도 같은 조건을 씁니다
  set('', '', '');
}

// 공개 페이지의 링크: 파일과 문서 안의 위치가 실제로 있습니다.
for (const f of fs.readdirSync(pub).filter(f => f.endsWith('.html') && f !== 'index.html')) {
  const s = read(f);
  for (const [, raw] of s.matchAll(/<(?:a|link|script|img)\b[^>]*\b(?:href|src)="([^"]+)"/g)) {
    if (/^(?:https?:|mailto:|data:)/.test(raw)) continue;
    const u = new URL(raw.replaceAll('&amp;', '&'), BASE + f), file = decodeURIComponent(u.pathname.slice(1));
    if (!file) continue; // 앱 주소는 test-search-pages가 봅니다
    assert.ok(has(file), `${f} → ${raw}`);
    if (u.hash && file.endsWith('.html')) assert.ok(read(file).includes(`id="${u.hash.slice(1)}"`), `${f} → ${raw} 위치`);
  }
}
console.log('BUG30 R2 PUBLIC OK');
