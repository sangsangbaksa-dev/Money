// 홈에서 고른 화면과 실제 시험이 일치하고, 진행 중인 다른 답안은 보존해야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const base = 'http://localhost', errors = [];
const get = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const mode = page => page.locator('.start-mode :checked').inputValue();
const home = async page => {
  await page.goto(base + '/#home');
  await page.waitForSelector('#quick-go');
};
async function open(phone) {
  const viewport = { width: phone ? 360 : 1280, height: 844 };
  const ctx = await browser.newContext({ viewport, screen: viewport, hasTouch: phone, isMobile: phone,
    serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: phone ? 'dark' : 'light' });
  ctx.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  await ctx.addInitScript(phone => {
    if (location.protocol !== 'http:') return;
    localStorage.setItem('md.seenWelcome', 'true');
    if (!localStorage.getItem('md.cfg')) localStorage.setItem('md.cfg', JSON.stringify({
      scope: 'one', subject: 'math', mathLayout: 'practice', mathLayoutChosen: true,
      omr: phone ? 'digital' : 'paper', noise: 'off', voice: phone ? 'off' : 'on', prep: '0'
    }));
  }, phone);
  const page = await ctx.newPage();
  await home(page);
  return page;
}

try {
  const phone = await open(true);
  for (const width of [195, 320, 360]) {
    await phone.setViewportSize({ width, height: 844 });
    assert.ok(await phone.locator('.start-panel').evaluate(panel =>
      panel.scrollWidth <= panel.clientWidth + 1 && [...panel.querySelectorAll('.start-mode label')].every(el => el.offsetHeight >= 44)
    ), `${width}px 시험 화면 선택 영역`);
  }
  assert.equal(await mode(phone), 'paper');
  assert.match(await phone.innerText('#start-sum'), /수학 · OMR 없음 · 방송 꺼짐/);
  assert.equal(await get(phone, 'suneung-siljeon-omr-choice-phone'), null);
  const before = await get(phone, 'md.cfg');
  await phone.getByText('화면 OMR', { exact: true }).tap();
  assert.equal(await get(phone, 'suneung-siljeon-omr-choice-phone'), 'digital');
  assert.equal(await get(phone, 'md.cfg'), before, '시험 시작 전에 최근 설정을 덮지 않습니다');
  await phone.tap('.start-go [data-go=setup]');
  assert.equal(await phone.inputValue('[name=omr]'), 'digital');
  await home(phone);
  assert.equal(await mode(phone), 'digital');
  await phone.tap('[data-pick=kor]');
  assert.match(await phone.innerText('#start-sum'), /국어 · 화면 OMR/);
  await phone.tap('#quick-go');
  const mark = '#omr .b[data-q="1"][data-v="2"]';
  await phone.tap(mark);
  assert.equal(JSON.parse(await get(phone, 'md.cfg')).mathLayout, 'practice');
  await phone.goBack();
  await phone.getByRole('radio', { name: '화면 OMR' }).press('ArrowRight');
  assert.equal(await mode(phone), 'paper');
  await phone.tap('#quick-go');
  await phone.tap('.dlg [data-a="0"]');
  await phone.tap('#now-go');
  await phone.waitForSelector(mark + '.on');

  const pc = await open(false);
  const stale = await pc.context().newPage();
  await home(stale);
  assert.equal(await mode(pc), 'digital');
  await pc.getByRole('radio', { name: '화면 OMR' }).press('ArrowRight');
  assert.equal(await mode(pc), 'paper');
  await pc.keyboard.press('Tab');
  assert.equal(await pc.evaluate(() => document.activeElement.id), 'quick-go');
  await pc.keyboard.press('Enter');
  await pc.waitForSelector('.examtop.watch-only');
  assert.equal(await pc.locator('#omr').count(), 0);
  assert.equal(await get(pc, 'suneung-siljeon-omr-choice-desktop'), 'paper');
  const currentId = async () => JSON.parse(await get(pc, 'md.examRun')).run.queue[0].recordId;
  const id = await currentId();
  assert.ok(id);
  await stale.click('#quick-go');
  await stale.click('.dlg [data-a="0"]');
  assert.equal(await currentId(), id);
  assert.equal(JSON.parse(await get(pc, 'md.cfg')).omr, 'paper');
  assert.equal(await stale.locator('#omr').count(), 0);
  // 다른 탭이 체제나 기기 화면을 바꾼 경우 최신 과목을 다시 고르기 전에 시작하지 않습니다.
  const old = await open(true), edited = await old.context().newPage();
  await old.tap('[data-pick=tam1]');
  assert.match(await old.innerText('#start-sum'), /통합사회/);
  await edited.goto(base + '/#setup');
  await edited.selectOption('[name=sys]', 'y27');
  await edited.waitForSelector('[name=korC]');
  const updated = await get(edited, 'md.cfg');
  const reselect = async () => {
    await old.tap('#quick-go');
    await old.waitForSelector('#quick-go:disabled');
    assert.equal(await get(old, 'md.examRun'), null);
    assert.equal(await get(old, 'md.cfg'), updated);
    assert.equal(await old.locator('[data-pick][aria-pressed=true]').count(), 0);
    assert.equal(await old.evaluate(() => document.activeElement.dataset.pick), 'tam1');
    await old.keyboard.press('Enter');
  };
  await reselect();
  assert.match(await old.innerText('.start-cap p'), /2027/);
  assert.match(await old.innerText('#start-sum'), /생활과 윤리/);
  await home(edited);
  await edited.getByText('화면 OMR', { exact: true }).tap();
  await reselect();
  assert.equal(await mode(old), 'digital');
  await old.tap('#quick-go'); await old.waitForSelector('#omr');
  const selected = JSON.parse(await get(old, 'md.examRun')).run.queue[0];
  assert.deepEqual([selected.title, selected.spec.q, selected.spec.min], ['생활과 윤리', 20, 30]);
  assert.deepEqual(errors, []);
  console.log('HOME OK · 터치와 키보드, 기기별 설정, 시험 화면, 취소 후 답안 재개와 다른 탭 보호');
} finally {
  await browser.close();
}
