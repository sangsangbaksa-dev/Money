// 첫 수업에 만든 개인 배부표를 다음 수업에 직접 열어 재오답을 배부한다.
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
    viewport:{ width, height:844 }, hasTouch:width < 500, acceptDownloads:true });
  const page = await context.newPage(), errors = [], blocks = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', err => errors.push(err.message));
  let allowedEnglish = false;
  await context.route('**/*', route => {
    const r = route.request(), u = new URL(r.url());
    if (u.protocol === 'blob:' && u.origin === base && r.resourceType() === 'image' && r.method() === 'GET') return route.continue();
    const allowed = /^\/(?:(?:packets|return)\.html|icons\/logo\.svg|intro\/(?:page|public-page|print-help|packet-print|packets|packet-input|packet-list|return|return-report|return-grade|return-grade-view)\.(?:js|css)|css\/(?:clip-[a-z]+|packet-slip|clinic-panel|clinic-sheet)\.css|js\/lib\/(?:clip-[a-z-]+|packet-return|packet-slip|clinic-plan|clinic-panel|clinic-sheet)\.js|vendor\/pdfjs\/[\w./-]+)$/;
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
      const root = document.querySelector('#packet-slips') || document.querySelector('#clip-print-root') || document.getElementById('rf-report');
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
  const at = id => page.locator('#rf-' + id), clip = id => page.locator('#clip-' + id);
  const fit = async widths => {
    for (const w of widths) {
      await page.setViewportSize({ width:w, height:844 });
      const bad = await page.evaluate(() => [...document.querySelectorAll('html,#main,.pk-desk,.pk-actions,button:not([hidden])')]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 2).map(x => x.id || x.className));
      assert.deepEqual(bad, [], w + 'px ' + bad.join(','));
    }
    await page.setViewportSize({width, height:844});
  };
  const send = async (locator, buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), locator.click()]);
    await chooser.setFiles({name:'배부표.json',mimeType:'application/json',buffer});
  };
  const save = async button => {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    const bytes = await readFile(await file.path());
    return bytes;
  };
  const dismiss = async () => {
    await clip('close').click(); await clip('end').click();
    await clip('sheet').waitFor({ state:'detached' });
  };
  try {
    await page.goto(base + '/packets.html');
    await page.fill('#pk-wrong','1 1 2 4\n4 4\n6 2 5\n7 -');
    await page.click('#pk-apply:enabled'); await page.click('#pk-keep summary');
    const packet = await save(page.locator('#pk-save'));
    await page.goto(base + '/return.html'); await at('example:enabled').waitFor();
    await fit([180, 280, 360, 768, 1280]);
    allowedEnglish = true;
    await at('example').click();
    const example = await at('report').innerText();
    const gradeMode = at('mode').locator('label').last();
    await at('edit').click(); await gradeMode.click();
    await at('grade').waitFor();
    assert.equal(await at('wrong').isVisible(),false);
    await fit([180, 280, 360, 768, 1280]);
    await at('check').click();
    assert.equal(await at('report').innerText(), example);
    await at('slips:enabled').click();
    const slip = await page.evaluate(() => window.job);
    assert.equal(slip.id, 'packet-slips');
    assert.deepEqual(slip.slips, [['1',['18']]]);
    assert.equal(await page.locator('#packet-slips,body.packet-slip-print').count(), 0);
    assert.match(slip.text, /18/);
    await at('paper').click(); await clip('print:enabled').click();
    await page.waitForFunction(() => window.job?.id === 'clip-print-root');
    assert.deepEqual((await page.evaluate(() => window.job)).pages, [['배부 번호 1', ['원문 18번']]]);
    await dismiss();
    allowedEnglish = false;
    await at('edit').click(); await at('reset').click();
    const [old] = await Promise.all([page.waitForEvent('filechooser'), at('open').click()]);
    await page.evaluate(() => dispatchEvent(new Event('md-wipe')));
    await old.setFiles({name:'직전반.json',mimeType:'application/json',buffer:packet});
    assert.equal(await at('open').isDisabled(),false);
    assert.equal(await at('form').isVisible(),false);
    await send(at('open'), Buffer.from('{"name":"가상반"}'));
    await page.waitForFunction(() => document.querySelector('#rf-error')?.textContent);
    assert.doesNotMatch(await at('error').textContent(), /가상반/);
    await send(at('open'), packet);
    await at('input').waitFor();
    assert.equal(await at('grade').innerHTML(), '');
    assert.equal(await at('seats').locator('tr').count(),3);
    await at('input').fill('1 2\n6 1'); await at('check').click();
    assert.equal(await at('results').isVisible(),false);
    await at('match').check(); await at('check').click();
    assert.equal(await at('results').isVisible(),false);
    assert.ok(await at('error').textContent());
    await at('input').fill('1 2\n6 5'); await at('check').click();
    await at('results').waitFor(); await fit([180, 280, 360, 768, 1280]);

    const manual = await at('report').innerText();
    assert.match(manual, /미확인/);
    await at('edit').click(); await gradeMode.click();
    const answer = n => at('grade').locator('input[data-seat="' + n + '"]');
    const key = page.locator('#rg-key');
    assert.equal(await key.inputValue(), '');
    await key.fill('1245');
    await answer(1).fill('13');
    await answer(6).fill('20');
    await at('check').click();
    assert.equal(await at('results').isVisible(), false);
    assert.ok(await at('error').textContent());
    await answer(1).fill('134');
    await at('check').click();
    assert.equal(await at('report').innerText(), manual);
    await at('slips').click();
    assert.deepEqual(await page.evaluate(() => window.job.slips), [['1',['2']],['6',['5']]]);
    await at('edit').click();
    await key.fill('1345'); await at('check').click();
    assert.notEqual(await at('report').innerText(), manual);
    await at('slips').click();
    assert.deepEqual(await page.evaluate(() => window.job.slips), [['6',['2','5']]]);
    await at('edit').click();
    await at('mode').locator('label').first().click();
    assert.equal(await at('input').inputValue(),'1 2\n6 5');
    await at('check').click();
    assert.equal(await at('report').innerText(), manual);
    await at('print').click();
    await page.waitForFunction(() => window.job?.id === 'rf-report');
    assert.match(await page.evaluate(() => window.job.text), /미확인/);
    await page.emulateMedia({media:'print'});
    assert.equal(await at('report').isVisible(),true);
    for (const id of ['edit','work','again','print']) assert.equal(await at(id).isVisible(),false);
    if (engine === 'chromium') {
      const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true});
      assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
    }
    await page.emulateMedia({media:'screen'});
    const retry = await save(at('save'));
    const newRows = await page.evaluate(async bytes => {
      const { readReturnFile } = await import('/js/lib/packet-return.js');
      return readReturnFile(new File([Uint8Array.from(bytes)], '배부표.json', {type:'application/json'}));
    }, [...retry]);
    assert.deepEqual(newRows,[{seat:1,numbers:[2]},{seat:6,numbers:[5]}]);
    await at('paper').click();
    const [chosen] = await Promise.all([page.waitForEvent('filechooser'), clip('open').click()]);
    await chosen.setFiles({name:'가상시험지.pdf', mimeType:'application/pdf', buffer:sample});
    await clip('many').click();
    for (const n of [5,2]) await page.locator('#clip-proof input[type=checkbox][value="' + n + '"]').check();
    await clip('proof-add:enabled').click(); await clip('review:enabled').click();
    await clip('print:enabled').waitFor();
    assert.equal(await clip('kind').inputValue(), 'personal');
    await clip('print').click();
    await page.waitForFunction(() => window.job?.id === 'clip-print-root');
    assert.deepEqual((await page.evaluate(() => window.job)).pages, [
      ['배부 번호 1',['원문 2번']],['배부 번호 6',['원문 5번']]
    ]);
    await dismiss();
    await at('edit').click();
    assert.equal(await at('report').innerHTML(),'');
    await at('input').fill('1 -\n4 -\n6 -');
    await at('check').click();
    assert.equal(await at('results').isVisible(),true);
    assert.equal(await at('again').isVisible(),false);
    assert.equal(await at('slips').isVisible(),false);
    await at('edit').click(); page.once('dialog', d => d.dismiss());
    await at('reset').click(); assert.ok(await at('input').inputValue());
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    assert.equal(await at('input').inputValue(),'');
    assert.equal(await at('seats').innerHTML(),'');
    assert.equal(await at('match').isChecked(),false);
    assert.equal(await at('grade').innerHTML(),'');
    await send(at('open'), retry); await at('input').waitFor();
    assert.equal(await at('seats').locator('tr').count(),2);
    await page.evaluate(() => dispatchEvent(new Event('md-user')));
    assert.equal(await at('seats').innerHTML(),'');
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
    assert.deepEqual(blocks, []); assert.deepEqual(errors, []);
    console.log(engine, width, '배부표 불러오기·고친 문제·미확인·다시 틀린 문제만 인쇄·재사용 통과');
  } finally { await context.close(); }
}
try {
  for (const [width, scheme] of [[360,'light'], [1280,'dark']]) await exercise(width, scheme);
} finally { await browser.close(); }
