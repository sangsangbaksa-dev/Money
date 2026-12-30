// 배포되는 통합사회 25문항을 렌더링하고 좁은 화면, 키보드와 답 변경 동작을 검사한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const styles = ['intro/social.css','intro/social-question.css','intro/clock-pad.css','css/clip-sheet.css','css/clip-print.css'];
const page = await browser.newPage({ locale:'ko-KR', serviceWorkers:'block' }), errors = [];
page.on('pageerror', error => errors.push(error.message));
page.setDefaultTimeout(5000);
const pick = n => page.locator('#sq-choices button[value="' + n + '"]');
const clear = page.locator('#sq-clear');
const focus = () => page.evaluate(() => document.activeElement.id || document.activeElement.value);
const selected = () => page.locator('#sq-choices [aria-pressed="true"]').evaluateAll(nodes => nodes.map(node => node.value));
const history = () => page.evaluate(() => window.log);

async function setup() {
  await page.context().route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), file = url.pathname.slice(1);
    if (url.origin === origin && req.method() === 'GET') {
      if (!file) return route.fulfill({ contentType:'text/html; charset=utf-8',
        body:'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="color-scheme" content="light dark">' +
          styles.map(name => '<link rel="stylesheet" href="/' + name + '">').join('') +
          '<body><main id="ss-main"><div id="ss-exam"><section id="ss-work"><div id="ss-question"></div>' +
          '<button id="outside">다음</button></section></div></main></body></html>' });
      if (styles.includes(file) || ['intro/social-question.js','intro/social-data.js'].includes(file)) {
        return route.fulfill({ path:path.join(pub,file), contentType:file.endsWith('.js') ? 'text/javascript' : 'text/css' });
      }
      if (file === 'favicon.ico') return route.fulfill({ status:204 });
    }
    errors.push('예상 밖의 요청');
    return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { showQuestion } = await import('/intro/social-question.js');
    const { questions } = await import('/intro/social-data.js');
    window.items = questions;
    window.log = [];
    const host = document.getElementById('ss-question');
    window.draw = (number, answer = '', item = questions[number-1]) =>
      showQuestion(host, { item, number, answer, choose:value => window.log.push(value) });
  });
}

async function layout(width, scale) {
  await page.setViewportSize({width,height:760});
  const result = await page.evaluate(async scale => {
    document.documentElement.style.fontSize = scale + 'px';
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const host = document.getElementById('ss-question'), errors = [];
    const outside = document.getElementById('outside');
    const rect = node => node.getBoundingClientRect();
    const one = selector => host.querySelector(selector);
    let scrolled = 0;
    for (const [i,item] of window.items.entries()) {
      const number = i+1;
      window.draw(number,'2');
      const box = rect(host), buttons = [...host.querySelectorAll('#sq-choices button')];
      const check = (ok,name) => { if (!ok) errors.push([number,name]); };
      check(document.getElementById('outside') === outside,'주변 화면 유지');
      check(document.documentElement.scrollWidth <= innerWidth && host.scrollWidth <= host.clientWidth+1,'가로 넘침');
      check(one('#sq-title').textContent === number + '번 ' + item.stem && one('#sq-title').tabIndex === -1,'발문');
      check(one('#sq-topic').textContent === item.topic && one('#sq-passage').textContent === item.passage,'주제·지문');
      check(!host.textContent.includes(item.explanation),'해설 미리 노출');
      check(buttons.length === 5,'보기 5개');
      const nodes = [one('#sq-topic'),one('#sq-title'),one('#sq-passage'),one('#sq-scroll'),one('#sq-choices'),one('#sq-clear')].filter(Boolean);
      for (const [j,node] of nodes.entries()) {
        if (j) check(rect(node).top >= rect(nodes[j-1]).bottom - .5,'겹침 ' + node.id);
        check(rect(node).left >= box.left-1 && rect(node).right <= box.right+1,'영역 ' + node.id);
      }
      for (const [j,button] of buttons.entries()) {
        const choice = String(j+1);
        check(button.value === choice && button.lastChild.textContent === item.choices[j],'선택지');
        check(button.getAttribute('aria-pressed') === String(j === 1),'선택 상태');
        check(rect(button).width >= 44 && rect(button).height >= 44 && button.clientWidth+1 >= button.scrollWidth,'터치 영역');
        const mark = rect(button.firstChild), text = rect(button.lastChild);
        check(mark.right <= text.left+.5 || mark.bottom <= text.top+.5,'번호·보기 겹침');
        check(text.right <= rect(button).right+1,'보기 잘림');
      }
      const frame = one('#sq-scroll');
      if (!item.table) {
        check(!frame && !one('table'),'이전 표 제거');
        continue;
      }
      const table = one('table'), scroll = frame.scrollWidth > frame.clientWidth+1;
      if (scroll) scrolled++;
      check(getComputedStyle(frame).overflowX === 'auto' && (frame.tabIndex === 0) === scroll,'표 키보드 접근');
      check(one('#sq-hint').hidden === !scroll,'가로 이동 안내');
      check(table.rows.length === item.table.length,'행 수');
      for (const [r,row] of item.table.entries()) {
        const line = table.rows[r];
        check(line.cells.length === row.length,'열 수');
        for (const [c,value] of row.entries()) {
          const cell = line.cells[c];
          check(cell.textContent === value && cell.clientWidth+1 >= cell.scrollWidth,'표 내용');
          if (!r || !c) check(cell.scope === (r ? 'row' : 'col'),'표 제목');
          if (c) check(rect(cell).left >= rect(line.cells[c-1]).right-.5,'열 겹침');
        }
      }
    }
    return { errors, scrolled, count:window.items.length };
  },scale);
  assert.equal(result.count,25);
  assert.deepEqual(result.errors,[],engine + ' ' + width + '/' + scale + ' ' + JSON.stringify(result.errors.slice(0,6)));
  return result.scrolled;
}

