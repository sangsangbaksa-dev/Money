// 번호별 답안지의 화면과 입력을 실제 채점과 분리해 합성 답안으로 검사한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const styles = ['intro/page.css','intro/timer.css','intro/clock-compare.css','intro/clock-key.css','intro/clock-pad.css','css/paper-retry-sheet.css'];
const page = await browser.newPage({ locale:'ko-KR', serviceWorkers:'block' }), errors = [];
page.setDefaultTimeout(5000);
page.on('pageerror', e => errors.push(e.message));
const dialog = page.locator('#cp-dialog'), submit = page.locator('#cp-apply'), input = page.locator('#cp-short');
const active = page.locator('#cp-numbers button[aria-current=true]');
const current = () => active.getAttribute('value');
const applied = () => page.evaluate(() => window.saved);
const open = (options = {}) => page.evaluate(opts => window.openPad(opts),options);
const press = key => page.keyboard.press(key);
const click = id => page.locator('#cp-' + id).click();
const choose = n => click('choices button[value="' + n + '"]');
const question = n => click('numbers button[value="' + n + '"]');
const group = n => click('pages button[value="' + n + '"]');

async function setup() {
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    const file = url.pathname.slice(1);
    if (url.origin === origin && request.method() === 'GET') {
      if (!file) return route.fulfill({ contentType:'text/html; charset=utf-8',
        body:'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="color-scheme" content="light dark">' +
          styles.map(name => '<link rel="stylesheet" href="/' + name + '">').join('') +
          '<body><button id="trigger">번호별 입력</button></body></html>' });
      if (file === 'intro/clock-pad.js' || styles.includes(file)) return route.fulfill({
        path:path.join(pub,file), contentType:file.endsWith('.js') ? 'text/javascript' : 'text/css' });
      if (file === 'favicon.ico') return route.fulfill({ status:204 });
    }
    errors.push('외부 또는 예상 밖 요청');
    return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { openAnswerPad } = await import('/intro/clock-pad.js');
    const trigger = document.getElementById('trigger');
    window.saved = [];
    window.prompts = 0;
    window.confirm = () => { window.prompts++; return window.accept; };
    window.openPad = ({ field='mine', q=45, short=[], numbers, values, name='국어', denied=false } = {}) => {
      const answers = Object.freeze(values || Array(numbers ? numbers.length : q).fill(null));
      window.live = true;
      window.accept = false;
      trigger.focus();
      window.dispose = openAnswerPad({ spec:{ name,q,short }, trigger, field, answers,
        numbers:numbers && Object.freeze(numbers), current:() => window.live,
        apply:result => { if (denied) return false; window.saved.push(result); return true; } });
    };
  });
}

const math = {name:'수학',q:30,short:[22,23,24,25,26,27,28,29,30]};
const accept = () => page.evaluate(() => { window.accept = true; });
const prompts = () => page.evaluate(() => window.prompts);
const dispose = () => page.evaluate(() => window.dispose());
const focus = () => page.evaluate(() => document.activeElement.id);

async function layout(width, scale) {
  await page.setViewportSize({width,height:780});
  await page.evaluate(size => {
    document.documentElement.style.fontSize = size + 'px';
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  },scale);
  await open({ ...math, values:[...Array(13).fill('1'), '', null,...Array(6).fill('2'),'0',null,...Array(7).fill('999')] });
  const issues = await dialog.evaluate(root => {
    const failures = [], rect = node => node.getBoundingClientRect(), get = id => document.getElementById('cp-' + id);
    const top = () => ['entry','actions','dialog'].map(id => rect(get(id)).top + root.scrollTop);
    const initial = top();
    function inspect() {
      const viewport = rect(root), controls = [...root.querySelectorAll('button,input')].filter(el => rect(el).width);
      if (viewport.left < 0 || viewport.right > innerWidth || viewport.height > innerHeight) failures.push('viewport');
      if (root.scrollWidth > root.clientWidth + 1) failures.push('overflow');
      if (top().some((value,i) => Math.abs(value - initial[i]) > 1)) failures.push(['jump',top(),initial]);
      for (const button of controls) {
        const {width,height} = rect(button);
        if (width < 43.9 || height < 43.9) failures.push(['target',button.id || button.value,width,height]);
        if (button.tagName === 'BUTTON' && (button.clientHeight + 1 < button.scrollHeight ||
            button.clientWidth + 1 < button.scrollWidth)) failures.push(['clip',button.id || button.value]);
        if (button.parentNode === get('numbers')) {
          const a = rect(button.firstChild), b = rect(button.lastChild);
          if (a.bottom > b.top || b.bottom > rect(button).bottom + .5) failures.push(['numbers',button.value]);
        }
      }
    }
    inspect();
    get('choices').children[2].click();
    inspect();
    get('short').value = '999';
    get('short').dispatchEvent(new Event('input'));
    inspect();
    get('enter').click();
    inspect();
    return failures;
  });
  assert.deepEqual(issues, [], engine + ' ' + width + '/' + scale + ' ' + JSON.stringify(issues.slice(0,4)));
  assert.ok(await submit.isEnabled());
  await dispose();
}

