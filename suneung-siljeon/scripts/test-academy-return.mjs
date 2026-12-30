// 인쇄 대상과 실제로 내려받은 배부표를 대조합니다. 외부 연결과 실제 계정은 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';


const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], files = [];
  let requests = 0;
  page.on('download', file => files.push(file));
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (u.origin !== base || route.request().method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/js/lib/packet-return.js') requests++;
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ko"><meta charset="utf-8">' +
      '<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="css/academy.css"><link rel="stylesheet" href="css/academy-original.css"><main id="app"></main></html>' });
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (u.pathname === '/js/lib/clip-sheet.js') return route.fulfill({ contentType: 'text/javascript',
      body: 'export function openClipSheet({current,...fields}){window.valid=current;window.sent=structuredClone(fields);return ()=>{};}' });
    const file = path.resolve(root, '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base + '/');

  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args) => {
      const result = await digest(...args);
      if (window.pause) await new Promise(resolve => { window.resume = resolve; });
      if (window.fail) throw Error('비공개 오류');
      return result;
    };
  });
  const mount = async (prefix, size = 5, n = 4) => {
    await page.evaluate(async ({ prefix, size, n }) => {
      const app = document.querySelector('#app');
      const org = { id:'학원' }, cls = { id:'반', org_id:org.id, name:'비공개반' };
      const first = { id:'원본', org_id:org.id, class_id:cls.id, title:'비공개시험', subject:'국어',
        exam_date:'2026-05-01', n, choices:5, answers:Array(n).fill(3), points:Array(n).fill(2) };
      const next = { ...first, id:'재시', exam_date:'2026-05-08', n:n === 4 ? 2 : n,
        answers:Array(n === 4 ? 2 : n).fill(3), points:Array(n === 4 ? 2 : n).fill(2) };
      const st = Array.from({ length:size }, (_, i) => ({ id:'명단' + i, org_id:org.id, class_id:cls.id,
        name:'비공개학생' + i, parent_contact:'010-0000-1234' }));
      const results = {};
      for (const exam of [first, next]) {
        const rows = results[exam.id] = {};
        st.forEach(({ id }, i) => {
          const answers = Array(exam.n).fill(0);
          rows[id] = { id:exam.id + id, roster_id:id, answers, score:75, wrong:[] };
          if (size !== 5) return;
          if (n > 25) {
            if (i) answers.fill(3);
            if (i === 1) answers[n - 1] = 0;
            return;
          }
          if (i === 2) delete rows[id];
          else rows[id].answers = exam === first
            ? [[3, 0, 3, 3], [3, 3, 3, 3], [], [3, 3, 3, 1], [3, 2, 3, 2]][i]
            : [[3, 2], [3, 3], [], [0, 3], [3, 3]][i];
        });
      }
      window.sample = { st, results, first, next };
      window.sent = null;
      if (prefix === 'acrd') {
        const { mountRetestDraft } = await import('/js/views/academy-retest-draft.js');
        app.innerHTML = '<div id="anchor"></div>';
        mountRetestDraft({ anchor:app.firstChild, org, cls, st, exams:[first], loaded:results, current:() => true },
          { exams:async () => [first], saveExam:async row => ({ ...row, id:'별도' }) });
      } else {
        const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
        app.innerHTML = followupHtml();
        wireFollowup(st, { exams:[first, next], results }, [first, next]);
        document.querySelector('#acfollow').open = true;
      }
    }, { prefix, size, n });
    if (prefix === 'acrd') {
      await page.click('#acrd > summary');
      for (const q of [2, 4]) await page.check('#acrd-list input[value="' + q + '"]');
      await page.click('#acrd-preview');
    } else {
      await page.click('#aco-original');
      if (n === 4) await page.check('#aco-reordered');
      await page.fill('#aco-source', n === 4 ? '4, 2' : Array.from({ length:n }, (_, i) => i + 1).join(', '));
      await page.click('#aco-check');
      await page.check('#aco-confirm');
    }
  };
  const panel = p => page.locator('#' + p + '-return');
  const toggle = p => page.locator('#' + p + '-return-toggle');
  const save = p => page.locator('#' + p + '-return-save');
  const read = async (p, expected) => {
    const [file] = await Promise.all([page.waitForEvent('download'), save(p).click()]);
    assert.equal(file.suggestedFilename(), '수능실전-배부표-' + expected.length + '명.json');
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    assert.doesNotMatch(text, /비공개|학원|원본|명단|010-|score|answers|wrong|name|class_id|exam_id/);
    const rows = await page.evaluate(async text => {
      const { readReturnFile } = await import('/js/lib/packet-return.js');
      return readReturnFile(new File([text], '배부표.json', { type:'application/json' }));
    }, text);
    assert.deepEqual(rows, expected);
  };
  const repeat = [{ seat:1, numbers:[2] }, { seat:4, numbers:[4] }];
  const draft = [...repeat, { seat:5, numbers:[2, 4] }];
  for (const p of ['acrd', 'aco']) {
    const plan = p === 'acrd' ? draft : repeat;
    await mount(p);
    const before = await page.evaluate(() => JSON.stringify(window.sample));
    assert.equal(await save(p).isVisible(), false);
    await page.click('#' + p + '-clip');
    await page.waitForFunction(() => window.sent);
    assert.deepEqual(await page.evaluate(() => window.sent.personal), plan);
    await toggle(p).press('Enter');
    if (p === 'acrd') assert.equal(requests, 0, '저장 버튼을 누르기 전에는 모듈을 요청하지 않음');
    assert.match(await panel(p).innerText(), /배부 번호.*오답 번호.*기기.*선생님만.*점수와 답안/);
    assert.equal(await panel(p).locator('a').getAttribute('href'), '/return.html');
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height:800 });
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        assert.deepEqual(await panel(p).evaluate(el => [el, ...el.querySelectorAll('*')]
          .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.id || x.tagName)), []);
      }
    }
    await page.emulateMedia({ media:'print' });
    assert.equal(await panel(p).isVisible(), false);
    await page.emulateMedia({ media:'screen' });
    await read(p, plan);
    assert.equal(await page.evaluate(() => JSON.stringify(window.sample)), before);
    if (p === 'acrd') {
      await page.check('#acrd-confirm');
      const count = files.length;
      await page.evaluate(() => { window.pause = true; window.resume = null; });
      await save(p).click();
      await page.waitForFunction(() => !!window.resume);
      await page.click('#acrd-save');
      await page.waitForSelector('#acrd-open');
      await page.evaluate(() => { window.pause = false; window.resume(); });
      await toggle(p).click();
      assert.equal(files.length, count, '시험 등록 중이던 배부표 저장은 취소');
      await read(p, plan);
    }
    await mount(p, 101);
    assert.equal(await page.isEnabled('#' + p + '-clip'), true);
    await toggle(p).click();
    assert.equal(await save(p).isDisabled(), true);
    assert.match(await save(p).innerText(), /저장 불가/);
    assert.match(await panel(p).innerText(), /101명.*100명까지만/);
    await mount(p, 100);
    await toggle(p).click();
    await read(p, Array.from({ length:100 }, (_, i) => ({ seat:i + 1, numbers:[2, 4] })));
    for (const change of ['명단', '답안', '문항', '닫기', '다시 열기', '계정', '초기화', '이동', '창 변경', '접기']) {
      await mount(p);
      await toggle(p).click();
      const start = files.length;
      await page.evaluate(() => { window.pause = true; window.resume = null; });
      await save(p).click();
      await page.waitForFunction(() => !!window.resume);
      await page.evaluate(({ change, p }) => {
        const { st, results, first } = window.sample;
        if (change === '명단') st.reverse();
        if (change === '답안') results[first.id][st[0].id].answers[1] = 3;
        if (change === '문항') {
          if (p === 'acrd') document.querySelector('#acrd-list input:checked').checked = false;
          else document.querySelector('#aco-source').value = '2, 4';
        }
        if (change === '닫기' || change === '다시 열기') {
          const panel = document.querySelector(p === 'acrd' ? '#acrd' : '#acfollow');
          panel.open = false;
          if (change === '다시 열기') panel.open = true;
        }
        if (change === '계정') dispatchEvent(new Event('md-user'));
        if (change === '초기화') dispatchEvent(new Event('md-wipe'));
        if (change === '이동') dispatchEvent(new Event('hashchange'));
        if (change === '창 변경') dispatchEvent(new Event('blur'));
        if (change === '접기') document.querySelector('#' + p + '-return-toggle').click();
        window.pause = false;
        window.resume();
      }, { change, p });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(files.length, start, p + ' ' + change);
    }
  }
  await mount('aco', 5, 27);
  assert.equal(await panel('aco').isVisible(), false);
  const choose = n => page.check('.aco-clip-panel input[value="' + n + '"]');
  await choose(3);
  await toggle('aco').click();
  await read('aco', [{ seat:1, numbers:[3] }]);
  await page.evaluate(() => { window.pause = true; window.resume = null; });
  await save('aco').click();
  await page.waitForFunction(() => !!window.resume);
  await choose(27);
  await page.evaluate(() => { window.pause = false; window.resume(); });
  await read('aco', [{ seat:1, numbers:[3, 27] }, { seat:2, numbers:[27] }]);
  await page.click('#aco-clip-clear');
  assert.equal(await panel('aco').isVisible(), false);
  await choose(27);
  await toggle('aco').click();
  await page.evaluate(() => { window.fail = true; });
  await save('aco').click();
  await page.waitForSelector('#aco-return-status:text("저장하지 못했습니다")');
  assert.doesNotMatch(await panel('aco').innerText(), /비공개 오류/);
  await page.evaluate(() => { window.fail = false; });
  await read('aco', [{ seat:1, numbers:[27] }, { seat:2, numbers:[27] }]);
  assert.equal(files.length, 8);
  assert.deepEqual(errors, []);
  console.log('✓ 학원 배부표 · 재시험과 재오답 인쇄 대상 일치, 저장·재열기, 변경 취소, 인원 제한, 화면·인쇄');
} finally { await browser.close(); }
