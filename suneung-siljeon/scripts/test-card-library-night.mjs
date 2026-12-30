// 오래된 카드 탐색과 편집 중 검색. 합성 카드와 격리된 로컬 브라우저만 사용합니다.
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
    const pathname = new URL(req.url, 'http://local').pathname;
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const browser = await chromium.launch();
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 360, height: 800 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await localMode(ctx);
  const initial = {
    decks: [{ id: 'd1', name: '물리' }, { id: 'd2', name: '화학' }],
    cards: Array.from({ length: 201 }, (_, i) => ({
      id: 'c' + i, deck: 'd1', front: '개념 ' + i, back: i ? '설명 ' + i : '가속도', due: '2027-02-01', reps: 2, ivl: 6
    }))
  };
  await ctx.addInitScript(data => {
    if (localStorage.getItem('md.cards')) return;
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
    localStorage.setItem('md.cards', JSON.stringify(data));
  }, initial);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.goto(`http://127.0.0.1:${server.address().port}/#cards`);
  await p.click('[data-ft="manage"]');
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const visible = () => p.locator('.fclist [data-ed]').evaluateAll(els => els.map(el => el.dataset.ed));
  const seen = [];
  for (let i = 0; i < 5; i++) {
    await p.selectOption('#fcpage', String(i));
    seen.push(...await visible());
  }
  assert.deepEqual(seen, initial.cards.map(c => c.id).reverse());
  assert.ok(await p.isDisabled('[data-step="1"]'));
  await p.click('[data-step="-1"]');
  assert.equal(await p.inputValue('#fcpage'), '3');
  assert.ok(await p.evaluate(() => document.activeElement.id === 'fcpage'));
  await p.click('[data-step="1"]');
  assert.deepEqual(await visible(), ['c0']);
  await p.fill('#fcadd [name=front]', '추가 중');
  await p.fill('#fcfind', '가속도');
  await p.press('[data-ed="c0"]', 'Enter');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.keyboard.press('Tab');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=back]')));
  await p.press('[data-cx]', 'Enter');
  assert.ok(await p.evaluate(() => document.activeElement.dataset.ed === 'c0'));
  await p.click('[data-ed="c0"]');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.fill('[data-sv] [name=front]', '운동');
  await p.fill('[data-sv] [name=back]', '속력과 방향');
  await p.selectOption('[data-sv] select', 'd2');
  const editor = await p.locator('[data-sv]').elementHandle();
  assert.ok(await p.isHidden('#fcpinned'));
  await p.fill('#fcfind', '다른 단어');
  assert.equal(await p.textContent('#fccount'), '검색 결과 0장');
  assert.ok(await p.isVisible('#fcpinned'));
  assert.equal(await p.textContent('#fcpinned'), '수정 중인 카드');
  assert.match(await p.textContent('#fcmore'), /검색/);
  assert.ok(await p.isHidden('#fcpage'));
  await p.fill('#fcfind', '  설명 ');
  assert.equal(await p.textContent('#fccount'), '검색 결과 200장');
  assert.equal(await p.locator('#fcpage option').count(), 4);
  await p.fill('#fcfind', '');
  assert.equal(await p.inputValue('#fcpage'), '0');
  assert.ok(await p.isVisible('#fcpinned'));
  await p.selectOption('#fcpage', '4');
  assert.ok(await p.isHidden('#fcpinned'));
  assert.ok(await editor.evaluate(el => el === document.querySelector('[data-sv]')));
  assert.equal(await p.locator('[data-sv]').count(), 1);
  assert.equal(await p.inputValue('[data-sv] [name=front]'), '운동');
  assert.equal(await p.inputValue('[data-sv] [name=back]'), '속력과 방향');
  assert.equal(await p.inputValue('[data-sv] select'), 'd2');
  assert.deepEqual(await saved(), initial);
  await p.click('[data-sv] .pri');
  assert.ok(await p.evaluate(() => document.activeElement.dataset.ed === 'c0'));
  const edited = { ...initial.cards[0], front: '운동', back: '속력과 방향', deck: 'd2' };
  assert.deepEqual(await saved(), { ...initial, cards: [edited, ...initial.cards.slice(1)] });
  assert.equal(await p.inputValue('#fcadd [name=front]'), '추가 중');
  assert.equal(await p.inputValue('#fcpage'), '4');
  await p.click('[data-dk="d1"]');
  assert.equal(await p.inputValue('#fcpage'), '0');
  await p.click('[data-dk="d2"]');
  assert.deepEqual(await visible(), ['c0']);
  assert.ok(await p.isHidden('#fcpage'));
  await p.evaluate(() => {
    const cards = Array.from({ length: 2000 }, (_, i) => ({ id: 'm' + i, front: '질문 ' + i, back: '답 ' + i, deck: '' }));
    cards[0].front = '질문 **광합성**'.normalize('NFD');
    cards[0].back = '무엇인가?\n  직유법\t예시';
    cards[1].front = 'x**2 + y**2';
    localStorage.setItem('md.cards', JSON.stringify({ cards, decks: [{ id: 'empty', name: '새 단원' }] }));
  });
  await p.click('[data-dk=""]');
  const original = await saved();
  for (const term of ['질문 광합성', '광합성 무엇인가?', '무엇인가? 직유법', '직유법   예시', '**직유법**']) {
    await p.fill('#fcfind', term);
    assert.deepEqual(await visible(), ['m0'], term);
  }
  await p.fill('#fcfind', 'X**2 + Y**2');
  assert.deepEqual(await visible(), ['m1']);
  await p.fill('#fcfind', '');
  assert.deepEqual(await saved(), original);
  assert.equal(await p.locator('#fcpage option').count(), 40);
  await p.selectOption('#fcpage', '39');
  assert.equal(await p.textContent('#fcpage option:checked'), '1951~2000');
  assert.equal((await visible()).at(-1), 'm0');
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.press('#fcjump', 'Enter');
  assert.ok(await p.isVisible('#fcfind:focus'));
  await p.keyboard.press('Shift+Tab');
  assert.ok(await p.isVisible('#fcback:focus'));
  await p.keyboard.press('Enter');
  assert.ok(await p.isVisible('#fcadd [name=front]:focus'));
  assert.equal(await p.inputValue('#fcpage'), '39');
  await p.click('[data-ed="m0"]');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.click('[data-cx]');
  await p.click('[data-dk="empty"]');
  assert.equal(await p.textContent('#fcmore'), '아직 카드가 없습니다.');
  assert.equal(await p.locator('#fcjump,#fcback').count(), 0);
  assert.deepEqual(await visible(), []);
  console.log('  ok   카드 201장 전체 탐색, 검색·편집 초안과 복습 기록 보존, 2천 장과 빈 덱');

  const b = await ctx.newPage();
  b.on('pageerror', e => errors.push(e.message)); b.setDefaultTimeout(8000);
  const seed = { decks: initial.decks, cards: initial.cards.slice(0, 2) };
  await p.evaluate(data => localStorage.setItem('md.cards', JSON.stringify(data)), seed);
  await p.click('[data-dk=""]');
  await b.goto(p.url());
  await b.click('[data-ft="manage"]');
  const change = data => b.evaluate(x => localStorage.setItem('md.cards', JSON.stringify(x)), data);
  const refresh = () => p.evaluate(async () => (await import('/js/core/router.js')).render('cards'));
  const confirm = async page => {
    await page.click('.dlg [data-a="1"]');
    await page.waitForSelector('.dlg', { state: 'detached' });
  };
  const edit = '[data-ed="c0"]', save = '[data-sv] .pri', back = '[data-sv] [name=back]';
  await p.fill('#fcadd [name=front]', '추가 초안');
  await p.click(edit);
  await p.fill(back, '편집 초안');
  await b.click(edit);
  await b.fill('[data-sv] [name=front]', '다른 탭의 앞면');
  await b.click(save);
  const latest = await saved();
  assert.equal(latest.cards[0].front, '다른 탭의 앞면');
  await p.click(save);
  assert.deepEqual(await saved(), latest);
  assert.equal(await p.inputValue(back), '편집 초안');
  assert.equal(await p.inputValue('#fcadd [name=front]'), '추가 초안');
  await p.click('[data-cx]');
  await p.click(edit);
  await p.fill(back, '다시 쓴 뒷면');
  latest.cards[0].ivl = 30;
  await change(latest);
  await p.click(save);
  latest.cards[0].back = '다시 쓴 뒷면';
  assert.deepEqual(await saved(), latest);
  console.log('  ok   먼저 저장한 원문과 현재 초안 보호, 복습 간격만 바뀌면 최신 값 유지');

  await p.click('[data-del="c0"]');
  latest.cards[0].back = '삭제 확인 중 바뀐 문장';
  await change(latest); await confirm(p);
  assert.deepEqual(await saved(), latest);
  await p.click('[data-dk="d1"]');
  await p.click('#fcdeldeck');
  latest.cards[1] = { ...latest.cards[1], id: 'replaced' };
  await change(latest); await confirm(p);
  assert.deepEqual(await saved(), latest);
  await p.click('#fcdeldeck');
  await b.fill('#fcadd [name=front]', '새 카드');
  await b.fill('#fcadd [name=back]', '추가된 내용');
  await b.selectOption('#fcadd select', 'd1');
  await b.click('#fcadd button.pri');
  const bigger = await saved();
  assert.equal(bigger.cards.length, 3);
  await confirm(p);
  assert.deepEqual(await saved(), bigger);
  await p.click('#fcdeldeck');
  const elsewhere = { ...seed.cards[1], id: 'other', deck: 'd2' };
  bigger.cards.push(elsewhere);
  await change(bigger); await confirm(p);
  assert.deepEqual(await saved(), { decks: [seed.decks[1]], cards: [elsewhere] });
  console.log('  ok   카드 변경·덱 교체·추가 시 삭제 중단, 관련 없는 덱의 새 카드는 보존');

  await change(seed); await refresh();
  await p.click(edit);
  await p.fill('[data-sv] [name=front]', '수정한 앞면');
  await p.fill(back, '수정한 뒷면');
  await p.selectOption('[data-sv] select', 'd2');
  const checkDraft = async () => {
    assert.equal(await p.locator('[data-sv]').count(), 1);
    assert.equal(await p.inputValue('[data-sv] [name=front]'), '수정한 앞면');
    assert.equal(await p.inputValue(back), '수정한 뒷면');
    assert.equal(await p.inputValue('[data-sv] select'), 'd2');
  };
  await p.fill('#fcadd [name=front]', '추가한 앞면');
  await p.fill('#fcadd [name=back]', '추가한 뒷면');
  await p.click('#fcadd button.pri');
  await checkDraft();
  await p.click('[data-del="c1"]'); await confirm(p);
  await checkDraft();
  const remote = await saved();
  assert.deepEqual(remote.cards[0], seed.cards[0]);
  remote.cards[0].front = '외부 변경';
  await change(remote);
  await p.fill('#fcbulk textarea', '개념 A|가\n개념 B|나');
  await p.click('#fcbulk button');
  await checkDraft();
  const beforeSave = await saved();
  assert.equal(beforeSave.cards.length, 4);
  await p.click(save);
  assert.deepEqual(await saved(), beforeSave, '카드 추가 후에도 편집을 시작한 시점과 비교합니다.');
  await checkDraft();
  await p.click('[data-cx]');
  console.log('  ok   다른 카드 추가·삭제·일괄 추가 중 편집 초안 유지, 화면 갱신 전의 변경 보호');

  await change(seed); await refresh();
  await p.click(edit); await p.selectOption('[data-sv] select', 'd2');
  const oneDeck = { ...seed, decks: [seed.decks[0]] };
  await change(oneDeck); await p.click(save);
  assert.deepEqual(await saved(), oneDeck);
  assert.equal(await p.inputValue('[data-sv] select'), 'd2');
  await p.click('[data-cx]');
  await p.fill('#fcadd [name=front]', '앞면 초안');
  await p.fill('#fcadd [name=back]', '뒷면 초안');
  await p.fill('#fcbulk textarea', '영역|범위');
  await p.click(edit); await p.fill(back, '이전 계정 편집');
  const cleared = async () => {
    await p.waitForSelector('#fc-account-changed');
    assert.equal(await p.locator('#app textarea, #app .fcdeck, .fclist, .dlg, #fcflip, .fcprev').count(), 0);
    assert.doesNotMatch(await p.textContent('#app'), /물리|이전 계정 편집|가속도|이전 자료/);
    assert.deepEqual(await saved(), oneDeck);
  };
  const reopen = async () => {
    await p.click('#fc-reload');
    await p.click('[data-ft="manage"]');
  };
  await p.evaluate(() => {
    const forms = [...document.querySelectorAll('#fcadd, #fcbulk, [data-sv]')];
    window.tryOldForms = () => forms.forEach(f => f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  });
  await p.click('#fcnew'); await p.fill('.dlg input', '이전 자료');
  await b.evaluate(() => localStorage.setItem('md.owner', 'synthetic-2'));
  await cleared();
  await p.evaluate(() => window.tryOldForms());
  assert.deepEqual(await saved(), oneDeck);
  await reopen();
  assert.equal(await p.inputValue('#fcadd [name=front]'), '');
  assert.equal(await p.inputValue('#fcbulk textarea'), '');
  await p.click('[data-del="c0"]');
  await p.evaluate(() => dispatchEvent(new Event('md-user')));
  await cleared(); await reopen();
  await p.click('[data-dk="d1"]'); await p.click('#fcdeldeck');
  await b.evaluate(() => localStorage.setItem('md.owner', 'synthetic-3'));
  await cleared(); await reopen();
  await p.evaluate(async () => {
    localStorage.setItem('md.fcDraft', JSON.stringify('이전 자료'));
    const { fc } = await import('/js/views/cards.js');
    fc.ai = [{ front: '이전 자료', back: '이전 답' }];
  });
  await p.click('[data-ft="ai"]');
  assert.equal(await p.inputValue('#fctext'), '이전 자료');
  assert.equal(await p.locator('.fcprev').count(), 1);
  await p.evaluate(() => dispatchEvent(new Event('md-wipe')));
  await cleared();
  assert.deepEqual(errors, []);
  console.log('  ok   이동 대상 삭제, 계정 변경 후 이전 화면·대화상자·실전쌤 초안 제거 및 쓰기 차단');
} finally {
  await browser.close();
  server.close();
}
