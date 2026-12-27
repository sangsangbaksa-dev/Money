// 같은 탭의 앱 내 이동과 계정 전환을 구분합니다. 합성 입력은 저장하거나 출력하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const name = new URL(req.url, 'http://local').pathname;
    const file = path.join(root, name === '/' ? 'index.html' : name);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});

const day = '2026-12-28', prefix = '임시검사_', errors = [];
const data = n => ({
  decks: [{ id: 'e', name: '영어' }, { id: 'k', name: '국어' }],
  cards: Array.from({ length: n }, (_, i) => ({
    id: 'c' + i, front: '문제 ' + i, back: '뜻 ' + i, deck: 'e', due: day, reps: 0, lapses: 0
  }))
});
const browser = await chromium.launch();
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, hasTouch: true,
    timezoneId: 'Asia/Seoul', serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  await localMode(ctx);
  await ctx.addInitScript(({ initial, day }) => {
    if (localStorage.getItem('md.cards')) return;
    for (const [key, value] of Object.entries({ seenWelcome: true, mig: 1, cards: initial, cardNew: 10,
      cardQuiz: { days: { [day]: 2 } } })) localStorage.setItem('md.' + key, JSON.stringify(value));
  }, { initial: data(12), day });
  const p = await ctx.newPage(), peer = await ctx.newPage();
  for (const page of [p, peer]) {
    page.setDefaultTimeout(10000);
    page.on('pageerror', () => errors.push('pageerror'));
    page.on('console', m => { if (m.text().includes(prefix)) errors.push('console'); });
    await page.clock.setFixedTime(new Date(day + 'T12:00:00+09:00'));
    await page.goto(url + '#cards'); await page.waitForSelector('#fcnew');
  }
  const entry = '.fcentry [data-go="cards"]', manage = '[data-ft="manage"]';
  const front = '#fcadd [name=front]', back = '#fcadd [name=back]', bulk = '#fcbulk textarea';
  const edit = '.fcedit [name=back]', select = '.fcedit select';
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const change = async d => {
    await peer.evaluate(v => localStorage.setItem('md.cards', v), JSON.stringify(d));
    await p.waitForFunction(v => localStorage.getItem('md.cards') === v, JSON.stringify(d));
  };
  const leave = async (destination = 'study') => {
    await p.click(`#tabs a[data-go="${destination}"]`);
    await p.waitForSelector(`body[data-view="${destination}"]`);
    assert.ok(await p.evaluate(marker => ![...Object.values(localStorage), ...Object.values(sessionStorage),
      location.href, JSON.stringify(history.state), document.body.innerText].some(v => String(v).includes(marker)), prefix));
  };
  const hint = async expected => {
    await p.waitForSelector(entry);
    assert.equal(await p.isVisible('#fcresume'), expected);
    if (expected) assert.equal(await p.textContent(entry + ' span'), '작성하던 카드 이어 쓰기');
  };
  const enter = async resume => {
    await p.click(entry); await p.waitForSelector(manage);
    if (resume) assert.equal(await p.getAttribute(manage, 'aria-pressed'), 'true');
    else await p.click(manage);
  };
  const focused = selector => p.waitForFunction(s => {
    const field = document.querySelector(s), r = field?.getBoundingClientRect();
    const limit = document.querySelector('#tabs').getBoundingClientRect().top || innerHeight;
    return field === document.activeElement && r.top >= 0 && r.bottom <= limit;
  }, selector);
  const empty = async () => {
    for (const field of [front, back, bulk]) assert.ok(!(await p.inputValue(field)));
    assert.equal(await p.locator('.fcedit').count(), 0);
  };
  const write = async () => {
    await p.click('[data-dk="e"]');
    await p.fill(front, prefix + '질문'); await p.fill(back, prefix + '정답');
    await p.selectOption('#fcadd select', 'k');
    await p.fill(bulk, prefix + '일괄\t정답\n두 번째 줄'); await p.selectOption('#fcbulk select', 'e');
    await p.click('[data-ed="c0"]');
    await p.fill(edit, prefix + '수정'); await p.selectOption(select, 'k');
  };
  const intact = async () => {
    assert.equal(await p.getAttribute('[data-dk="e"]', 'aria-pressed'), 'true');
    for (const [field, text] of [[front, '질문'], [back, '정답'], [bulk, '일괄\t정답\n두 번째 줄'], [edit, '수정']]) {
      assert.ok(await p.inputValue(field) === prefix + text, field);
    }
    assert.equal(await p.inputValue('#fcadd select'), 'k');
    assert.equal(await p.inputValue('#fcbulk select'), 'e');
    assert.equal(await p.inputValue(select), 'k');
  };

  for (const n of [0, 2000, 12]) {
    await change(data(n));
    const result = await p.evaluate(async () => {
      const { store } = await import('/js/core/store.js'), { cardEntry } = await import('/js/views/cards.js');
      const get = store.get, count = { cards: 0, cardNew: 0 };
      store.get = (key, d) => { if (Object.hasOwn(count, key)) count[key]++; return get(key, d); };
      try { return { html: cardEntry(), count }; } finally { store.get = get; }
    });
    assert.deepEqual(result.count, { cards: 1, cardNew: 1 });
    const text = n ? `전체 ${n}장 · 오늘 복습 2회` : '단어와 개념을 카드로 만들기';
    assert.equal(result.html, `<b>암기 카드 · 오늘 ${n ? 10 : 0}장</b><span>${text}</span>`);
  }
  const multiline = data(12);
  multiline.cards[0].back = '첫 줄\r\n둘째 줄';
  multiline.cards[1].front = '\n첫 줄이 빈 카드';
  await change(multiline); await leave(); await hint(false); await enter(false);
  for (const id of ['c0', 'c1', 'c2']) {
    await p.click(`[data-ed="${id}"]`); await leave(); await hint(false); await enter(false); await empty();
  }
  assert.deepEqual(await saved(), multiline);
  await change(data(12)); await leave(); await enter(false);
  console.log('  ok   0·12·2천 장의 단일 조회, 빈 폼과 줄바꿈이 있는 미수정 카드의 원문 유지');

  await write();
  for (const dest of ['study', 'home', 'notes']) {
    if (dest === 'home') await p.click('[data-ft="study"]');
    await leave(dest);
    if (dest !== 'study') await leave();
    await hint(true); await enter(true); await focused(edit); await intact();
  }
  await peer.click('#tabs [data-go="study"]');
  assert.equal(await peer.locator('#fcresume').count(), 0);
  await peer.click(entry); await peer.click(manage);
  assert.ok(await peer.evaluate(m => !Array.from(document.querySelectorAll('textarea')).some(t => t.value.includes(m)), prefix));
  assert.deepEqual(await saved(), data(12));
  console.log('  ok   공부·홈·오답노트 이동, 숨긴 초안과 덱 복귀, 저장소·주소·다른 탭에 미노출');

  await p.fill(front, ''); await p.fill(back, ''); await p.fill(bulk, '');
  await p.click('[data-cx]'); await leave(); await hint(false); await enter(false); await empty();
  await p.click('[data-ed="c0"]'); await p.selectOption(select, 'k');
  await leave(); await hint(true); await enter(true); await focused(select);
  assert.equal(await p.inputValue(select), 'k');
  await p.click('.fcedit .pri'); await leave(); await hint(false); await enter(false); await empty();
  assert.equal((await saved()).cards[0].deck, 'k');
  await p.fill(front, '저장할 앞면'); await p.fill(back, '저장할 뒷면'); await p.click('#fcadd .pri');
  await p.fill(bulk, '추가 질문|추가 답'); await p.click('#fcbulk button');
  await leave(); await hint(false); await enter(false); await empty();
  assert.equal((await saved()).cards.length, 14);
  console.log('  ok   비우기·취소·단건과 일괄 저장 후 재등장 방지, 덱만 수정한 상태 복귀');

  await p.setViewportSize({ width: 320, height: 568 });
  await leave(); await change(data(50)); await enter(false);
  for (const field of [front, back, bulk, edit]) {
    if (field === edit) await p.click('[data-ed="c0"]');
    await p.fill(field, prefix + '이어쓰기');
    await leave(); await hint(true); await enter(true); await focused(field);
    // 동기화로 같은 화면을 다시 그릴 때는 입력 칸으로 다시 이동하지 않습니다.
    await p.evaluate(async () => {
      document.activeElement.blur();
      (await import('/js/core/router.js')).render('cards');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.ok(await p.evaluate(() => scrollY === 0 && !document.activeElement.matches('textarea,select')));
    assert.ok(await p.inputValue(field) === prefix + '이어쓰기');
    if (field === edit) await p.click('[data-cx]');
    else await p.fill(field, '');
    await leave(); await hint(false); await enter(false); await empty();
  }
  console.log('  ok   320px에서 단건 양면·일괄·50번째 카드의 수정한 칸으로 복귀, 동기화에는 자동 이동 없음');

  await p.setViewportSize({ width: 1280, height: 900 });
  await change(data(12)); await leave(); await enter(false); await write(); await leave();
  const updated = data(12);
  updated.cards[0].back = '다른 탭에서 수정한 답';
  updated.decks.pop();
  await change(updated); await enter(true); await intact();
  assert.equal(await p.textContent('#fcadd select option:checked'), '덱 다시 선택');
  await p.click('#fcadd .pri'); await p.click('.fcedit .pri');
  assert.deepEqual(await saved(), updated); await intact();
  console.log('  ok   이동 중 다른 탭에서 고친 원문과 사라진 덱에 저장 차단');

  await change(data(12));
  for (const event of ['md-user', 'md-wipe', 'owner', 'anonymous', 'reload']) {
    if (event !== 'md-user') await write();
    await leave(); await hint(true);
    if (event === 'reload') await p.reload();
    else if (event === 'owner' || event === 'anonymous') {
      await peer.evaluate(login => login ? localStorage.setItem('md.owner', JSON.stringify('synthetic')) :
        localStorage.removeItem('md.owner'), event === 'owner');
    } else await p.evaluate(name => dispatchEvent(new Event(name)), event);
    await p.waitForSelector('#fcresume', { state: 'detached' });
    await hint(false); await enter(false); await empty();
  }
  await write(); await leave(); await hint(true);
  await p.evaluate(async () => {
    (await import('/js/core/router.js')).render('cards');
    dispatchEvent(new Event('md-user'));
    await new Promise(resolve => requestAnimationFrame(resolve));
  });
  await p.waitForSelector('#fc-account-changed');
  assert.ok(await p.evaluate(() => !document.activeElement.matches('textarea,select')));
  await leave(); await hint(false); await enter(false); await empty();
  assert.deepEqual(errors, []);
  assert.deepEqual(await saved(), data(12));
  console.log('  ok   로그인·초기화·다른 탭의 소유자 전환·익명 전환·새로고침 후 초안 제거');
} finally {
  await browser.close();
  server.close();
}
