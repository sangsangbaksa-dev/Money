// Small-screen keyboard checklist: focus should not jump back to timer after a task changes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ viewport: { width: 320, height: 568 }, screen: { width: 320, height: 568 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()); if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return f.startsWith(root) ? r.fulfill({ path: f }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  await p.addInitScript(() => { localStorage.setItem('md.mig', '1'); localStorage.setItem('md.seenWelcome', 'true'); });
  await p.goto('http://localhost/#home'); await p.waitForSelector('#task-add');
  for (const text of ['수학 기출 문제 다시 풀기', '영어 듣기 15분', 'W'.repeat(60)]) {
    await p.locator('#task-add input').fill(text); await p.locator('#task-add button').tap();
  }
  const homeTask = p.locator('#task-list input').nth(1);
  await homeTask.focus(); await p.keyboard.press('Space');
  assert.ok(await homeTask.evaluate(e => e.checked && document.activeElement === e));
  await p.keyboard.press('Tab');
  assert.ok(await p.locator('#task-list input').nth(2).evaluate(e => e === document.activeElement));
  await p.locator('.dash-title [data-go=study]').tap(); await p.waitForSelector('#todo li');
  const task = p.locator('#todo .ck').nth(1), next = p.locator('#todo .ck').nth(2);
  await task.focus(); const y = await p.evaluate(() => scrollY);
  await p.keyboard.press('Space');
  assert.equal(await task.getAttribute('aria-pressed'), 'false');
  assert.ok(await task.evaluate(e => document.activeElement === e), 'keyboard focus discarded after redraw');
  assert.equal(await p.evaluate(() => scrollY), y, 'scroll jumped away from the checklist');
  await p.keyboard.press('Tab');
  assert.ok(await p.locator('#todo [data-del="1"]').evaluate(e => document.activeElement === e));
  await p.keyboard.press('Tab');
  assert.ok(await next.evaluate(e => document.activeElement === e), 'Tab did not move to the next task');
  await p.keyboard.press('Enter');
  assert.equal(await next.getAttribute('aria-pressed'), 'true');
  assert.ok(await next.evaluate(e => e === document.activeElement));
  // Tap is still a normal task action: it does not move focus to a different control.
  await task.scrollIntoViewIfNeeded(); const touchY = await p.evaluate(() => scrollY);
  await task.tap();
  assert.equal(await p.evaluate(() => scrollY), touchY);
  assert.equal(await task.getAttribute('aria-pressed'), 'true');
  assert.ok(await p.evaluate(() => !document.activeElement.matches('input,textarea')));
  // The visible checklist is stale when another tab changes order. The existing
  // title-match resolution must restore focus on the actual updated item, not old index.
  await p.evaluate(async () => {
    const { todayTodos, setTodayTodos } = await import('/js/domain/model.js');
    const [a, b, c] = todayTodos();
    setTodayTodos([{ t: '추가한 할 일', done: false }, c, b, a]);
  });
  await task.focus(); await p.keyboard.press('Space');
  const moved = p.locator('#todo .ck').nth(2);
  assert.match(await moved.getAttribute('aria-label'), /영어 듣기 15분/);
  assert.equal(await moved.getAttribute('aria-pressed'), 'false');
  assert.ok(await moved.evaluate(e => e === document.activeElement));
  assert.equal(await p.locator('#todo .ck').nth(1).getAttribute('aria-pressed'), 'true');
  await p.reload(); await p.waitForSelector('#todo li');
  assert.equal(await moved.getAttribute('aria-pressed'), 'false');
  assert.equal(await p.locator('#todo .ck').nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.deepEqual(errors, []);
  console.log('STUDY TODO FOCUS OK · 320px home/study keyboard, same task and scroll, next Tab, touch and reload');
} finally { await browser.close(); }
