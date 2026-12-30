// PDF 판독은 제어 가능한 대역으로 바꾸고 실제 선택·대조 창과 타이머 스타일을 검사한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const styles = ['intro/page.css','intro/timer.css','intro/clock-compare.css','intro/clock-key.css','css/paper-retry-sheet.css'];
const errors = [], page = await browser.newPage({ locale:'ko-KR', serviceWorkers:'block' });
const dialog = page.locator('#ck-dialog'), preview = page.locator('#ck-preview'), status = page.locator('#ck-status');
const submit = page.locator('#ck-apply'), field = page.locator('#ck-page'), confirm = page.locator('#ck-confirm');
const open = (options = {}) => page.evaluate(opts => window.openKey(opts),options);
const choose = (mode = 'valid') => page.setInputFiles('#ck-file', {
  name:'private-fixture.' + mode + '.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-test') });
const press = id => page.locator('#ck-' + id).click();
const cancel = () => page.keyboard.press('Escape');
const done = () => page.evaluate(() => window.runs.map(item => item.released));
const later = () => page.evaluate(() => { window.finish(); });
const applied = () => page.evaluate(() => window.applied);
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(5000);

async function setup() {
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    const file = url.pathname.slice(1);
    if (url.origin === origin && request.method() === 'GET') {
      if (!file) return route.fulfill({ contentType:'text/html; charset=utf-8',
        body:'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="color-scheme" content="light dark">' +
          styles.map(name => '<link rel="stylesheet" href="/' + name + '">').join('') +
          '<body><button id="cc-import">PDF에서 가져오기</button></body></html>' });
      if (file === 'intro/clock-key-pdf.js') return route.fulfill({
        contentType:'text/javascript', body:'export const openKeyPdf = file => window.fake(file)' });
      if (file === 'intro/clock-key.js' || styles.includes(file)) return route.fulfill({
        path:path.join(pub,file), contentType:file.endsWith('.js') ? 'text/javascript' : 'text/css' });
      if (file === 'favicon.ico') return route.fulfill({ status:204 });
    }
    errors.push('외부 또는 예상 밖 요청');
    return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { openClockKey } = await import('/intro/clock-key.js');
    const timeout = window.setTimeout;
    window.setTimeout = (fn,ms,...args) => {
      if (ms === 45000) window.expire = fn;
      return timeout(fn,ms,...args);
    };
    const defer = value => new Promise(resolve => { window.finish = () => resolve(value); });
    window.runs = [];
    window.applied = [];
    window.fake = file => {
      const mode = Promise.resolve(file.name.split('.')[1]), run = { released:0 };
      window.runs.push(run);
      return {
        pages:mode.then(type => {
          if (type === 'slow') return defer(1);
          if (type === 'error') throw new Error(file.name);
          return ['many','change'].includes(type) ? 3 : 1;
        }),
        async read(number,spec,other) {
          const type = await mode;
          if (type === 'invalid' || (type === 'many' && number === 3)) {
            throw Object.assign(new Error('다른 과목입니다.'),{name:'ClockKeyError'});
          }
          const answers = Array.from({length:spec.q},(_, i) => spec.short?.includes(i+1)
            ? (i === 21 ? '0' : '999') : String(number));
          if (type === 'missing') answers.pop();
          const info = { answers, subject:type === 'blank' ? '' : spec.name, form:type === 'blank' ? '' : '짝수형' };
          run.other = other;
          if (type === 'stuck' || (type === 'change' && number === 1)) return defer(info);
          return info;
        },
        destroy() { run.released++; }
      };
    };
    window.openKey = ({ math, replacing, denied, subject } = {}) => {
      const spec = math ? { name:'수학', q:30, short:[22,23,24,25,26,27,28,29,30] } :
        { name:subject || '국어', q:subject ? 20 : 45 };
      const trigger = document.getElementById('cc-import');
      trigger.focus();
      window.valid = true;
      window.dispose = openClockKey({ spec, other:math ? 'other' : undefined, replacing, trigger,
        current:() => window.valid, apply:answers => { if (denied) return false; window.applied.push(answers); return true; } });
    };
  });
}

async function layout(width, scale) {
  await page.setViewportSize({ width, height:700 });
  await page.evaluate(size => document.documentElement.style.fontSize = size + 'px', scale);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const issues = await dialog.evaluate(root => {
    const problems = [], rect = el => el.getBoundingClientRect(), box = rect(root);
    if (box.left < 0 || box.right > innerWidth || box.height > innerHeight) problems.push('dialog');
    const nodes = root.querySelectorAll('button,p,label,input,h2,h3,ol,li,li>*,div');
    for (const node of [root,...nodes]) {
      const bounds = rect(node);
      if (!bounds.width) continue;
      if (node.scrollWidth > node.clientWidth + 1 || bounds.left < box.left || bounds.right > box.right) {
        problems.push('overflow ' + (node.id || node.tagName));
      }
      if (node.tagName === 'BUTTON' && bounds.height < 44) problems.push(node.id);
      if (node.matches('li > *') && rect(node).height >= 2 * parseFloat(getComputedStyle(node).lineHeight) - 1) {
        problems.push('number ' + node.textContent);
      }
    }
    return problems;
  });
  assert.deepEqual(issues, [], engine + ' ' + width + 'px ' + scale + 'px ' + JSON.stringify(issues.slice(0,5)));
}

