// 명단이나 계정 없이 배부표를 만들고 두 종류의 인쇄물에 각자 필요한 번호만 들어가는지 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url));
const sample = await readFile(path.join(pub, 'handouts/math-practice.pdf'));
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const base = 'http://localhost';
async function exercise(width, colorScheme) {
  const context = await browser.newContext({ locale:'ko-KR', serviceWorkers:'block', colorScheme,
    viewport:{ width, height:844 }, hasTouch:width < 500, acceptDownloads:false });
  const page = await context.newPage(), errors = [], blocks = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', err => errors.push(err.message));
  let allowedEnglish = false;
  await context.route('**/*', route => {
    const r = route.request(), u = new URL(r.url());
    if (u.protocol === 'blob:' && u.origin === base && r.resourceType() === 'image' && r.method() === 'GET') return route.continue();
    const allowed = /^\/(?:packets\.html|icons\/logo\.svg|intro\/(?:page|public-page|print-help|packet-print|packets|packet-input|packet-list)\.(?:js|css)|css\/(?:clip-[a-z]+|packet-slip)\.css|js\/lib\/(?:clip-[a-z-]+|packet-slip)\.js|vendor\/pdfjs\/[\w./-]+)$/;
    const target = path.resolve(pub, '.' + u.pathname);
    if (u.origin === base && !u.search && target.startsWith(pub) && r.method() === 'GET' && !r.postData() &&
        (allowed.test(u.pathname) || (allowedEnglish && u.pathname === '/handouts/english-review.pdf'))) {
      return route.fulfill({path:target, ...(target.endsWith('.mjs') ? {contentType:'text/javascript'} : {})});
    }
    blocks.push(r.resourceType());
    return route.abort();
  });
  await page.addInitScript(() => {
    window.print = () => {
      dispatchEvent(new Event('beforeprint'));
      const root = document.querySelector('#packet-slips') || document.querySelector('#clip-print-root') || document.getElementById('pk-paper');
      window.job = { id:root.id, text:root.innerText, pages:[], table:[] };
      window.job.slips = [...root.querySelectorAll('.packet-slip')].map(card => [
        card.querySelector('.packet-slip-seat').textContent.match(/\d+/)?.[0],
        [...card.querySelectorAll('.packet-slip-items > li')].map(item => item.textContent.match(/\d+/)?.[0])
      ]);
      for (const row of root.querySelectorAll('tbody tr')) window.job.table.push([...row.cells].map(c => c.textContent));
      for (const p of root.querySelectorAll('.clip-print-page')) window.job.pages.push([
        p.querySelector('.clip-print-seat')?.firstChild.textContent,
        [...p.querySelectorAll('img')].map(i => i.alt)
      ]);
      dispatchEvent(new Event('afterprint'));
    };
  });
  const at = id => page.locator('#pk-' + id), clip = id => page.locator('#clip-' + id);
  const numbers = () => page.locator('#pk-list input[type=checkbox]');
  const apply = () => at('apply').click();
  const printed = () => page.evaluate(() => window.job);
  const fit = async widths => {
    for (const w of widths) {
      await page.setViewportSize({ width:w, height:844 });
      const bad = await page.evaluate(() => [...document.querySelectorAll('html,#main,.pk-desk,.pk-actions,button:not([hidden])')]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 2).map(x => x.id || x.className));
      assert.deepEqual(bad, [], w + 'px ' + bad.join(','));
    }
    await page.setViewportSize({ width, height:844 });
  };
  const dismiss = async () => {
    await clip('close').click(); await clip('end').click();
    await clip('sheet').waitFor({ state:'detached' });
  };
  const form = () => page.waitForFunction(() => {
    const e = document.getElementById('clip-edit');
    return e && !e.hidden && !e.inert;
  });
  try {
    await page.goto(base + '/packets.html');
    await at('example:enabled').waitFor();
    await fit([180, 280, 320, 768, 1280]);
    allowedEnglish = true;
    await at('example').click(); await at('sample:enabled').waitFor();
    assert.equal(await at('open').isVisible(), false);
    await at('keep').locator('summary').click();
    assert.equal(await at('save').isEnabled(), true);
    assert.equal(await at('keep').locator('a').getAttribute('href'), 'return.html');
    await at('slips:enabled').click();
    const slip = await page.evaluate(() => window.job);
    assert.equal(slip.id, 'packet-slips');
    assert.deepEqual(slip.slips, [['1',['8','18']],['2',['8','13']],['3',['18']]]);
    assert.equal(await page.locator('#packet-slips,body.packet-slip-print').count(), 0);
    assert.match(slip.text, /13/);
    assert.match(slip.text, /18/);
    await at('sample').click(); await clip('print:enabled').waitFor();
    assert.equal(await clip('kind').inputValue(), 'personal');
    await clip('print').click();
    await page.waitForFunction(() => window.job?.id === 'clip-print-root');
    assert.deepEqual((await printed()).pages, [
      ['배부 번호 1', ['원문 8번','원문 18번']], ['배부 번호 2', ['원문 8번','원문 13번']], ['배부 번호 3', ['원문 18번']]
    ]);
    await dismiss();
    await at('reset').click();
    allowedEnglish = false;
    await at('wrong').fill('가상학생\t2 5'); await apply();
    assert.ok(await at('error').innerText()); assert.doesNotMatch(await at('error').textContent(), /가상학생/);
    assert.equal(await at('output').isVisible(), false);
    await at('wrong').fill('8\t2 5\n6\t5\n1\t-'); await apply();
    assert.equal(await at('sample').isVisible(), false);
    await at('print').click();
    assert.deepEqual((await printed()).table, [['6','5',''],['8','2, 5','']]);
    await fit([180, 280, 315, 360, 810, 1280]);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('main').isVisible(), false);
    assert.equal(await at('paper').isVisible(), true);
    if (engine === 'chromium') {
      const pdf = await page.pdf({preferCSSPageSize:true});
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length, 1);
    }
    await page.emulateMedia({media:'screen'});
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), at('open').click()]);
    await chooser.setFiles({name:'가상시험지.pdf', mimeType:'application/pdf', buffer:sample});
    await form(); await clip('many').click();
    for (const n of [5,2]) await page.locator('#clip-proof input[type=checkbox][value="' + n + '"]').check();
    await clip('proof-add').click(); await clip('review:enabled').click();
    await clip('print:enabled').click();
    await page.waitForFunction(() => window.job?.id === 'clip-print-root');
    assert.deepEqual((await printed()).pages, [
      ['배부 번호 6',['원문 5번']],['배부 번호 8',['원문 2번','원문 5번']]
    ]);
    await dismiss();
    const [old] = await Promise.all([page.waitForEvent('filechooser'), at('open').click()]);
    await at('wrong').fill('8 2\n6 5'); await apply();
    await old.setFiles({name:'가상시험지.pdf', mimeType:'application/pdf', buffer:sample});
    assert.equal(await clip('sheet').count(), 0);
    await at('wrong').fill('9 1 2 3 5-11 13 19-21'); await apply(); await at('print').click();
    assert.deepEqual((await printed()).table, [['9','1, 2, 3, 5~11, 13, 19, 20, 21','']]);
    assert.equal(await at('paper').locator('td span').count(), 1);
    await at('mode').locator('label').last().click();
    assert.equal(await at('output').isVisible(), false);
    await at('key').fill('31425'); await at('answers').fill('2 31421\n5 41405\n9 3 1 4 2 5');
    await apply(); await at('print').click();
    assert.deepEqual((await printed()).table, [['2','5',''],['5','1, 4','']]);
    assert.doesNotMatch((await printed()).text, /31425|31421|41405|학생|정답|점수/);
    await at('key').fill('41425');
    assert.equal(await at('output').isVisible(), false);
    assert.equal(await at('paper').innerHTML(), '');
    await apply(); await at('print').click();
    assert.deepEqual((await printed()).table, [['2','1, 5',''],['5','4',''],['9','1','']]);
    await at('answers').fill('1 41425'); await apply();
    assert.equal(await at('open').isDisabled(), true);
    await at('key').fill('1'.repeat(26)); await at('answers').fill('2 ' + '2'.repeat(26));
    await apply();
    assert.equal(await at('open').isDisabled(), true);
    await page.locator('#pk-list input[type=checkbox][value="26"]').check();
    await at('print').click();
    assert.deepEqual((await printed()).table, [['2','26','']]);
    assert.ok(await numbers().count() >= 26);
    page.once('dialog', d => d.dismiss());
    await at('reset').click();
    assert.equal((await at('key').inputValue()).length, 26);
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    for (const id of ['key','wrong','answers','file']) assert.equal(await at(id).inputValue(), '');
    assert.equal(await at('list').innerHTML(), '');
    assert.equal(await at('paper').innerHTML(), '');
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
    assert.deepEqual(blocks, []); assert.deepEqual(errors, []);
    console.log(engine, width, '예시 3명·내 PDF·수정·인쇄·누락·초기화 검사 통과');
  } finally { await context.close(); }
}
try {
  for (const [width, scheme] of [[360,'light'], [1280,'dark']]) await exercise(width, scheme);
} finally { await browser.close(); }