try {
  await setup();
  for (const scale of [16,24]) {
    await page.emulateMedia({colorScheme:scale === 16 ? 'light' : 'dark'});
    for (const width of [180,240,280,320,360,390,768,821,1280]) {
      const scrolled = await layout(width,scale);
      if (width === 180) assert.ok(scrolled > 0);
      if (width === 1280) assert.equal(scrolled,0);
    }
  }

  await page.setViewportSize({width:180,height:720});
  await page.evaluate(() => window.draw(3));
  const frame = page.locator('#sq-scroll');
  assert.equal(await frame.getAttribute('tabindex'),'0');
  await page.locator('#sq-title').focus();
  await page.keyboard.press('Tab');
  assert.equal(await focus(),'sq-scroll');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.getElementById('sq-scroll').scrollLeft > 0);
  await page.setViewportSize({width:1280,height:840});
  await page.waitForFunction(() => !document.getElementById('sq-scroll').hasAttribute('tabindex'));
  assert.ok(await page.locator('#sq-hint').isHidden());

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
    window.draw(13);
  });
  assert.ok(await clear.isDisabled());
  await page.locator('#sq-title').focus();
  await page.keyboard.press('Tab');
  assert.equal(await focus(),'1');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focus(),'2');
  assert.deepEqual(await selected(),[]);
  await page.keyboard.press('Enter');
  assert.deepEqual(await selected(),['2']);
  assert.equal(await focus(),'2');
  await page.keyboard.press('Space');
  assert.deepEqual(await history(),['2']);
  await page.keyboard.press('End');
  assert.equal(await focus(),'5');
  await page.keyboard.press('Space');
  assert.deepEqual(await selected(),['5']);
  await pick(3).click();
  await pick(3).click();
  assert.deepEqual(await selected(),['3']);
  assert.equal(await focus(),'3');
  assert.deepEqual(await history(),['2','5','3']);
  await clear.click();
  assert.deepEqual(await selected(),[]);
  assert.equal(await focus(),'sq-clear');
  assert.ok(await clear.isDisabled());
  await page.keyboard.press('Enter');
  assert.deepEqual(await history(),['2','5','3','']);

  // 이전 문항의 버튼이 늦게 눌려도 다음 문항의 답은 바뀌지 않는다.
  await page.evaluate(() => {
    const previous = document.querySelector('#sq-choices button');
    window.draw(25,'4');
    previous.click();
  });
  assert.deepEqual(await selected(),['4']);
  assert.deepEqual(await history(),['2','5','3','']);
  assert.equal(await page.getByRole('group',{name:'25번 선택지'}).getByRole('button',{pressed:true}).count(),1);
  await page.emulateMedia({forcedColors:'active'});
  const indicator = await pick(4).evaluate(button => {
    const style = getComputedStyle(button);
    const mark = getComputedStyle(button.firstChild);
    const next = getComputedStyle(button.nextSibling.firstChild);
    const visible = matchMedia('(forced-colors: active)').matches
      ? mark.borderStyle === 'double' && mark.borderStyle !== next.borderStyle
      : mark.backgroundColor !== next.backgroundColor;
    return visible && style.borderStyle === 'solid' && parseFloat(style.borderTopWidth) >= 2;
  });
  assert.ok(indicator);
  await pick(1).click();
  assert.deepEqual(await selected(),['1']);
  assert.deepEqual(await history(),['2','5','3','','1']);
  assert.deepEqual(await page.evaluate(() => [localStorage.length,sessionStorage.length]),[0,0]);
  console.log('통합사회 25문항의 지문·표·선택지와 키보드 입력 검사 통과',engine);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
