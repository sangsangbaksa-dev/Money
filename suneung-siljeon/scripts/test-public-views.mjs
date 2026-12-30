// 공개 페이지 여섯 장을 실제 브라우저에서 봅니다: 좁은 화면에서 옆으로 밀리지 않는지, 휴대폰 순서, 답안지 인쇄, 밝은 종이.
// 화면 폭 180은 360px 휴대폰을 200%로 확대한 크기입니다. 밀리면 알려만 줍니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 360, height: 780 } }), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()), f = path.resolve(root, '.' + u.pathname);
    return u.origin === 'http://localhost' && f.startsWith(root) ? r.fulfill({ path: f }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  const over = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const page of ['intro', 'omr', 'sound', 'handout', 'academy', '2028', 'paper-trial', 'timer']) {
    await p.setViewportSize({ width: 360, height: 780 }); await p.goto(`http://localhost/${page}.html`);
    for (const width of [360, 320]) { await p.setViewportSize({ width, height: 780 }); assert.ok(await over() <= 1, `${page} ${width}px에서 ${await over()}px 밀림`); }
    await p.setViewportSize({ width: 180, height: 390 }); if (await over() > 1) console.log(`참고: ${page} 200% 확대에서 ${await over()}px 밀림`);
  }

  // 소개: 휴대폰 첫 화면 안에 시작 단추가 보이고, 학원용 안내는 그 아래 한 줄입니다.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto('http://localhost/intro.html');
  const box = s => p.locator(s).evaluate(el => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
  assert.ok((await box('.hero .go')).bottom <= 844, '첫 화면 밖의 시작 단추'); assert.ok((await box('.hero .teacher')).top >= (await box('.hero .go')).bottom);

  assert.ok((await box('.shortcuts')).bottom <= 844);
  assert.deepEqual(await p.locator('.key-links a').evaluateAll(rows => rows.map(a => a.getAttribute('href'))),
    ['paper-trial.html', './#notes', './#records']);
  assert.equal(await p.locator('.key-links [href="paper-trial.html"][data-app]').count(), 0);
  assert.equal(await p.locator('.topbar a[href="./#workbook"][data-app]').count(), 1);
  assert.equal(await p.locator('#features a[href="./?demo=followup#acdemo"]').count(), 1);
  assert.deepEqual(await p.locator('.academy-entry a').evaluateAll(rows=>rows.map(a=>a.getAttribute('href'))),
    ['./?demo=scan#acdemo','./?demo=retake#acdemo','academy.html#time']);
  const subjects = p.locator('.subject-list a[data-app]');
  assert.deepEqual(await subjects.evaluateAll(rows => rows.map(a => a.getAttribute('href'))),
    ['kor', 'math', 'eng', 'hist', 'tam1', 'tam2', 'lang2'].map(key => './?practice=' + key + '#setup'));
  assert.match(await subjects.nth(4).innerText(), /통합사회[\s\S]*25문항 · 40분/);
  await p.locator('.topline a[href="#subjects"]').click();
  assert.equal(new URL(p.url()).hash, '#subjects');
  assert.equal(await p.locator('#features a').count(), 27);
  assert.equal(await p.locator('#features a[href="social.html"]:not([data-app])').count(), 1);
  assert.equal(await p.locator('#features a[href="worksheet.html"]:not([data-app])').count(), 1);
  assert.equal(await p.locator('#features a[href="timer.html"]:not([data-app])').count(), 1);
  await p.locator('.shortcuts a[href="#features"]').click();
  assert.equal(new URL(p.url()).hash, '#features');
  await p.goto('http://localhost/intro.html');
  // 처음 듣기와 본문 듣기가 같은 음원을 사용합니다. 스크롤하거나 직접 멈추면 안내가 돌아옵니다.
  const quick = p.locator('#quick-listen'), status = p.locator('#quick-status'), hint = await status.innerText();
  assert.ok((await box('#quick-listen')).bottom <= 844);
  const trial = p.locator('.trial-start a[href="practice.html"]');
  assert.ok(await trial.isVisible());
  assert.equal(await p.locator('link[rel=modulepreload][href*="intro/intro.js"]').getAttribute('href'),
    await p.locator('script[src*="intro/intro.js"]').getAttribute('src'));
  await quick.press('Enter');
  assert.equal(await quick.getAttribute('aria-pressed'), 'true');
  assert.match(await status.innerText(), /준비 방송/);
  assert.ok(await trial.isVisible(), '방송 안내가 체험 링크를 가리지 않음');
  await quick.press('Space');
  assert.equal(await status.innerText(), hint);
  await quick.click();
  await p.locator('.guide-links a[href="#sound"]').click();
  await p.locator('#listen').scrollIntoViewIfNeeded();
  await p.waitForSelector('#quick-listen[aria-pressed=false]');
  await p.click('#listen');
  assert.equal(await p.getAttribute('#listen', 'aria-pressed'), 'true');
  await p.click('#listen');
  assert.equal(await status.innerText(), hint);
  await status.evaluate(el => { el.textContent = '재생할 수 없습니다. 다시 눌러 주세요.'; });
  assert.ok(await trial.isVisible(), '재생 실패 뒤에도 체험 가능');
  for (const name of ['timer','practice','social']) {
    const sel = '.trial-start a[href="' + name + '.html"]';
    assert.ok(await p.locator(sel).isVisible());
    assert.ok((await box(sel)).top >= (await box('#quick-status')).bottom - 1);
  }
  await trial.click();
  await p.locator('[data-problem][data-n="1"]').waitFor({ timeout:5000 });

  // 시간표: 휴대폰은 시간표가 먼저, 넓은 화면은 설정과 나란히. 오프라인 질문도 다른 질문과 같은 모양입니다.
  const top = s => p.locator(s).evaluate(el => Math.round(el.getBoundingClientRect().top + scrollY));
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto('http://localhost/2028.html');
  assert.ok(await top('.agenda') < await top('.settings') && await top('.settings') < await top('.jump-in'));
  await p.setViewportSize({ width: 1280, height: 900 }); assert.equal(await top('.agenda'), await top('.settings'));
  await p.locator('#offline summary').waitFor();
  const look = s => p.locator(s).evaluate(el => { const a = getComputedStyle(el), b = getComputedStyle(el, '::before'), c = getComputedStyle(el, '::after'); return [a.color, a.fontSize, a.fontWeight, b.content, c.width, c.color]; });
  assert.deepEqual(await look('#offline summary'), await look('.plan-faq details:first-child summary'));

  // 답안지: 제2외국어/한문을 고르고 학년도를 바꾼 뒤 인쇄하면 답안지만, 고른 장수대로 나옵니다.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto('http://localhost/omr.html');
  await p.evaluate(() => { window.calls = 0; window.print = () => { window.calls++; }; });
  await p.locator('input[name=subject][value=kor]').uncheck(); await p.locator('input[value=lang2][data-year=y28]').check();
  await p.selectOption('#make-copies', '2'); assert.match(await p.locator('#preview-name').innerText(), /제2외국어\/한문 답안지, 20문항/);
  await p.locator('input[name=year][value=y27]').check(); assert.match(await p.locator('#preview-name').innerText(), /30문항/);
  await p.click('#make-print'); assert.equal(await p.evaluate(() => window.calls), 1);
  await p.locator('#print-help').waitFor(); // 인쇄가 시작됐다는 신호가 없으면 주소 복사가 나옵니다
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' });
  assert.equal(await p.locator('#sheets svg:visible').count(), 2); assert.equal(await p.locator('main:visible, header:visible, footer:visible').count(), 0);

  // 학생 안내지는 학원 이름과 긴 한마디를 넣어도 A4 한 장입니다.
  await p.emulateMedia({ media: null }); await p.goto('http://localhost/handout.html');
  await p.fill('#h-academy', '가나다라마바사 수학전문학원 본관'); await p.fill('#h-say', '토요일 아침에 국어부터 한 과목만 풀어 오세요. '.repeat(4).slice(0, 100));
  const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 1, '안내지 쪽수');
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' });

  // 학원 소개: 세 질문에 답하면 한 줄만 보이고, 모두 '예'일 때만 사진 채점 링크가 나옵니다. 재 본 시간은 넣었을 때만 비교합니다.
  await p.emulateMedia({ media: null }); await p.setViewportSize({ width: 390, height: 844 }); await p.goto('http://localhost/academy.html');
  assert.equal(await p.getAttribute('.hero .btn.line','href'), '/?demo=retake#acdemo');
  const pick = (k, v) => p.check(`#fit-form input[name=${k}][value=${v}]`), fit = () => p.locator('#fit-out').innerText();
  assert.match(await fit(), /^셋 다/); await pick('mc', 'n'); assert.match(await fit(), /^지금은 맞지 않습니다/); assert.equal(await p.locator('#fit-out a').isVisible(), false);
  for (const k of ['mc', 'twice', 'printer']) await pick(k, 'y'); assert.match(await fit(), /^맞는 편입니다/); assert.equal(await p.locator('#fit-out a').isVisible(), true);
  await p.fill('.calc [name=check]', '30'); assert.match(await p.locator('#gt-diff').innerText(), /6시간 덜 걸립니다/); assert.ok(await over() <= 1);
  const prep = p.locator('.calc [name=prep]');
  await prep.fill('-1');
  assert.equal(await prep.getAttribute('aria-describedby'), 'gt-diff');
  assert.match(await p.locator('#gt-diff').innerText(), /준비.*1440/);
  await prep.fill('15');
  assert.equal(await prep.getAttribute('aria-invalid'), null);
  assert.match(await p.locator('#gt-diff').innerText(), /5시간 덜 걸립니다/);
  const copy = p.locator('.calc [data-compare] button'), note = p.locator('.calc textarea');
  await p.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async data => { window.copied.push(data); if (window.blockCopy) throw Error('denied'); }
    } });
  });
  assert.ok(await copy.isVisible());
  await copy.click();
  const summary = await p.evaluate(() => window.copied[0]);
  assert.match(summary, /60명 × 월 4회/); assert.match(summary, /한 장 30초 · 추가 준비 시험당 15분/);
  assert.match(summary, /5시간 덜 걸립니다/);
  assert.ok(summary.endsWith('https://suneungsiljeon.vercel.app/?demo=scan#acdemo'));
  await p.evaluate(() => { window.blockCopy = true; });
  await copy.click(); assert.equal(await note.inputValue(), summary); assert.ok(await note.isVisible());
  await p.fill('.calc [name=check]', '');
  assert.match(await p.locator('#gt-diff').innerText(), /104초 이내/);
  assert.equal(await copy.isVisible(), false); assert.equal(await note.inputValue(), '');
  await prep.fill('120');
  assert.match(await p.locator('#gt-diff').innerText(), /빠르지 않습니다/);
  await prep.fill('15'); await p.fill('.calc [name=check]', '105');
  assert.match(await p.locator('#gt-diff').innerText(), /같습니다/);
  await p.fill('.calc [name=check]', '112');
  assert.match(await p.locator('#gt-diff').innerText(), /28분 더 걸립니다/);
  await prep.fill('1441'); assert.equal(await copy.isVisible(), false);
  await prep.fill('15'); assert.ok(await copy.isVisible());
  assert.equal(await p.evaluate(() => window.copied.length), 2);
  assert.equal(await p.getAttribute('#grade-time .try', 'href'), '/?demo=scan#acdemo');
  assert.ok(await over() <= 1);
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' });

  // 화면이 어두워도 종이에는 흰 바탕에 어두운 글씨로 나옵니다.
  for (const page of ['sound', 'academy']) {
    await p.goto(`http://localhost/${page}.html`);
    const [bg, ink] = await p.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.hero h1')).color]);
    assert.deepEqual([bg, ink], ['rgb(255, 255, 255)', 'rgb(17, 17, 17)'], page + ' 인쇄 색');
  }
  assert.deepEqual(errors, []); console.log('PUBLIC VIEWS OK');
} finally { await browser.close(); }
