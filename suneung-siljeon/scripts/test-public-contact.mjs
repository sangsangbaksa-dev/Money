// 실제 문의 주소를 열거나 이메일을 보내지 않습니다. 테스트 주소만 가상 환경에 넣습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicContact } from '../public/intro/contact.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const data = { operator: '테스트 운영', email: 'help@practice.test', academyUrl: 'https://apply.practice.test/academy' };
assert.deepEqual(publicContact(data), { name: data.operator, email: data.email, academy: data.academyUrl });
assert.equal(publicContact({ operator: data.operator }).email, '');
assert.equal(publicContact({ email: data.email }).name, '');
for (const v of [null, true, '', 'help', '이름 <help@practice.test>', 'a@b.test?body=text', 'a@b.test\ncc:b@c.com']) {
  assert.equal(publicContact({ ...data, email: v }).email, '');
}
for (const v of ['', '/form', 'http://apply.test', 'not a URL', 'https://no-domain', 'https://username@a.test',
  'https://apply.test?students=60', 'https://apply.test/#id', 'https://x.test\\y.test', 'data:text/plain,text']) {
  assert.equal(publicContact({ ...data, academyUrl: v }).academy, '');
}
const browser = await chromium.launch(), errors = [], outbound = [];
try {
  for (const enabled of [false, true]) {
    const p = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        if (url.hostname.endsWith('practice.test')) outbound.push(url.hostname);
        return route.abort();
      }
      if (url.pathname === '/intro/contact.js') {
        const script = `import {showContact} from '/test-module.js';showContact(document, ${JSON.stringify(enabled ? data : {})});`;
        return route.fulfill({ contentType: 'application/javascript', body: script });
      }
      // 테스트 모듈은 설정값을 읽기 전에 자동 연결을 제외합니다.
      if (url.pathname === '/test-module.js') {
        const { readFile } = await import('node:fs/promises');
        const src = await readFile(path.join(root, 'intro/contact.js'), 'utf8');
        return route.fulfill({ contentType: 'application/javascript', body: src.split("if (typeof document !== 'undefined')")[0] });
      }
      const file = path.resolve(root, '.' + url.pathname);
      return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
    });
    for (const doc of ['terms', 'privacy']) {
      await p.goto(`${origin}/${doc}.html`);
      const box = p.locator('[data-operator]');
      assert.doesNotMatch(await box.innerText(), /\[운영자|\[연락/);
      const href = await box.locator('a').getAttribute('href');
      assert.equal(href, enabled ? 'mailto:' + data.email : './#account');
      if (enabled) assert.ok((await box.innerText()).includes(data.operator));
    }
    await p.goto(origin + '/academy.html#time');
    const contacts = p.locator('a', { hasText: '학원 도입 문의' });
    assert.equal(await contacts.count(), enabled ? 2 : 0);
    await p.fill('.calc [name=check]', '45');
    for (const link of await contacts.all()) {
      assert.ok(await link.isVisible());
      assert.equal(await link.getAttribute('href'), data.academyUrl);
      assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(await link.getAttribute('target'), '_blank');
    }
    for (const width of [195, 320, 360, 768, 1280]) {
      await p.setViewportSize({ width, height: 820 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, String(width));
    }
    await p.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(outbound, []);
  console.log('PUBLIC CONTACT OK · 미설정·공개 연락처·별도 도입 주소, 자동 전송 없음, 화면 5종');
} finally { await browser.close(); }