try {
  await setup();
  await open({ math:true, replacing:true });
  assert.ok(await dialog.isVisible());
  assert.ok(await page.locator('#ck-pick:focus').count());
  await choose('many');
  await field.fill('2');
  await field.press('Enter');
  await preview.waitFor();
  assert.match(await preview.innerText(), /원본 2쪽 · 수학 · 짝수형/);
  assert.match(await dialog.innerText(), /기존 정답표만 교체/);
  assert.equal(await page.evaluate(() => window.runs[0].other),'other');
  const numbers = preview.locator('li b');
  assert.equal(await numbers.count(),30);
  assert.deepEqual((await numbers.allTextContents()).slice(-9),['0',...Array(8).fill('999')]);
  assert.ok(await submit.isDisabled());
  await submit.dispatchEvent('click');
  assert.deepEqual(await applied(),[]);
  for (const scale of [16,24]) {
    await page.emulateMedia({colorScheme:scale === 16 ? 'light' : 'dark'});
    for (const width of [180,240,280,320,360,390,768,1280]) await layout(width,scale);
  }
  await page.emulateMedia({media:'print'});
  assert.ok(await dialog.isHidden());
  await page.emulateMedia({media:'screen',colorScheme:'light'});
  await layout(360,16);
  await confirm.check();
  assert.ok(await submit.isEnabled());
  await field.fill('4');
  assert.ok(await preview.isHidden() && await submit.isDisabled() && !await confirm.isChecked());
  await press('read');
  assert.match(await status.innerText(),/1부터 3까지/);
  await field.fill('3');
  await press('read');
  assert.equal(await status.innerText(),'다른 과목입니다.');
  await field.fill('1');
  await press('read');
  await confirm.check();
  await press('apply');
  assert.ok(await dialog.count() === 0);
  assert.deepEqual((await applied())[0], [...Array(21).fill('1'),'0',...Array(8).fill('999')]);
  assert.ok(await page.locator('#cc-import:focus').count());

  await open();
  await choose('blank');
  await preview.waitFor();
  assert.ok(await field.isHidden());
  assert.equal(await numbers.count(),45);
  assert.equal((await done()).at(-1),1);
  assert.match(await preview.innerText(), /과목 미표기 · 문형 미표기/);
  assert.doesNotMatch(await dialog.innerText(), /기존 정답표/);
  await confirm.check();
  await choose('error');
  assert.ok(await submit.isDisabled() && await preview.isHidden() && !await confirm.isChecked());
  assert.doesNotMatch(await dialog.innerText(), /private-fixture/);
  for (const type of ['missing','invalid']) {
    await choose(type);
    assert.ok(await preview.isHidden());
    assert.ok((await status.innerText()).length);
  }
  await choose();
  await press('cancel');
  assert.equal(await dialog.count(),0);
  assert.equal((await applied()).length,1);

  // 쪽 변경 뒤 이전 판독이 완료되어도 새 쪽의 결과를 덮지 않는다.
  await open();
  await choose('change');
  await press('read');
  await field.fill('2');
  await press('read');
  await preview.waitFor();
  await later();
  assert.equal(await numbers.first().textContent(),'2');
  await confirm.check();
  await choose('slow');
  assert.ok(await submit.isDisabled() && !await confirm.isChecked());
  await choose('blank');
  await preview.waitFor();
  await later();
  assert.match(await preview.innerText(), /과목 미표기/);
  await cancel();
  assert.equal(await dialog.count(),0);
  assert.ok(await page.locator('#cc-import:focus').count());

  // 쪽수를 알아내는 중이거나 답을 읽는 중이어도 닫기·시간 제한·새 문서 열기를 모두 지원한다.
  for (const type of ['slow','stuck']) {
    await open();
    await choose(type);
    await page.evaluate(() => window.expire());
    assert.match(await status.innerText(),/45초/);
    assert.ok(await preview.isHidden() && await submit.isDisabled());
    await choose();
    await preview.waitFor();
    await later();
    assert.ok(await preview.isVisible());
    await choose(type);
    await press('close');
    await later();
    assert.equal(await dialog.count(),0);
  }
  await open({ denied:true });
  await choose();
  await confirm.check();
  await press('apply');
  assert.match(await status.innerText(),/적용하지 못했습니다/);
  await choose();
  await confirm.check();
  await page.evaluate(() => {
    window.valid = false;
    document.getElementById('ck-apply').click();
  });
  assert.equal(await dialog.count(),0);
  await open({ subject:'제2외국어/한문' });
  await choose();
  await preview.waitFor();
  await layout(180,24);
  await page.evaluate(() => { window.valid = false; });
  await dialog.waitFor({state:'detached'});
  for (const event of ['pagehide','hashchange','popstate','dispose']) {
    await open();
    await choose('stuck');
    await page.evaluate(name => {
      if (name === 'dispose') window.dispose();
      else window.dispatchEvent(new Event(name));
      window.dispose();
    }, event);
    await later();
    assert.equal(await dialog.count(),0);
  }
  assert.equal((await applied()).length,1);
  assert.ok((await done()).every(releases => releases === 1));
  assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
  console.log('시계 정답표 대조 창·문서 교체·취소·지연 판독 검사 통과',engine);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
