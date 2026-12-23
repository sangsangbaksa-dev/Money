// node scripts/test-invite.mjs
// 도전 전 초대장과 콕이의 예시를 로컬에서 확인합니다. 공유 메뉴와 클립보드는 모의 동작입니다.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buffer } from 'node:stream/consumers';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-background-networking'] });
after(() => browser.close());

async function open(t, width = 390) {
  const page = await browser.newPage({
    viewport: { width, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce'
  });
  t.after(() => page.close());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(8000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(root, '.' + url.pathname);
    if (url.origin !== origin || !file.startsWith(root) || route.request().method() !== 'GET') return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(value) {
        if (window.deny) throw Error('denied');
        window.copied = value;
      }
    } });
    Object.defineProperty(navigator, 'share', { value: async payload => {
      if (window.cancelShare) throw new DOMException('cancel', 'AbortError');
      window.shared = payload;
    } });
  });
  await page.clock.setFixedTime(new Date('2027-02-28T14:59:59Z'));
  await page.goto(origin + '/intro.html?ref=unrelated&set=123&subject=math#together');
  await page.waitForSelector('#set-copy');
  return page;
}

test('실수 두 칸을 바로잡은 다음에만 30초 도전이 나타나며 다시 풀 수 있습니다', async t => {
  const p = await open(t);
  const next = p.locator('#next-trial');
  assert.equal(await next.isVisible(), false);
  for (const [row, value] of [[1, 3], [3, 5]]) {
    await p.locator(`#crows [data-row="${row}"][data-value="${value}"]`).click();
  }
  assert.equal(await next.isVisible(), true);
  assert.match(await p.getAttribute('#check-face', 'src'), /happy-/);
  await next.click();
  await p.waitForSelector('#md-trial[open]');
  await p.keyboard.press('Escape');
  await p.waitForURL('**#together');
  await p.click('#reset');
  assert.equal(await next.isVisible(), false);
  assert.equal(await p.locator('#crows .miss').count(), 2);
});

test('자정 이후에도 링크·QR·내 시작은 같은 세트이며 이전 주소의 매개변수는 따르지 않습니다', async t => {
  const p = await open(t, 740);
  const invite = origin + '/intro.html?set=20270228&subject=lang2#trial';
  await p.clock.setFixedTime(new Date('2027-02-28T15:00:01Z'));
  assert.equal(await p.locator('#set-subject option').count(), 6);
  await p.selectOption('#set-subject', 'lang2');
  assert.equal(await p.textContent('#set-subject option:checked'), '제2외국어/한문');
  assert.equal(await p.getAttribute('#set-start', 'href'), invite);
  await p.click('#set-copy');
  assert.equal(await p.evaluate(() => window.copied), invite);
  await p.click('#set-share');
  assert.equal(await p.evaluate(() => window.shared.url), invite);
  const qr = await p.locator('#set-qr').evaluate(el => el.toDataURL());
  for (const width of [195, 320, 390, 740, 768, 1024, 1366]) {
    await p.setViewportSize({ width, height: 738 });
    assert.equal(await p.locator('#set-qr').evaluate(el => el.clientWidth % 45), 0);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
  }
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#set-save')]);
  assert.equal(file.suggestedFilename(), 'suneungsiljeon-invite.png');
  const png = await buffer(await file.createReadStream());
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
  await p.click('#set-start');
  await p.waitForSelector('#md-trial[open]');
  assert.equal(p.url(), invite);
  assert.equal(await p.inputValue('#md-trial select'), 'lang2');
  await p.click('[data-act="sound"]');
  await p.click('[data-act="start"]');
  for (let i = 0; i < 10; i++) await p.keyboard.press('2');
  await p.click('[data-act="finish"]');
  await p.click('[data-act="qr"]');
  assert.equal(await p.locator('#md-trial canvas').evaluate(el => el.toDataURL()), qr);
  assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0);
});

test('공유 취소는 전송하지 않고 복사 권한이 없을 때는 안전한 주소만 보입니다', async t => {
  const p = await open(t);
  await p.evaluate(() => { window.deny = window.cancelShare = true; });
  await p.click('#set-share');
  assert.equal(await p.evaluate(() => window.shared), undefined);
  assert.equal(await p.isVisible('#set-url'), false);
  await p.click('#set-copy');
  assert.equal(await p.isVisible('#set-url'), true);
  assert.equal(await p.inputValue('#set-url'), origin + '/intro.html?set=20270228&subject=kor#trial');
  await p.selectOption('#set-subject', 'tam2');
  assert.equal(await p.isVisible('#set-url'), false);
  assert.equal(await p.textContent('#set-message'), '');
});

test('스터디 초대장은 과목과 날짜를 유지하고 시각과 표정은 링크에 넣지 않습니다', async t => {
  const p = await open(t, 320);
  await p.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: p => !!p.files?.length }));
  await p.selectOption('#set-subject', 'tam1');
  await p.click('#custom-invite');
  await p.waitForSelector('#save:enabled');
  assert.equal(await p.inputValue('#subject'), 'tam1');
  assert.equal(await p.inputValue('#day'), '2027-02-28');
  await p.fill('#day', '2028-02-29');
  await p.fill('#time', '19:00');
  await p.click('#poses button:last-child');
  const url = 'https://suneungsiljeon.vercel.app/intro.html?set=20280229&subject=tam1#trial';
  for (const height of [1080, 1350, 1920]) {
    await p.click('[data-height="' + height + '"]');
    assert.equal(await p.locator('#art').evaluate(el => el.height), height);
    await p.click('#copy');
    assert.equal(await p.evaluate(() => window.copied), url);
  }
  await p.click('#message');
  const msg = await p.evaluate(() => window.copied);
  assert.match(msg, /2028년 2월 29일 \(화\) 19:00/);
  assert.ok(msg.endsWith(url));
  await p.click('#share'); await p.waitForFunction(() => !!window.shared);
  const shared = await p.evaluate(async () => {
    const f = window.shared.files[0], view = new DataView(await f.arrayBuffer());
    return { type: f.type, width:view.getUint32(16), height:view.getUint32(20), text:window.shared.text };
  });
  assert.deepEqual(shared,{type:'image/png',width:1080,height:1920,text:msg});
  await p.evaluate(() => { window.cancelShare=true; window.shared=null; window.copied=null; });
  await p.click('#share'); await p.waitForFunction(() => !document.querySelector('#share').disabled);
  assert.equal(await p.evaluate(() => window.shared),null);
  assert.equal(await p.evaluate(() => window.copied),null);
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
  const png = await buffer(await file.createReadStream());
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1920);
  await p.fill('#day', '');
  assert.equal(await p.isDisabled('#copy'), true);
  assert.equal(await p.isVisible('#open'), false);
  assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0);
});
