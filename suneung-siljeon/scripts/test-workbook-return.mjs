// 합성 기록에서 다른 날의 첫 답, 정답 수정과 계정 전환, 화면 너비를 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { correctAnswer, newQuestion, recordTry, validBook } from '../public/js/lib/workbook.js';
import { recentReturns } from '../public/js/lib/workbook-return.js';

const now = '2028-03-02';
const a = '2028-02-24', b = '2028-02-25', c = '2028-02-29';
function example(id, answers, subject = '수학', concept = '일차방정식') {
  const q = newQuestion({ prompt: '2x = 4일 때 x의 값은?', choices: [], answer: '2', concept },
    { id, subject, day: a });
  return answers.reduce((x, [day, ok]) => recordTry(x, ok ? '2' : '1', day), q);
}
const missed = example('a', [[a,false],[a,true],[c,false],[now,false]]);
const fixed = example('b', [[a,false],[b,false],[b,true]], '수학', '인수분해');
const passed = example('c', [[a,false],[b,false],[c,true],[c,true]], '영어','문장 삽입');
const same = example('d', [[now,false],[now,true]]);
const old = example('e', [[a,false],[b,true]]);
const clean = example('f', [[a,true],[b,true]]);
const edited = correctAnswer(missed, '1', now);
const long = example('g', [[a,false],...Array(12).fill([b,true])]);
const variant = { ...example('h', [[a,false],[c,true]], '영어', '<긴 개념> '.repeat(20)), parentId: 'c' };
const items = [missed,fixed,passed,same,clean,variant];
assert.ok(validBook(items));
const before = JSON.stringify(items);
const stats = recentReturns(items, now);
assert.equal(JSON.stringify(items), before);
assert.deepEqual(stats.checks.map(x => x.item.id), ['a','b','c','h']);
assert.deepEqual(stats.retry, ['a']);
assert.equal(stats.firstRight, 2);
assert.equal(stats.checks[0].missedOn, c);
assert.equal(stats.checks[1].wrong, false);
assert.equal(stats.checks[1].firstRight, false);
assert.equal(recentReturns([old], '2028-03-03').checks.length, 0);
assert.equal(recentReturns([old], now).checks.length, 1);
assert.equal(recentReturns([old], '2028-02-30').checks.length, 0);
assert.equal(recentReturns([long, edited], now).checks.length, 0);
const reread = recordTry(recordTry(edited, '2', now), '1', '2028-03-03');
assert.equal(recentReturns([reread], '2028-03-03').firstRight, 1);
const changedOrder = example('j', [[b,false],[a,true],[now,true]]);
const future = example('k', [[a,false],['2028-03-03',true]]);
assert.equal(recentReturns([changedOrder, future], now).checks.length, 0);
const lateMiss = example('l', [[a,false],[b,true],[b,false]]);
assert.deepEqual(recentReturns([lateMiss], now).retry, ['l']);
assert.equal(recentReturns([lateMiss], now).firstRight, 1);

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args:['--mute-audio'] });
try {
  for (const [width, colorScheme] of [[320,'dark'],[360,'light'],[768,'dark'],[1280,'light']]) {
    const ctx = await browser.newContext({ viewport:{ width, height:850 }, colorScheme, serviceWorkers:'block', reducedMotion:'reduce' });
    const p = await ctx.newPage(), errors = [], calls = [];
    p.setDefaultTimeout(12000);
    p.on('pageerror', e => errors.push(e.message));
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.origin !== base) return r.abort();
      if (u.pathname.startsWith('/api/')) { if (r.request().method() !== 'HEAD') calls.push(u.pathname); return r.abort(); }
      if (u.pathname === '/js/config.js') return r.fulfill({ contentType:'text/javascript', body:'export const CONFIG = {}' });
      const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
      return file.startsWith(root) ? r.fulfill({ path:file }).catch(() => r.abort()) : r.abort();
    });
    await p.clock.setFixedTime(new Date(now + 'T06:00:00Z'));
    await p.addInitScript(data => {
      localStorage.setItem('md.seenWelcome','true');
      localStorage.setItem('md.workbook',data);
      localStorage.setItem('md.mig','1');
    }, before);
    await p.goto(base + '/#home');
    const entry = p.locator('.wb-entry');
    assert.match(await entry.innerText(), /다른 날에도 틀린 1문제/);
    await entry.click();
    const details = p.locator('.wb-return'), summary = details.locator('summary');
    await summary.waitFor();
    assert.ok((await summary.innerText()).includes('한 번에 맞힌 문제 2/4'));
    await summary.press('Enter');
    assert.equal(await details.locator('li').count(), 4);
    assert.match(await details.innerText(), /다시 풀어 정답/);
    assert.equal(await details.locator('li span *').count(), 0);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (process.env.SUNEUNG_SHOTS) await p.screenshot({ path:path.join(process.env.SUNEUNG_SHOTS,'return-'+width+'.png') });
    const select = p.locator('.wb-views select[aria-label="과목"]');
    await select.selectOption({ label:'영어' });
    assert.ok((await summary.innerText()).includes('한 번에 맞힌 문제 2/2'));
    assert.equal(await details.locator('[data-return-retry]').count(), 0);
    await select.selectOption({ label:'수학' });
    assert.ok((await summary.innerText()).includes('한 번에 맞힌 문제 0/2'));
    await summary.click();
    await p.locator('[data-return-retry]').click();
    await p.locator('.wb-problem').waitFor();
    assert.match(await p.locator('.wb-section-title').innerText(), /남은 문제 1개/);
    await p.locator('.wb-section-title [data-list]').click();
    await summary.click();
    assert.equal(await p.evaluate(() => localStorage.getItem('md.workbook')), before);
    const previous = details.locator('[data-return-item="a"]');
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('md.workbook'));
      data[0].version++;
      localStorage.setItem('md.workbook',JSON.stringify(data));
    });
    await previous.click();
    assert.match(await details.locator('[role=status]').innerText(), /기록이 달라/);
    await p.evaluate(() => localStorage.setItem('md.owner','different-account'));
    await details.locator('[data-return-item="b"]').click();
    assert.equal(await p.locator('.wb-problem').count(),0);
    assert.deepEqual(calls,[]);
    assert.deepEqual(errors,[]);
    await ctx.close();
  }
  console.log('OK 다른 날 복습 · 첫 답, 윤일, 최근 7일, 정답 수정, 기록 누락, 문항·계정 변경, 과목 필터 및 4개 화면');
} finally { await browser.close(); }
