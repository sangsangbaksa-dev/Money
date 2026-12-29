// 공개 설정을 바꾸지 않고 합성 연락처를 주입합니다. 접수 페이지를 열거나 메일을 보내지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { publicContact, sellerText } from '../public/intro/contact.js';

const contact = { operator:'연습 운영팀', email:'help+desk@contact.test', academyUrl:'https://apply.contact.test/form' };
const seller = {
  company:'가상상점', representative:'가상담당자', phone:'02-0000-0001', address:'가상시 시험로 0',
  businessNumber:'000-00-00001', mailOrderNumber:'제 2026-가상구-0001호',
};
const approved = { ...contact, seller };
assert.deepEqual(publicContact(null), { name:'', email:'', academy:'' });
for (const operator of [null, [], ' ', '미정', '운영자명', '미확정', 'a@b.test', '준비중', '---', '[운영자]', '<가상>', '이름\n', '이\u202e름', '가'.repeat(81)]) {
  assert.equal(publicContact({ ...contact, operator }).email, '');
}
for (const email of [null, [], 'a@@mail.test', 'a..b@mail.test', '.a@mail.test', 'a.@mail.test',
  'a@-mail.test', 'a@mail-.test', 'a@mail..test', 'a@127.0.0.1', 'a@box.local', 'a@mail.test#x',
  'a@mail.test\n', 'a@mail.test?subject=hello', 'a%0d%0a@mail.test', 'a'.repeat(65) + '@mail.test']) {
  assert.equal(publicContact({ ...contact, email }).name, '');
}
for (const url of [null, {}, 'https://domain', 'https://@mail.test', 'https://-bad.test', 'https://bad-.test',
  'https://mail.test.', 'https://bad..test', 'https://127.0.0.1', 'https://mail.local', 'https://mail.invalid',
  'https://apply.test//', 'https://apply.test/path/..', 'https://apply.test/path/%2e%2e/form',
  'https://apply.test/ask%3Ffrom%3Dhome', 'https://apply.test/%2fnew', 'https://apply.test/%25x',
  'https://apply.test/#apply', 'https://apply.test/\u202efile', 'https://apply.test/\n', 'https://apply.test/%']) {
  assert.equal(publicContact({ ...contact, academyUrl:url }).academy, '');
}
for (const academyUrl of ['https://apply.contact.test/forms/entry_2/', 'https://신청.연습.test/도입/상담']) {
  assert.equal(publicContact({ ...contact, academyUrl }).academy, new URL(academyUrl).href);
}
assert.equal(sellerText({ seller }), '');
for (const key of Object.keys(seller)) {
  assert.equal(sellerText({ ...contact, seller:{ ...seller, [key]:'' } }), '');
}
for (const item of [{ phone:'미정' }, { phone:'02-0000-0000' }, { company:'<상호>' }, { address:'준비 중' }, { representative:'[담당]' },
  { businessNumber:'000-00-00000' }, { mailOrderNumber:'신고 예정' }]) {
  assert.equal(sellerText({ ...contact, seller:{ ...seller, ...item } }), '');
}
for (const value of Object.values(seller)) assert.ok(sellerText(approved).includes(value));

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const script = await readFile(path.join(root, 'intro/contact.js'), 'utf8');
const browser = await chromium.launch({ args:['--blink-settings=minimumFontSize=28', '--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
const errors = [];
let outbound = 0;
try {
  const cases = [
    [{}, false, false, false],
    [approved, true, true, true],
    [{ academyUrl:contact.academyUrl }, false, false, true],
    [{ operator:contact.operator, email:contact.email }, true, false, false],
    [{ ...approved, seller:{ ...seller, address:'' } }, true, false, true],
    [{ ...approved, email:'', academyUrl:'https://apply.contact.test/?prefill=x' }, false, false, false],
  ];
  for (const [data, operator, details, link] of cases) {
    // 공개 값만 교체해 실제 페이지의 모듈 등록 시점과 자동 표시 경로까지 사용합니다.
    const source = script.replace(/^export const CONTACT = \{[\s\S]*?^\};/m,
      () => 'export const CONTACT = ' + JSON.stringify(data) + ';');
    assert.ok(source !== script, '테스트용 공개 설정 대체');
    const ctx = await browser.newContext({ serviceWorkers:'block', reducedMotion:'reduce', colorScheme:details ? 'dark' : 'light' });
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      // 학원 소개가 원래 참조하는 공개 글꼴 CSS만 빈 로컬 응답으로 대체합니다.
      if (url.origin === 'https://cdn.jsdelivr.net' && !url.search && url.pathname.startsWith('/npm/pretendard@')
          && route.request().resourceType() === 'stylesheet') return route.fulfill({ contentType:'text/css', body:'' });
      if (url.origin !== origin) {
        outbound++;
        return route.abort();
      }
      if (url.pathname === '/intro/contact.js') return route.fulfill({ contentType:'application/javascript', body:source });
      const file = path.resolve(root, '.' + url.pathname);
      return file.startsWith(root) ? route.fulfill({ path:file }).catch(() => route.abort()) : route.abort();
    });
    const page = await ctx.newPage();
    page.on('pageerror', error => errors.push(error.name));
    for (const key of ['terms', 'privacy']) {
      await page.goto(origin + '/' + key + '.html');
      const box = page.locator('[data-operator]');
      assert.equal(await box.locator('a').getAttribute('href'), operator ? 'mailto:' + contact.email : './#account');
      const text = await box.innerText();
      assert.equal(text.includes(contact.operator), operator);
      for (const value of Object.values(seller)) assert.equal(text.includes(value), details);
      assert.equal(await box.locator('span *').count(), 0);
      for (const width of [195, 320, 360, 768, 1280]) {
        await page.setViewportSize({ width, height:844 });
        assert.ok(await box.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1));
      }
    }
    await page.goto(origin + '/academy.html?source=synthetic#time');
    await page.fill('.calc [name=check]', '45');
    const links = page.getByRole('link', { name:/학원 도입 문의/ });
    assert.equal(await links.count(), link ? 2 : 0);
    for (const a of await links.all()) {
      assert.equal(await a.getAttribute('href'), contact.academyUrl);
      await a.focus();
      assert.ok(await a.evaluate(el => el === document.activeElement));
      assert.equal(await a.getAttribute('target'), '_blank');
      assert.equal(await a.getAttribute('rel'), 'noopener noreferrer');
    }
    await ctx.close();
  }
  assert.deepEqual(errors, []);
  assert.equal(outbound, 0);
  console.log('OFFER CONTACT OK · 자동 등록 6상태, 연락처·판매자 확인, 확대 5종, 정보 전달 없음');
} finally { await browser.close(); }
