// node scripts/test-classroom.mjs
// 교실용 타이머는 참가자 명단이나 점수 없이 교사용 기기 한 대에서만 진행합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-background-networking'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], clips = [];
  ctx.setDefaultTimeout(6000);
  await ctx.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url()), file = path.resolve(root, '.' + pathname);
    if (origin !== base || !file.startsWith(root) || r.request().method() !== 'GET') return r.abort();
    if (pathname.endsWith('.mp3')) clips.push(pathname);
    if (!/\.(css|js|html|webp|svg|mp3)$/.test(file)) return r.abort();
    return r.fulfill({ path: file });
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(v) {
      if (window.refuse) throw new Error('denied');
      window.invite = v;
    } } });
  });
  await p.clock.install({ time: new Date('2027-11-17T14:59:48Z') });
  await p.goto(base + '/classroom.html');
  const link = 'https://suneungsiljeon.vercel.app/intro.html?set=202801&subject=kor#trial';
  const fit = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  for (const [width, height] of [[195, 422], [390, 844], [844, 390], [768, 1024], [1360, 840]]) {
    await p.setViewportSize({ width, height });
    await fit();
    await p.click('#ready [data-join]');
    await fit();
    assert.equal(await p.getAttribute('.code', 'href'), new URL(link).href.slice(new URL(link).origin.length + 1));
    await p.click('#join [data-back]');
  }
  assert.equal(await p.getAttribute('.worksheet', 'href'), 'intro/30s-omr.pdf');
  await p.click('#sound');
  assert.ok(await p.isDisabled('#preview'));
  await p.click('#begin');
  await p.focus('#cancel');
  await p.keyboard.down('Enter');
  await p.keyboard.down('Enter');
  await p.keyboard.up('Enter');
  assert.ok(await p.isVisible('#clock'));
  assert.match(await p.textContent('#cancel'), /중단/);
  await p.clock.fastForward(4600);
  assert.equal(await p.textContent('#cancel'), '처음으로');
  await p.click('#cancel');
  await p.click('#cancel');
  assert.ok(await p.isVisible('#ready'));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.focus('#begin'); await p.keyboard.press('Enter');
  await p.clock.fastForward(26100);
  assert.ok(await p.isVisible('#clock.urgent'));
  assert.ok(await p.isHidden('#show'));
  await p.clock.fastForward(5000);
  await p.waitForSelector('#show');
  assert.equal(await p.textContent('#count'), '00:00');
  await fit();
  assert.deepEqual(clips, []);
  await p.click('#show');
  assert.equal((await p.locator('#key b').allTextContents()).join(''), '3521245431');
  await p.click('#review [data-join]');
  await p.click('#copy');
  assert.equal(await p.evaluate(() => window.invite), link);
  await p.evaluate(() => { window.refuse = true; });
  await p.click('#copy');
  await p.waitForSelector('#manual');
  assert.equal(await p.inputValue('#manual'), link);
  await p.click('#join [data-back]');
  assert.ok(await p.isVisible('#review'));
  await p.click('#review [data-back]');
  await p.click('#sound');
  await Promise.all([p.waitForRequest(/kor-ready\.mp3$/), p.click('#preview')]);
  await Promise.all([p.waitForRequest(/kor-start\.mp3$/), p.click('#begin')]);
  await p.click('#sound');
  assert.equal(await p.getAttribute('#preview', 'aria-pressed'), 'false');
  await p.clock.fastForward(90000);
  assert.equal(await p.textContent('#count'), '00:00');
  assert.ok(clips.some(f => f.endsWith('kor-ready.mp3')));
  assert.ok(clips.some(f => f.endsWith('kor-start.mp3')));
  assert.deepEqual(errors, []);
  console.log('CLASSROOM OK');
} finally { await browser.close(); }