try {
  await setup();
  for (const scale of [16,24]) {
    await page.emulateMedia({colorScheme:scale === 16 ? 'light' : 'dark'});
    for (const width of [180,240,280,320,360,390,768,1280]) await layout(width,scale);
  }
  await page.evaluate(() => document.documentElement.style.fontSize = '');
  await page.setViewportSize({width:360,height:760});
  await page.emulateMedia({colorScheme:'light'});

  // 키보드로 다음 묶음까지 이어서 입력해도 모달 밖으로 초점이 빠지지 않는다.
  for (const boundary of [15,30]) {
    await open({ values:[...Array(boundary-1).fill('1'),...Array(46-boundary).fill(null)] });
    await press('2');
    assert.equal(await current(),String(boundary + 1));
    assert.ok(await active.evaluate(node => document.activeElement === node));
    await press('3');
    assert.equal(await current(),String(boundary + 2));
    await dispose();
  }
  // 모달의 원래 번호와 입력 순서를 보존하며 선택형에서 빈칸과 미입력을 구분한다.
  await open();
  assert.equal(await page.getByRole('dialog',{name:'국어 내 답안'}).count(),1);
  assert.equal(await current(),'1');
  assert.equal(await dialog.locator('#cp-numbers button:visible').count(),15);
  assert.equal(await active.getAttribute('aria-label'),'1번, 미입력');
  assert.equal(await dialog.locator('#cp-question').getAttribute('aria-live'),'polite');
  await press('ArrowDown');
  assert.equal(await current(),'6');
  await press('ArrowUp');
  await press('2');
  assert.equal(await current(),'2');
  await click('blank');
  assert.equal(await current(),'3');
  assert.equal(await page.locator('#cp-numbers button[value="2"]').getAttribute('aria-label'),'2번, 빈칸');
  await group(2);
  assert.equal(await current(),'16');
  await question(30);
  await choose(4);
  assert.equal(await current(),'31');
  await question(45);
  await choose(3);
  assert.equal(await current(),'3');
  await question(1);
  await choose(5);
  assert.equal(await current(),'3');
  assert.ok(await submit.isDisabled());
  await submit.dispatchEvent('click');
  assert.deepEqual(await applied(),[]);
  await page.emulateMedia({media:'print'});
  assert.ok(await dialog.isHidden());
  await page.emulateMedia({media:'screen'});
  await click('close');
  assert.equal(await prompts(),1);
  assert.ok(await dialog.isVisible());
  await accept();
  await press('Escape');
  assert.equal(await prompts(),2);
  assert.equal(await dialog.count(),0);
  assert.equal(await focus(),'trigger');
  assert.deepEqual(await applied(),[]);

  // 지정된 번호만, 단답은 0도 유효하며 확정 전에는 적용할 수 없다.
  await open({...math,numbers:[2,19,22,29],values:['3',null,null,'0']});
  assert.equal(await current(),'19');
  await choose(4);
  assert.equal(await current(),'22');
  assert.equal(await focus(),'cp-short');
  assert.equal(await page.getByRole('textbox',{name:'22번 단답형'}).count(),1);
  await input.fill('1000');
  await press('Enter');
  assert.equal(await input.getAttribute('aria-invalid'),'true');
  assert.ok(await submit.isDisabled());
  await question(29);
  assert.equal(await current(),'22');
  await input.fill('007');
  await press('Enter');
  assert.ok(await submit.isEnabled());
  assert.equal(await input.inputValue(),'7');
  await question(29);
  await input.fill('123');
  assert.ok(await submit.isDisabled());
  await submit.dispatchEvent('click');
  assert.deepEqual(await applied(),[]);
  await click('enter');
  await question(22);
  await input.fill('0');
  await press('Enter');
  await click('apply');
  assert.deepEqual(await applied(),[['3','4','0','123']]);
  assert.equal(await focus(),'trigger');

  await open({ ...math,field:'key',short:[16,17,18,19,20,21,22,29,30],numbers:[15,16,22,23,30] });
  assert.equal(await page.locator('#cp-blank').count(),0);
  assert.equal(await page.getByRole('dialog',{name:'수학 정답표'}).count(),1);
  await press('1');
  await input.fill('0');
  await press('Enter');
  assert.equal(await current(),'22');
  await input.fill('999');
  await press('Enter');
  await press('5');
  await input.fill('91');
  await click('enter');
  await click('apply');
  assert.deepEqual((await applied()).at(-1),['1','0','999','5','91']);

  await open({name:'통합사회',q:25,values:Array(25).fill('1')});
  assert.equal(await current(),'1');
  await group(2);
  assert.equal(await current(),'16');
  await choose(1);
  await press('Escape');
  assert.equal(await prompts(),2);

  await open({ ...math,numbers:[22],values:['0'],denied:true });
  await click('apply');
  assert.ok(await dialog.isVisible());
  await input.fill('14');
  await click('close');
  assert.equal(await prompts(),3);
  assert.ok(await dialog.isVisible());
  await page.evaluate(() => { window.live = false; });
  await dialog.waitFor({state:'detached'});

  for (const action of ['pagehide','hashchange','popstate','dispose','stale']) {
    await open({numbers:[3]});
    await choose(3);
    await page.evaluate(op => {
      if (op === 'dispose') window.dispose();
      else if (op === 'stale') {
        window.live = false;
        document.getElementById('cp-apply').click();
      } else window.dispatchEvent(new Event(op));
      window.dispose();
    }, action);
    assert.equal(await dialog.count(),0);
  }
  assert.equal(await prompts(),3);
  assert.equal((await applied()).length,2);
  assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
  console.log('번호별 답안지의 입력·이동·폐기·적용·화면 검사 통과',engine);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
