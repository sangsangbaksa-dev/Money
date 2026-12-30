// 시간 재기 없이 종이 시험 답안지에 들어가 실제 번호 버튼, 기존 입력과 채점 결과를 대조한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', target = base + '/timer.html?subject=kor';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const grouped = text => text.match(/.{1,5}/g).join(' ');

async function verify(width) {
  const touch = width === 360;
  const ctx = await browser.newContext({
    viewport:{width, height:820}, locale:'ko-KR', hasTouch:touch, reducedMotion:'reduce',
    colorScheme:touch ? 'light' : 'dark', serviceWorkers:'block', offline:engine !== 'firefox',
  });
  const page = await ctx.newPage(), errors = [], assets = new Set();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('download', () => errors.push('파일 저장'));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  await ctx.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname;
    const source = path.resolve(root, '.' + name);
    if (url.origin !== base || req.method() !== 'GET' || !source.startsWith(root) ||
        !/\.(?:html|svg|webp|css|js|woff2)$/.test(name) ||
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

  const el = selector => page.locator(selector);
  const click = selector => touch ? el(selector).tap() : el(selector).click();
  const key = el('#cc-key'), mine = el('#cc-mine'), apply = el('#cp-apply');
  const choice = value => click('#cp-choices button[value="' + value + '"]');
  const closed = () => el('#cp-dialog').waitFor({state:'detached'});
  const snapshot = () => page.evaluate(() => ({
    key:document.querySelector('#cc-key').value, mine:document.querySelector('#cc-mine').value,
    score:document.querySelector('#cc-summary')?.textContent || '',
    wrong:[...document.querySelectorAll('#clock-numbers [aria-pressed=true]')].map(b => +b.value),
  }));
  let reply;
  page.on('dialog', dialog => {
    if (reply === undefined || dialog.type() !== 'confirm') errors.push('예상 밖의 확인창');
    const accept = reply;
    reply = undefined;
    return accept ? dialog.accept() : dialog.dismiss();
  });
  async function confirm(yes, action) {
    reply = yes;
    await Promise.all([page.waitForEvent('dialog'), action()]);
    assert.equal(reply, undefined);
  }
  async function enter(subject) {
    if (subject !== 'kor') {
      await confirm(true, () => click('#again'));
      await el('#subject').selectOption(subject);
    }
    await click('#paper-check');
    await key.waitFor();
    assert.deepEqual(await snapshot(), {key:'', mine:'', score:'', wrong:[]});
    assert.ok(await el('#cc-import').isVisible());
    for (const id of ['key','mine']) {
      const button = el('#cc-' + id + '-pad');
      assert.equal(await button.getAttribute('aria-haspopup'), 'dialog');
      assert.equal(await button.getAttribute('aria-label'), (id === 'key' ? '정답표' : '내 답안') + ' 번호별 입력');
    }
  }
  async function invalid(field, raw, reason) {
    const area = el('#cc-' + field);
    await area.fill(raw);
    const before = await snapshot();
    await click('#cc-' + field + '-pad');
    assert.equal(await el('#cp-dialog').count(), 0);
    assert.equal(await area.getAttribute('aria-invalid'), 'true');
    assert.ok(await area.evaluate(node => node === document.activeElement));
    assert.match(await el('#cc-error').innerText(), reason);
    assert.deepEqual(await snapshot(), before);
  }
  async function active(n) {
    const current = el('#cp-numbers button[aria-current=true]');
    assert.equal(await current.getAttribute('value'), String(n));
    assert.ok(await current.isVisible());
  }
  async function open(field, n) {
    await click('#cc-' + field + '-pad');
    await el('dialog#cp-dialog[open]').waitFor();
    await active(n);
    assert.equal(await el('#cp-blank').isVisible(), field === 'mine');
    assert.ok(await el('#cp-dialog').evaluate(d => d.scrollWidth <= d.clientWidth+1 &&
      document.documentElement.scrollWidth <= innerWidth+1));
  }
  async function commit(field, value) {
    const before = await snapshot();
    await click('#cp-apply');
    await closed();
    assert.ok(await el('#cc-' + field + '-pad:focus').count());
    assert.deepEqual(await snapshot(), value === undefined ? before : {...before, [field]:value, score:'', wrong:[]});
    if (value !== undefined) assert.ok(await el('#clock-sheet').isHidden());
  }
  async function grade(total, wrong, blanks=0) {
    await click('#cc-check');
    assert.equal(await el('#cc-summary strong').textContent(), total+'문항 중 '+(total-wrong.length)+'문항 정답');
    assert.deepEqual((await snapshot()).wrong, wrong);
    assert.deepEqual(await el('#cc-review tbody th').evaluateAll(nodes => nodes.map(n => +n.textContent)), wrong);
    if (wrong.length) assert.equal(await el('#cc-summary span').textContent(),
      '오답 '+(wrong.length-blanks)+'개 · 빈칸 '+blanks+'개');
  }

  try {
    await page.goto(target);
    await el('#start:enabled').waitFor();
    const initial = await page.evaluate(() => history.state);
    await enter('kor');
    const korean = '12345'.repeat(9);
    await mine.fill('2' + korean.slice(1,43));
    await invalid('key', '1,,3', /정답표.*(?:빈|쉼표|번호|문항)/);
    assert.ok(!assets.has('/intro/clock-pad.js'));

    // 연속 입력과 5개씩 묶은 입력 모두 44번부터 이어 쓴다.
    await key.fill(grouped(korean.slice(0,43)));
    await open('key',44);
    await choice(4);
    await active(45);
    assert.ok(await apply.isDisabled());
    await choice(5);
    assert.equal(await key.inputValue(), grouped(korean.slice(0,43)));
    await commit('key', grouped(korean));
    await open('mine',44);
    await choice(3);
    await active(45);
    await click('#cp-blank');
    const marked = '2' + korean.slice(1,43) + '30';
    await commit('mine', grouped(marked));
    await grade(45,[1,44,45],1);
    const original = await snapshot();

    // 나중에 고친 번호도 적용하기 전에는 채점표와 연습표에 반영하지 않는다.
    async function blank44() {
      await open('mine',1);
      await click('#cp-pages button[value="3"]');
      await active(31);
      await click('#cp-numbers button[value="44"]');
      await active(44);
      await click('#cp-blank');
      assert.deepEqual(await snapshot(), original);
    }
    await blank44();
    await confirm(false, () => page.keyboard.press('Escape'));
    assert.ok(await el('#cp-dialog').isVisible());
    await confirm(true, () => click('#cp-close'));
    await closed();
    assert.deepEqual(await snapshot(), original);
    await blank44();
    await commit('mine', grouped(marked.slice(0,43) + '00'));
    await grade(45,[1,44,45],2);
    await open('key',1);
    await choice(2);
    await commit('key', grouped('2' + korean.slice(1)));
    await grade(45,[44,45],2);

    await enter('tam1');
    const social = '24135'.repeat(5);
    await key.fill(social);
    await invalid('mine', '2\t4\t\t3', /내 답.*(?:빈|탭|번호|문항)/);
    await mine.fill('');
    await open('mine',1);
    const position = () => el('#cp-choices').boundingBox();
    const row = await position();
    for (const [i, answer] of [...social].entries()) {
      await active(i+1);
      if (i === 15) assert.deepEqual(await position(),row,'16번에서 선택지 위치가 바뀌었습니다.');
      assert.ok(await apply.isDisabled());
      await choice(answer);
    }
    await commit('mine', grouped(social));
    await grade(25,[]);
    // 아무 답도 바꾸지 않은 경우 연속으로 쓴 정답표의 공백과 채점 결과도 보존한다.
    await open('key',1);
    await commit('key');
    const complete = await snapshot();
    await open('mine',1);
    await choice(3);
    await el('#clock-review').evaluate(panel => { panel.open = false; });
    await closed();
    await click('#clock-review summary');
    assert.deepEqual(await snapshot(),complete);
    // 자동 완성 등으로 뒤의 정답표만 바뀐 경우 확인창의 오래된 답을 덮어쓰지 않는다.
    await open('mine',1);
    await choice(3);
    await key.evaluate(area => {
      area.value = [...area.value].join(' ');
      document.getElementById('cp-apply').click();
    });
    await closed();
    assert.deepEqual(await snapshot(), {...complete, key:[...social].join(' ')});

    await enter('math');
    const layout = el('#cc-layout');
    assert.equal(await layout.inputValue(), 'sample28');
    const sample = [...'12345'.repeat(4), '1', '0','7','24','999','102','602','105','208','335'];
    async function short(n, value) {
      await active(n);
      const field = el('#cp-short');
      await field.fill(value);
      assert.ok(await apply.isDisabled());
      if (n%2) await field.press('Enter');
      else await click('#cp-enter');
    }

    // 22번의 정답 0과 학생이 의도적으로 비운 문항을 구별한다.
    await key.fill(sample.slice(0,21).join(' '));
    await open('key',22);
    for (let n=22; n<=30; n++) await short(n, n === 23 ? '007' : sample[n-1]);
    await commit('key', sample.join(' '));
    await mine.fill(sample.slice(0,29).join(' '));
    await open('mine',30);
    await el('#cp-short').fill('1000');
    await click('#cp-enter');
    await active(30);
    assert.ok(await apply.isDisabled());
    assert.equal(await mine.inputValue(), sample.slice(0,29).join(' '));
    await short(30, sample[29]);
    await click('#cp-numbers button[value="22"]');
    await click('#cp-blank');
    const student = [...sample];
    student[21] = '-';
    await commit('mine', student.join(' '));
    await grade(30,[22],1);
    assert.deepEqual(await el('#cc-review tbody td').allTextContents(), ['빈칸','0']);

    // 다른 시험지로 바꾼 뒤 늦게 도착한 적용은 새 문항이나 기존 문자열을 건드리지 않는다.
    const old = await snapshot();
    await open('mine',1);
    await choice(4);
    const previous = await apply.elementHandle();
    await layout.evaluate(select => {
      select.value = 'alternate';
      select.dispatchEvent(new Event('change', {bubbles:true}));
    });
    await closed();
    await previous.evaluate(button => button.click());
    assert.deepEqual(await snapshot(), {...old, score:'', wrong:[]});
    await invalid('key', sample.join(' '), /정답표.*23번/);

    // 16~22번 단답에서 23~28번 선택지로, 다시 29~30번 단답으로 넘어간다.
    const other = [...'12345'.repeat(3), '0','217','218','219','220','221','222', ...'325413', '0','999'];
    await key.fill(other.join(' '));
    await mine.fill(other.slice(0,15).join(' '));
    await open('mine',16);
    for (let n=16; n<=22; n++) await short(n, other[n-1]);
    for (let n=23; n<=28; n++) {
      await active(n);
      assert.ok(await el('#cp-short').isHidden());
      await choice(other[n-1]);
    }
    await short(29,'0');
    await short(30,'999');
    await commit('mine', other.join(' '));
    await grade(30,[]);

    await open('mine',1);
    await choice(3);
    await page.evaluate(name => dispatchEvent(new Event(name)), touch ? 'md-user' : 'pagehide');
    await closed();
    assert.equal(await el('#cc-key,#cc-mine,#cc-summary,#cp-numbers').count(), 0);
    assert.equal(page.url(), target);
    assert.deepEqual(await page.evaluate(() => [window.used, history.state]), [[], initial]);
    assert.deepEqual(errors, []);
    assert.ok(assets.has('/intro/clock-pad.js') && assets.has('/intro/clock-pad.css'));
    assert.ok(!assets.has('/intro/clock-key.js'));
    console.log(engine, width, '번호별 답안 입력·보존·빈칸·단답형 두 배치·재채점·종료 통과');
  } finally { await ctx.close(); }
}

try {
  await Promise.all([verify(360), verify(1280)]);
} finally { await browser.close(); }
