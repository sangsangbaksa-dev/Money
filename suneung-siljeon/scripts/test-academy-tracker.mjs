// 학원 이름·연락처 없이 첫 시범, 재사용, 승인, 입금·환불을 따로 세는 내부용 기록지.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/academy-tracker.html', import.meta.url);
const shots = process.env.SS_TRACKER_SHOTS;
if (shots) await mkdir(shots, { recursive:true });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ offline:true, locale:'ko-KR', serviceWorkers:'block' });
  const errors = [];
  const files = new Set(['html','css','js'].map(ext => new URL('academy-tracker.' + ext, url).href));
  await context.route('**/*', r => {
    if (r.request().method() === 'GET' && files.has(r.request().url())) return r.continue();
    errors.push('허용하지 않은 요청');
    return r.abort();
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await p.addInitScript(() => {
    window.printCount = 0;
    window.print = () => { window.printCount++; };
    window.access = [];
    for (const key of ['localStorage','sessionStorage','indexedDB','caches']) {
      Object.defineProperty(window, key, { get() { window.access.push(key); throw new Error(key); } });
    }
  });
  const text = id => p.innerText('#' + id);
  const expect = async (id, value) => assert.equal(await text(id), value, id);
  const click = id => p.click('#' + id);
  const select = (key, value, id = 'A01') => p.selectOption('#' + id + '-' + key, value);
  const fill = (key, value, id = 'A01') => p.fill('#' + id + '-' + key, value);
  const pdf = async name => {
    const data = await p.pdf({ preferCSSPageSize:true, path:shots ? join(shots, name + '.pdf') : undefined });
    return data.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
  };
  const layout = async width => {
    await p.setViewportSize({ width, height:840 });
    assert.deepEqual(await p.evaluate(() => {
      const bad = [...document.querySelectorAll('input,select,button,th,dd,summary')].filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.width && (rect.left < -1 || rect.right > innerWidth + 1);
      });
      return [document.documentElement.scrollWidth > innerWidth + 1, bad.length];
    }), [false,0], String(width));
    if (shots && [360,1280].includes(width)) await p.screenshot({ path:join(shots, width + '.png'), fullPage:true });
  };
  await p.goto(url.href);
  assert.ok(await p.isHidden('#unavailable'));
  assert.ok(await p.isHidden('#register'));
  assert.ok(await p.isDisabled('#print'));
  await click('add');
  await expect('count', '1곳');
  await expect('balance', '—');
  assert.match(await text('cash-note'), /미확인 1곳/);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'A01-reuse');
  assert.ok(await p.isDisabled('#A01-gross'));
  await select('reuse', 'help');
  await select('review', 'clear');
  await select('budget', 'none');
  await select('decision', 'interest');
  await select('payment', 'free');
  await expect('reuse', '1 / 1곳');
  await expect('known', '1 / 1곳');
  await expect('approved', '0 / 1곳');
  await expect('received', '0원');
  await expect('retained', '0 / 1곳');
  assert.ok(await p.isDisabled('#A01-renewal'));
  await expect('renewed', '미측정');
  assert.match(await text('measures'), /혼자 0곳 · 도움 1곳/);
  assert.match(await text('measures'), /0원 1곳 포함/);
  assert.doesNotMatch(await text('measures'), /%|Infinity|NaN/);
  await select('decision', 'yes');
  await select('payment', 'wait');
  await expect('approved', '1 / 1곳');
  await expect('balance', '0원');
  await select('payment', 'paid');
  await expect('received', '합계 보류');
  await expect('retained', '확인 중');
  await click('locate');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'A01-gross');
  for (const invalid of ['-9','1.1','1e4','9,00','0','1000000000','검사용 문자열']) {
    await fill('gross', invalid);
    assert.equal(await p.getAttribute('#A01-gross','aria-invalid'), 'true');
    await expect('balance', '합계 보류');
  }
  await p.emulateMedia({ media:'print' });
  assert.doesNotMatch(await p.innerText('body'), /검사용 문자열/);
  assert.match(await text('rows'), /재확인/);
  await p.emulateMedia({ media:null });
  await fill('gross', '12,500');
  await expect('balance', '합계 보류');
  await fill('refund', '12501');
  assert.equal(await p.getAttribute('#A01-refund','aria-invalid'), 'true');
  await expect('balance', '합계 보류');
  await fill('refund', '12500');
  await expect('retained', '0 / 1곳');
  await expect('balance', '0원');
  assert.ok(await p.isDisabled('#A01-renewal'));
  await fill('refund', '500');
  await expect('retained', '1 / 1곳');
  await expect('balance', '12,000원');
  assert.match(await text('eligible'), /기한 미확인 1곳/);
  await expect('renewed', '미측정');
  await select('renewal', 'early');
  await expect('renewed', '미측정');
  assert.match(await text('eligible'), /기한 전 1곳/);
  await select('renewal', 'paid');
  await expect('renewed', '1 / 1곳');
  await fill('gross', '');
  await expect('renewed', '확인 중');
  await fill('gross', '12,500');
  await expect('renewed', '1 / 1곳');
  await select('payment', 'free');
  await expect('received', '0원');
  await expect('returned', '0원');
  await expect('renewed', '미측정');
  assert.ok(await p.isDisabled('#A01-refund'));
  await select('payment', 'paid');
  await expect('balance', '12,000원');
  assert.equal(await p.inputValue('#A01-renewal'), '');
  await select('renewal', 'unknown');
  await expect('renewed', '0 / 1곳');

  // 예시와 입력 자료를 서로 섞지 않고, 인쇄물에도 가상 예시를 명시한다.
  await click('demo');
  await expect('count', '6곳');
  await expect('reuse', '4 / 6곳');
  await expect('clear', '4 / 6곳');
  await expect('known', '5 / 6곳');
  await expect('approved', '3 / 6곳');
  await expect('retained', '1 / 6곳');
  await expect('renewed', '1 / 1곳');
  await expect('received', '100,000원');
  await expect('returned', '50,000원');
  await expect('balance', '50,000원');
  await click('locate');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'A03-review');
  for (const width of [320,360,768,1024,1110,1280]) await layout(width);
  await click('print');
  assert.equal(await p.evaluate(() => window.printCount), 1);
  await p.emulateMedia({ media:'print' });
  assert.match(await p.innerText('.sheet-label'), /가상 예시/);
  assert.equal(await p.locator('input:visible,select:visible,button:visible').count(), 0);
  assert.match(await text('rows'), /60,000/);
  assert.match(await text('A01'), /일부 환불/);
  assert.match(await text('A05'), /대상 아님/);
  assert.equal(await pdf('example'), 1);
  await p.emulateMedia({ media:null });
  await fill('gross', '88888');
  await click('demo');
  await expect('count', '1곳');
  await expect('mode', '직접 입력');
  assert.equal(await p.inputValue('#A01-gross'), '12,500');
  await expect('balance', '12,000원');
  await expect('renewed', '0 / 1곳');

  // 두 번째 학원의 입력 오류가 생겼을 때 첫 번째 학원의 금액만 합계로 보이지 않는다.
  await click('add');
  await expect('approved', '1 / 2곳');
  await select('payment', 'paid', 'A02');
  await expect('balance', '합계 보류');
  await fill('gross', '999,999,999', 'A02');
  await fill('refund', '0', 'A02');
  await expect('balance', '1,000,011,999원');
  await expect('retained', '2 / 2곳');
  assert.match(await text('attention'), /A02.*승인/);
  await p.click('#A01 .edit button');
  await p.keyboard.press('Escape');
  await expect('count', '2곳');
  await p.click('#A01 .edit button');
  await p.click('#discard [value=remove]');
  await p.waitForSelector('#A01', { state:'detached' });
  await expect('count', '1곳');
  await expect('balance', '999,999,999원');
  await click('add');
  assert.equal(await p.locator('#A03-reuse').count(), 1);
  assert.equal(await p.inputValue('#A02-gross'), '999,999,999');
  await p.evaluate(() => { for (let i=0; i<22; i++) document.getElementById('add').click(); });
  await expect('count', '24곳');
  await expect('retained', '1 / 24곳');
  // 기한을 모르는 1곳과 기한 전 1곳은 빼고, 입금을 모르는 1곳은 남긴다.
  const states = ['', 'early', 'unknown', 'paid', 'partial', 'full', 'free', 'wait'];
  for (const [i, status] of states.entries()) {
    const id = 'A' + String(i + 2).padStart(2, '0');
    if (i) {
      await select('payment', 'paid', id);
      await fill('gross', '10000', id);
      await fill('refund', '0', id);
    }
    await select('renewal', status, id);
  }
  await expect('retained', '8 / 24곳');
  await expect('renewed', '2 / 6곳');
  await expect('eligible', '첫 달 유료 8곳 · 기한 전 1곳 · 기한 미확인 1곳');
  await expect('follow-up', '환불 없음 1곳 · 일부 환불 1곳 · 전액 환불 1곳 · 무료 연장 1곳 · 미입금 1곳 · 입금 미확인 1곳');
  await expect('balance', '1,000,069,999원');
  await p.setViewportSize({ width:360, height:820 });
  await select('renewal', 'paid', 'A04');
  await expect('renewed', '3 / 6곳');
  await select('renewal', 'unknown', 'A04');
  await expect('renewed', '2 / 6곳');
  await p.emulateMedia({ media:'print' });
  assert.match(await p.innerText('.sheet-label'), /직접 입력/);
  assert.equal(await p.locator('input:visible,select:visible,button:visible').count(), 0);
  assert.match(await text('A02'), /기한 미확인/);
  assert.match(await text('A03'), /기한 전/);
  assert.match(await text('A04'), /입금 미확인/);
  assert.match(await text('A07'), /전액 환불/);
  assert.equal(await pdf('many'), 2);
  await p.emulateMedia({ media:null });
  assert.deepEqual(await p.evaluate(() => window.access), []);
  await p.reload();
  assert.ok(await p.isHidden('#register'));
  assert.equal(await p.locator('#rows tr').count(), 0);
  assert.deepEqual(await p.evaluate(() => window.access), []);
  assert.deepEqual(errors, []);
  console.log('PASS 학원 도입 현황표 · 익명 입력 · 미확인과 승인 · 입금과 환불 · 다음 달 재결제 · 인쇄 · 오프라인');
} finally { await browser.close(); }
