// 종이 시험 시계부터 한 교시 채점까지. 실계정 대신 별도 브라우저와 가상 시각을 쓴다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUBJECTS28 } from '../public/js/domain/data.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args:['--mute-audio', '--disable-background-networking'] });
const errors = [], slot = 'md.paperClockGrade';
const link = key => base + '/?practice=' + key + '&omr=paper28&grade=clock#setup';
const start = Date.parse('2026-12-30T23:59:40+09:00');
async function page(width) {
  const ctx = await browser.newContext({ locale:'ko-KR', timezoneId:'Asia/Seoul', serviceWorkers:'block',
    colorScheme:width === 768 ? 'dark' : 'light', viewport:{width,height:780}, reducedMotion:'reduce' });
  await ctx.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (req.method() !== 'GET' || url.pathname.startsWith('/api/')) errors.push('외부 저장 요청');
    if (url.origin !== base || req.method() !== 'GET' || !file.startsWith(root) || url.pathname.startsWith('/api/')) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType:'application/javascript', body:'export const CONFIG={};' });
    return route.fulfill({ path:file });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', e => errors.push(e.message));
  await p.clock.install({ time:new Date(start - 15000) });
  await p.clock.pauseAt(new Date(start));
  return p;
}
const state = p => p.evaluate(slot => [sessionStorage.getItem(slot), localStorage.getItem('md.examRun'),
  localStorage.getItem('md.records')], slot);
const fits = async p => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);

async function end(p, key, used, early) {
  await p.goto(base + '/timer.html?subject=' + key);
  await p.uncheck('#sound');
  await p.click('#start');
  await p.clock.fastForward(used * 1000);
  if (early) {
    await p.click('#stop');
    await p.click('#finish [value=stop]');
  }
  await p.waitForSelector('#done:visible');
  await fits(p);
  assert.deepEqual(await state(p), [null, null, null], '종료만으로 계정이나 채점에 보관하지 않음');
}
try {
  let i = 0;
  for (const [key, spec] of Object.entries(SUBJECTS28)) {
    const p = await page([320, 360, 768, 1280][i++ % 4]);
    const early = i % 2 === 0, used = early ? 94 : spec.min * 60;
    await end(p, key, used, early);
    await p.click('#grade-clock');
    await p.waitForSelector('#clock-confirm');
    assert.equal(p.url(), link(key), '시각과 걸린 시간을 주소에 넣지 않음');
    await fits(p);
    const [hold, stored, rec] = await state(p);
    assert.deepEqual(JSON.parse(hold), { key, start, used, sent:start + used * 1000 });
    assert.deepEqual([stored, rec], [null, null]);
    assert.match(await p.locator('#clock-grade').innerText(), /2026-12-30 23:59/);
    assert.ok((await p.locator('#clock-grade').innerText()).includes(spec.name));
    if (key === 'kor') {
      await p.reload();
      await p.waitForSelector('#clock-confirm');
      assert.equal((await state(p))[0], hold);
    }
    if (key === 'lang2') {
      await p.click('#clock-confirm');
      assert.equal((await state(p))[1], null);
      await p.selectOption('#clock-grade select[name=lang2Choice]', '한문');
    }
    if (key === 'math') assert.equal(await p.inputValue('#clock-grade select[name=mathLayout]'), 'sample28');
    await p.click('#clock-confirm');
    await p.waitForSelector('#grade-btn');
    const [empty, json, result] = await state(p);
    assert.equal(empty, null);
    assert.equal(result, null, '답을 확인하기 전에 성적을 만들지 않음');
    const {run} = JSON.parse(json), sess = run.queue[0];
    assert.deepEqual(run.queue, run.done);
    assert.deepEqual([run.mode, run.cfg.scope, run.cfg.sys, run.cfg.omr, run.i], ['suneung', 'one', 'y28', 'paper', 1]);
    assert.deepEqual([sess.key, sess.t0, sess.used, sess.endedAt, sess.examDay], [key, start, used, start + used*1000, '2026-12-30']);
    if (key === 'lang2') assert.equal(sess.choice, '한문');
    if (key === 'math') assert.deepEqual(sess.spec.short, [22,23,24,25,26,27,28,29,30]);
    assert.equal(new URL(p.url()).search, '');
    await p.context().close();
  }
  for (const kind of ['expired','different','changed','blocked','cancel','elapsed']) {
    const p = await page(360);
    await end(p, 'kor', 94, true);
    if (kind === 'blocked') {
      await p.evaluate(() => { Storage.prototype.setItem = () => { throw Error('저장 차단'); }; });
      await p.click('#grade-clock');
      assert.match(await p.locator('#status').innerText(), /저장/);
    } else {
      await p.click('#grade-clock');
      await p.waitForSelector('#clock-confirm');
      if (kind === 'cancel') {
        await p.click('#clock-cancel');
        await p.waitForSelector('#f');
      } else if (kind === 'different') {
        await p.goto(link('eng'));
        await p.waitForSelector('#clock-grade');
        assert.equal(await p.locator('#clock-confirm').count(), 0);
      } else {
        if (kind === 'expired') await p.clock.fastForward(30 * 60000);
        else await p.evaluate(([slot, kind]) => {
          const data = JSON.parse(sessionStorage.getItem(slot));
          data.used = kind === 'changed' ? 1 : 99999;
          sessionStorage.setItem(slot, JSON.stringify(data));
        }, [slot, kind]);
        await p.click('#clock-confirm');
        await p.waitForSelector('#clock-issue:visible');
      }
    }
    const [hold, run, rec] = await state(p);
    assert.deepEqual([run, rec], [null, null]);
    if (kind === 'different' || kind === 'changed') assert.ok(hold);
    else assert.equal(hold, null);
    await p.context().close();
  }
  assert.deepEqual(errors, []);
  console.log('OK 비회원 시계 7과목, 자정·조기 종료, 채점 확인, 저장 차단·취소·만료·변경 보호');
} finally { await browser.close(); }
