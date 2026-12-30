// 종이 시험 시계에서 합성 정답표를 실제 PDF.js로 읽어 화면의 답안과 다시 대조한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const playwright = createRequire(import.meta.url)('playwright');
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const marker = 'private-key-6551';
const choices = count => Array.from({length:count}, (_,i) => String((i*3 + Math.floor(i/5)) % 5 + 1));
const korean = choices(45), social = choices(25);
const math = choices(30), alternate = choices(30);
for (const n of [22,23,24,25,26,27,28,29,30]) math[n-1] = String(n === 22 ? 0 : n === 30 ? 999 : n+100);
for (const n of [16,17,18,19,20,21,22,29,30]) alternate[n-1] = String(n === 16 ? 0 : n+200);
const grouped = answers => answers.join('').match(/.{5}/g).join(' ');

// 다섯 문항씩 역순으로 놓아 지면 순서와 실제 문항 번호가 섞인 경우도 확인한다.
function sheet(course, answers) {
  const row = cells => '<tr>' + cells.map(value => '<td>' + value + '</td>').join('') + '</tr>';
  const groups = [];
  for (let i=0; i<answers.length; i+=5) {
    const part = answers.slice(i,i+5);
    groups.unshift(row(['문항', ...part.map((_,j) => i+j+1)]) + row(['정답', ...part]));
  }
  return '<section><h1>' + course + ' 영역 정답표 (홀수형)</h1><table>' + groups.join('') + '</table></section>';
}

