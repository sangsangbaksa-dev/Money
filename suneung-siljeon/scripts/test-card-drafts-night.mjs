// 덱 전환·입력 중인 카드·복습 초점을 독립 브라우저와 합성 자료로 확인합니다.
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
const browser = await chromium.launch();
const errors = [];
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const open = async (width, height, touch) => {
    const ctx = await browser.newContext({
      viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', serviceWorkers: 'block'
    });
    await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await localMode(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem('md.seenWelcome', 'true');
      localStorage.setItem('md.mig', '1');
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '#cards');
    await p.waitForSelector('#fcnew');
    return p;
  };
  const deckData = (n, long = false) => ({
    decks: Array.from({ length: n }, (_, i) => ({ id: 'd' + i, name: long ? '대기와 해양의 상호 작용 ' + i : '단원 ' + i })),
    cards: Array.from({ length: 4 }, (_, i) => ({
      id: 'c' + i, front: '질문 ' + i, back: '답 ' + i, deck: n ? 'd0' : '', due: '2024-06-01', reps: 2, ivl: 3
    }))
  });
  const render = (page, data) => page.evaluate(async d => {
    if (d) localStorage.setItem('md.cards', JSON.stringify(d));
    (await import('/js/core/router.js')).render('cards');
  }, data);
  const hasFocus = (page, selector) => page.evaluate(s => document.activeElement.matches(s), selector);
  for (const [width, height, touch] of [[320, 568, true], [640, 450, false], [1280, 900, false]]) {
    const p = await open(width, height, touch);
    for (const [n, long] of [[0, false], [1, true], [2, false], [3, false], [50, true]]) {
      const data = deckData(n, long), compact = n >= 3 || long;
      await render(p, data);
      assert.equal(await p.isVisible('#fcdecksel'), compact);
      assert.equal(await p.textContent('[data-ft="study"]'), '오늘 복습');
      assert.equal(await p.isVisible('#fcflip .fckey'), !touch);
      if (compact) {
        assert.equal(await p.locator('#fcdecksel option').count(), n + 1);
        assert.ok(await p.evaluate(() => {
          const rect = s => document.querySelector(s).getBoundingClientRect();
          return rect('#fcdecksel').bottom > rect('#fcnew').top && rect('#fcdecksel').right <= rect('#fcnew').left;
        }));
        await p.selectOption('#fcdecksel', 'd0');
        assert.equal(await p.textContent('#fcdecksel option:checked'), data.decks[0].name);
        assert.ok(await hasFocus(p, '#fcdecksel'));
        await p.selectOption('#fcdecksel', '');
      } else if (n) {
        await p.click('[data-dk="d0"]');
        assert.ok(await hasFocus(p, '[data-dk="d0"]'));
        await p.click('[data-dk=""]');
      }
      await p.focus('#fcflip');
      await p.keyboard.press('Space');
      assert.ok(await hasFocus(p, '#fcflip'));
      assert.equal(await p.isVisible('.fcbtns + .fckey'), !touch);
      const metrics = await p.evaluate(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect();
        return { answer: rect('.fca').top, buttons: rect('.fcbtns').bottom, limit: rect('#tabs').top || innerHeight,
          overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert.ok(metrics.answer >= 0 && metrics.buttons <= metrics.limit + 1 && metrics.overflow <= 0,
        JSON.stringify({ width, height, n, ...metrics }));
      await p.keyboard.press('Tab');
      assert.ok(await hasFocus(p, '[data-g="0"]'));
      await p.keyboard.press('3');
      assert.ok(await hasFocus(p, '#fcflip'));
      assert.equal(await p.textContent('.fcq'), '질문 1');
    }
    const data = deckData(7);
    data.cards[0].back = '광합성의 원리 '.repeat(48);
    await render(p, data);
    await p.click('#fcflip');
    assert.ok(await p.evaluate(() => {
      const top = document.querySelector('.fca').getBoundingClientRect().top;
      return top >= 0 && top < innerHeight - 40;
    }), '긴 답은 처음부터 보입니다.');
    const library = deckData(2);
    library.cards = Array.from({ length: 51 }, (_, i) => ({ ...library.cards[0], id: 'q' + i, front: '문항 ' + i }));
    await render(p, library);
    await p.click('[data-ft="manage"]');
    await p.click('[data-dk="d0"]');
    const activate = selector => touch ? p.tap(selector) : p.press(selector, 'Enter');
    const inView = selector => p.evaluate(s => {
      const box = document.querySelector(s).getBoundingClientRect();
      const limit = document.querySelector('#tabs').getBoundingClientRect().top || innerHeight;
      return box.top >= 0 && box.bottom <= limit && document.documentElement.scrollWidth <= innerWidth;
    }, selector);
    const draft = '앞 | 뒤\n'.repeat(200);
    await p.fill('#fcadd [name=front]', '작성 중');
    await p.fill('#fcbulk textarea', draft);
    await p.selectOption('#fcbulk select', 'd1');
    assert.equal(await p.textContent('#fcjump'), '카드 찾기');
    await activate('#fcjump');
    assert.ok(await hasFocus(p, '#fcfind'));
    if (touch) await p.setViewportSize({ width, height: height - 248 });
    await p.fill('#fcfind', '문항 50');
    assert.ok(await inView('#fcfind') && await inView('.fclist li'), '검색 칸과 첫 결과 노출');
    if (touch) await p.setViewportSize({ width, height });
    await activate('#fcback');
    assert.ok(await hasFocus(p, '#fcadd [name=front]') && await inView('#fcadd [name=front]'));
    assert.equal(await p.inputValue('#fcadd [name=front]'), '작성 중');
    assert.equal(await p.inputValue('#fcbulk textarea'), draft);
    assert.equal(await p.inputValue('#fcbulk select'), 'd1');
    assert.equal(await p.inputValue('#fcfind'), '문항 50');
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.cards'))), library);

    await p.context().setOffline(true);
    await p.waitForSelector('body.offline');
    const clearance = selector => p.evaluate(s => {
      const tabs = document.querySelector('#tabs'), nav = tabs.getBoundingClientRect().top;
      const top = nav ? nav + parseFloat(getComputedStyle(tabs, '::before').top) : innerHeight;
      return top - document.querySelector(s).getBoundingClientRect().bottom;
    }, selector);
    await p.click('[data-ft="study"]');
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await p.press('#fcflip', 'Space');
    const gradeGap = await clearance('.fcbtns');
    assert.ok(gradeGap >= 9, '채점 간격이 오프라인 안내에 가려지지 않습니다.');
    await p.click('[data-ft="manage"]');
    await p.fill('#fcbulk textarea', '누락\n' + '가'.repeat(201) + '|뒤');
    await p.locator('#fcbulk button').evaluate(button => {
      // 자동 클릭이 화면 중앙으로 재배치되지 않게 하단에서 키보드로 제출합니다.
      button.focus({ preventScroll: true });
      const bottom = document.querySelector('#tabs').getBoundingClientRect().top || innerHeight;
      window.scrollBy({ top: button.getBoundingClientRect().bottom - bottom + 50, behavior: 'instant' });
    });
    await p.keyboard.press('Enter');
    assert.match(await p.textContent('#fcbulk-result'), /구분자/);
    const resultGap = await clearance('#fcbulk-result');
    assert.ok(resultGap >= 9, '일괄 추가 결과와 오프라인 안내 사이에 여백이 있습니다.');
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.cards'))), library);
    await p.context().close();
    console.log(`  ok   ${width}×${height} 덱 0/1/2/3/50개, 긴 답, 검색·추가 이동과 초점, 오프라인 채점·결과 여백 ${Math.round(gradeGap)}/${Math.round(resultGap)}px`);
  }

  const p = await open(360, 760, true);
  const seed = deckData(2);
  await render(p, seed);
  const add = '#fcadd [name=front]', bulk = '#fcbulk textarea', edit = '[data-sv] [name=front]';
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const targets = async deck => {
    for (const form of ['#fcadd', '#fcbulk']) assert.equal(await p.inputValue(form + ' select'), deck);
  };
  await p.click('[data-ft="manage"]');
  await p.click('[data-dk="d0"]');
  await targets('d0');
  await p.fill(add, '원래 앞면'); await p.fill('#fcadd [name=back]', '원래 뒷면');
  await p.fill(bulk, '두 번째|내용');
  assert.equal(await p.textContent('#fcjump'), '목록 보기');
  await p.press('#fcjump', 'Enter');
  assert.ok(await hasFocus(p, '#fccount'));
  await p.press('#fcback', 'Enter');
  assert.ok(await hasFocus(p, add));
  await p.click('[data-ed="c0"]');
  await p.fill(edit, '수정 중');
  await p.click('[data-dk="d0"]'); await p.click('[data-ft="manage"]');
  await p.click('[data-dk="d1"]');
  await targets('d0');
  assert.ok(await p.isVisible('#fcpinned'));
  assert.equal(await p.textContent('#fccount'), '카드 0장');
  assert.equal(await p.inputValue(edit), '수정 중');
  await p.click('[data-ft="study"]'); await render(p); await p.click('[data-ft="manage"]');
  assert.equal(await p.inputValue(edit), '수정 중');
  assert.equal(await p.inputValue(add), '원래 앞면');
  assert.equal(await p.inputValue(bulk), '두 번째|내용');
  await targets('d0');
  await p.click('#fcadd .pri'); await p.click('#fcbulk button');
  assert.deepEqual((await saved()).cards.slice(-2).map(c => c.deck), ['d0', 'd0']);
  await targets('d1');
  await p.click('[data-dk="d0"]');
  assert.ok(await p.isHidden('#fcpinned'));
  await p.click('[data-ed="c1"]'); await p.click('.dlg [data-a="0"]');
  assert.equal(await p.inputValue(edit), '수정 중');
  await p.click('[data-ed="c1"]'); await p.click('.dlg [data-a="1"]');
  assert.equal(await p.inputValue(edit), '질문 1');
  await p.click('[data-ed="c2"]');
  assert.equal(await p.locator('.dlg').count(), 0);
  await p.selectOption('[data-sv] select', 'd1');
  await p.click('[data-ed="c1"]'); await p.keyboard.press('Escape');
  assert.equal(await p.inputValue('[data-sv] select'), 'd1');
  await p.click('#fcnew'); await p.fill('.dlg input', '새 단원'); await p.click('.dlg .pri');
  assert.equal(await p.textContent('#fcdecksel option:checked'), '새 단원');
  assert.equal(await p.inputValue('[data-sv] select'), 'd1');
  await p.click('[data-cx]');
  assert.deepEqual((await saved()).cards.slice(0, 4), seed.cards);
  console.log('  ok   덱·탭·카드 전환과 새 덱 만들기, 작성 중인 폼의 저장 대상 및 편집 보호');

  await p.selectOption('#fcdecksel', 'd1');
  await p.fill(add, '남은 초안'); await p.fill('#fcadd [name=back]', '지워진 덱');
  const removed = await saved();
  removed.decks = removed.decks.filter(d => d.id !== 'd1');
  await render(p, removed);
  await p.click('#fcadd .pri');
  assert.deepEqual(await saved(), removed);
  assert.equal(await p.inputValue(add), '남은 초안');
  await p.selectOption('#fcadd select', 'd0'); await p.click('#fcadd .pri');
  assert.equal((await saved()).cards.at(-1).deck, 'd0');
  await p.fill(bulk, '비공개|임시 입력');
  await p.click('[data-ft="study"]');
  await p.evaluate(() => dispatchEvent(new Event('md-user')));
  await p.waitForSelector('#fc-account-changed');
  await render(p, seed);
  await p.click('[data-ft="manage"]');
  assert.equal(await p.inputValue(bulk), '');
  assert.deepEqual(errors, []);
  console.log('  ok   삭제된 덱으로 저장 차단, 계정 전환 시 숨겨진 초안도 비움');
} finally {
  await browser.close();
  server.close();
}