async function fixtures() {
  // 인쇄용 Chromium과 점검 대상 브라우저의 설치 경로가 다를 수 있다.
  const maker = await playwright.chromium.launch({executablePath:process.env.SUNEUNG_PDF_BROWSER});
  try {
    const page = await maker.newPage({offline:true, serviceWorkers:'block'});
    const pdf = async (...sheets) => {
      await page.setContent('<style>@page{size:A4;margin:16mm}section+section{break-before:page}' +
        'table{table-layout:fixed;width:100%}td{text-align:center;height:26px}</style>' + sheets.join(''));
      const buffer = await page.pdf({preferCSSPageSize:true});
      assert.equal((buffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, sheets.length);
      return {name:marker + '.pdf', mimeType:'application/pdf', buffer};
    };
    return {
      booklet:await pdf(sheet('영어', [...korean].reverse()), sheet('국어', korean)),
      math:await pdf(sheet('수학', math)), alternate:await pdf(sheet('수학', alternate)),
      social:await pdf(sheet('통합사회', social)),
      damaged:{name:marker + '.pdf', mimeType:'application/pdf', buffer:Buffer.from('invalid ' + marker)},
    };
  } finally { await maker.close(); }
}

const files = await fixtures();
const browser = await playwright[engine].launch();
async function verify(width, course) {
  const ctx = await browser.newContext({
    viewport:{width, height:820}, locale:'ko-KR', colorScheme:width > 500 ? 'dark' : 'light',
    offline:engine !== 'firefox', serviceWorkers:'block', reducedMotion:'reduce',
  });
  const page = await ctx.newPage(), errors = [], assets = new Set();
  const target = base + '/timer.html?subject=' + course;
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('download', () => errors.push('파일 저장'));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  await ctx.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname;
    const source = path.resolve(root, '.' + name);
    if (url.origin !== base || req.method() !== 'GET' || !source.startsWith(root) ||
        !/\.(?:html|svg|webp|css|m?js|woff2|bcmap|ttf|pfb|wasm)$/.test(name) ||
        /\/(?:account|store|config|exam-recordings)\.js$/.test(name) ||
        url.search && req.url() !== target && !/^\/intro\/timer\.(js|css)$/.test(name)) {
      errors.push('예상 밖의 요청 ' + req.resourceType());
      return route.abort();
    }
    assets.add(name);
    return route.fulfill({path:source});
  });
  await page.addInitScript(() => {
    window.used = [];
    for (const key of ['localStorage','sessionStorage','indexedDB','caches']) {
      Object.defineProperty(window,key,{ get() { window.used.push(key); throw Error(key); } });
    }
  });

  const el = s => page.locator(s);
  const click = s => el(s).click();
  const key = el('#cc-key'), mine = el('#cc-mine'), confirm = el('#ck-confirm'), apply = el('#ck-apply');
  const snapshot = () => page.evaluate(() => ({
    key:document.querySelector('#cc-key').value, mine:document.querySelector('#cc-mine').value,
    summary:document.querySelector('#cc-summary')?.textContent || '',
    wrong:[...document.querySelectorAll('#clock-numbers [aria-pressed=true]')].map(b => +b.value),
  }));
  const load = async file => {
    const [choice] = await Promise.all([page.waitForEvent('filechooser'), click('#ck-pick')]);
    assert.equal(await choice.element().getAttribute('id'), 'ck-file');
    await choice.setFiles(file);
  };
  const open = async file => {
    await click('#cc-import');
    await el('dialog#ck-dialog[open]').waitFor();
    assert.ok(await apply.isDisabled());
    await load(file);
  };
  const closed = () => el('#ck-dialog').waitFor({state:'detached'});
  const released = async () => {
    // 창을 먼저 닫은 뒤 PDF.js가 워커를 종료하는 브라우저도 있다.
    const until = Date.now()+4000;
    while (page.workers().length && Date.now() < until) await new Promise(done => setTimeout(done,25));
    assert.equal(page.workers().length, 0, '닫은 정답표의 PDF 작업이 남았습니다.');
  };
  const rejected = async (why, before) => {
    await el('#ck-status').filter({hasText:why}).waitFor();
    assert.ok(await el('#ck-preview').isHidden());
    assert.ok(await apply.isDisabled());
    assert.ok(!await confirm.isChecked());
    assert.ok(!(await el('#ck-dialog').innerText()).includes(marker));
    assert.deepEqual(await snapshot(), before);
  };
  const preview = async (subject, answers, before, number=1) => {
    await el('#ck-preview').waitFor();
    assert.equal(await el('#ck-summary').textContent(), '원본 ' + number + '쪽 · ' + subject + ' · 홀수형');
    assert.deepEqual(await el('#ck-preview li').evaluateAll(nodes =>
      nodes.map(li => Array.from(li.children, part => part.textContent))), answers.map((v,i) => [i+1+'번', v]));
    assert.equal(await el('#ck-replace').isVisible(), !!before.key);
    assert.ok(!(await el('#ck-dialog').innerText()).includes(marker));
    assert.ok(await el('#ck-dialog').evaluate(d => d.scrollWidth <= d.clientWidth+1 &&
      document.documentElement.scrollWidth <= innerWidth+1));
    assert.ok(await apply.isDisabled());
    assert.ok(!await confirm.isChecked());
    await confirm.check();
    assert.ok(await apply.isEnabled());
    assert.deepEqual(await snapshot(), before);
  };
  const applyKey = async (text, answer) => {
    await apply.click();
    await closed();
    assert.ok(await el('#cc-import:focus').count());
    assert.deepEqual(await snapshot(), {key:text, mine:answer, summary:'', wrong:[]});
    assert.ok(await el('#clock-sheet').isHidden());
    await released();
  };
  const grade = async (q, wrong, blanks=0) => {
    await click('#cc-check');
    assert.equal(await el('#cc-summary strong').textContent(), q+'문항 중 '+(q-wrong.length)+'문항 정답');
    assert.deepEqual((await snapshot()).wrong, wrong);
    assert.deepEqual(await el('#cc-review tbody th').evaluateAll(nodes => nodes.map(n => +n.textContent)), wrong);
    if (wrong.length) assert.equal(await el('#cc-summary span').textContent(),
      '오답 '+(wrong.length-blanks)+'개 · 빈칸 '+blanks+'개');
  };

  try {
    await page.clock.install();
    await page.goto(target);
    await el('#start:enabled').waitFor();
    const initial = await page.evaluate(() => history.state);
    await click('#paper-check');
    await el('#cc-import').waitFor();
    assert.ok(!assets.has('/vendor/pdfjs/pdf.min.mjs'));

    if (course === 'kor') {
      const old = [...korean], answers = [...korean];
      old[1] = '3';
      answers[5] = old[5] = '4';
      answers[44] = '0';
      await key.fill(old.join(' '));
      await mine.fill(answers.join(' '));
      await grade(45,[2,45],1);
      const before = await snapshot();
      await open(files.damaged);
      await rejected(/PDF.*열지/, before);
      await load(files.booklet);
      await click('#ck-read');
      await rejected(/과목/, before);
      await el('#ck-page').fill('2');
      await click('#ck-read');
      await preview('국어', korean, before, 2);
      // 확인한 쪽을 바꾸거나 창을 닫아도 원래 채점표와 오답 연습표가 남아야 한다.
      await el('#ck-page').fill('1');
      assert.ok(await apply.isDisabled());
      assert.ok(!await confirm.isChecked());
      await page.keyboard.press('Escape');
      await closed();
      assert.deepEqual(await snapshot(), before);
      await open(files.booklet);
      await el('#ck-page').fill('2');
      await el('#ck-page').press('Enter');
      await preview('국어', korean, before, 2);
      await applyKey(grouped(korean), before.mine);
      await grade(45,[6,45],1);
      const corrected = [...korean];
      corrected[5] = '4';
      await key.fill(grouped(corrected));
      await grade(45,[45],1);
      assert.deepEqual(await page.evaluate(() => history.state), initial);

      // 과목 전환 후 실제 시험을 마친 화면에도 이전 정답·파일·확인이 넘어오지 않는다.
      page.once('dialog', d => d.accept());
      await click('#again');
      await el('#subject').selectOption('tam1');
      await el('#sound').uncheck();
      await click('#start');
      await page.clock.fastForward(2000);
      await click('#stop');
      await click('#confirm-stop');
      await click('#clock-review summary');
      await el('#clock-choice label').last().click();
      await key.waitFor();
      const empty = {key:'', mine:'', summary:'', wrong:[]};
      assert.deepEqual(await snapshot(), empty);
      await open(files.social);
      await preview('통합사회', social, empty);
      await applyKey(grouped(social), '');
      await mine.fill(social.join(''));
      await grade(25,[]);
      const complete = await snapshot();
      await open(files.social);
      await preview('통합사회', social, complete);
      await page.evaluate(() => dispatchEvent(new Event('pagehide')));
      assert.deepEqual(await page.evaluate(() => history.state), {paperClock:null});
    } else {
      const layout = el('#cc-layout');
      assert.equal(await layout.inputValue(), 'sample28');
      await mine.fill(math.join(' '));
      const before = await snapshot();
      await open(files.alternate);
      await rejected(/단답형/, before);
      await load(files.math);
      await preview('수학', math, before);
      await load(files.damaged);
      await rejected(/PDF.*열지/, before);
      await click('#ck-close');
      await closed();
      assert.deepEqual(await snapshot(), before);
      await open(files.math);
      await preview('수학', math, before);
      await applyKey(math.join(' '), before.mine);
      await grade(30,[]);
      // 열린 대화상자 뒤의 단답형 위치가 바뀌면 이전 확인으로 적용할 수 없다.
      const applied = await snapshot();
      await open(files.math);
      await preview('수학', math, applied);
      await layout.evaluate(select => {
        select.value = 'alternate';
        select.dispatchEvent(new Event('change', {bubbles:true}));
      });
      await closed();
      assert.deepEqual(await snapshot(), {...applied, summary:''});
      const answers = [...alternate];
      answers[15] = '-';
      await mine.fill(answers.join(' '));
      const changed = await snapshot();
      await open(files.math);
      await rejected(/단답형/, changed);
      await load(files.alternate);
      await preview('수학', alternate, changed);
      await applyKey(alternate.join(' '), changed.mine);
      await grade(30,[16],1);
      assert.equal(await el('#cc-review tbody td').last().textContent(), '0');
      await open(files.alternate);
      await page.evaluate(() => dispatchEvent(new Event('md-user')));
      assert.deepEqual(await page.evaluate(() => history.state), initial);
    }
    await closed();
    assert.equal(await el('#cc-key,#cc-mine,#ck-dialog,#cc-summary').count(), 0);
    assert.equal(page.url(), target);
    await released();
    assert.deepEqual(await page.evaluate(() => window.used), []);
    assert.deepEqual(errors, []);
    for (const asset of ['/intro/clock-key.js','/intro/clock-key.css','/intro/clock-key-pdf.js',
      '/js/exam/local-key.js','/vendor/pdfjs/pdf.min.mjs']) {
      assert.ok(assets.has(asset), asset);
    }
    console.log(engine, width, course, '시계 정답표 PDF 불러오기·확인·보존·재채점·정리 통과');
  } finally { await ctx.close(); }
}
try {
  await verify(360,'kor');
  await verify(1280,'math');
} finally { await browser.close(); }
