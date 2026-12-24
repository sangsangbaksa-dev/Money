// 빠른 두 번 누름, 입력하던 글 보존, 챌린지 배지 날짜, 소개 페이지 소리 회귀 테스트
// 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-taps.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { localMode } = await import('./mobile.mjs');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
let failed = 0;
async function check(name, data, fn, setup) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx); await setup?.(ctx);
    await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); }, { seenWelcome: true, mig: 1, ...data });
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.open = async v => { await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *'); await p.nav(v); };
    p.nav = async v => { for (const h of ['home', v]) { await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.body.dataset.view === h, h); } };
    p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
    // 같은 자리를 0.15초 간격으로 두 번 눌러요 (다시 그려지면 그 자리의 새 단추를 누르게 돼요)
    p.dbl = async sel => { const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(150); await p.mouse.click(x, y); };
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await ctx.close(); }
}
const unit = (id, x = {}) => ({ id, t: id + '단원', done: null, st: 0, next: null, last: null, ...x });
const book = units => ({ syllabus: { books: [{ id: 'b', subj: '수학', name: '교재', units }] } });
const units = async p => (await p.ls('syllabus')).books[0].units;

await check('진도: 학습 완료를 두 번 눌러도 한 단원만', book([unit('a'), unit('b'), unit('c')]), async p => {
  await p.open('syllabus'); await p.dbl('[data-fin]');
  assert.equal((await units(p)).filter(u => u.done).length, 1);
  await p.waitForTimeout(450); await p.click('[data-fin]'); assert.equal((await units(p)).filter(u => u.done).length, 2, '정상 속도는 눌림');
  await p.focus('[data-fin]'); await p.keyboard.press('Enter'); assert.equal((await units(p)).filter(u => u.done).length, 3, '키보드는 바로 눌림');
});
const due = id => unit(id, { done: d(-3), next: d(0), last: d(-3) });
await check('진도: 복습 완료를 두 번 눌러도 한 번만', book([due('a'), due('b')]), async p => {
  await p.open('syllabus'); await p.dbl('[data-rev]');
  assert.deepEqual((await units(p)).map(u => u.st), [1, 0]);
});
await check('진도: 교재 더하기에 적던 글이 위 단추를 눌러도 남음', book([unit('a'), unit('b')]), async p => {
  await p.open('syllabus'); await p.selectOption('#ln-add [name=subj]', '영어'); await p.fill('#ln-add [name=name]', '단어장'); await p.fill('#ln-add [name=units]', '1과\n2과'); await p.fill('#ln-add [name=n]', '7');
  await p.click('[data-fin]'); await p.click('[data-open]');
  assert.deepEqual(await p.$$eval('#ln-add [name]', l => l.map(e => e.value)), ['영어', '단어장', '1과\n2과', '7']);
  await p.click('#ln-add button'); assert.equal(await p.inputValue('#ln-add [name=name]'), '', '더한 뒤에는 비움');
});
const cards = Array.from({ length: 6 }, (_, i) => ({ id: 'c' + i, deck: '', front: 'w' + i, back: '뜻' + i, due: d(0), ivl: 30, ease: 2.5, reps: 4, lapses: 0 }));
await check('퀴즈: 시작·다음을 두 번 눌러도 답으로 저장 안 됨', { cards: { cards } }, async p => {
  await p.open('cards'); await p.click('[data-ft=quiz]');
  // 둘째 누름이 첫 보기에 닿도록 시작 뒤 보기 자리를 두 번째로 눌러요
  const go = await p.locator('#fqgo').boundingBox(); await p.mouse.click(go.x + go.width / 2, go.y + go.height / 2); await p.waitForTimeout(150);
  await p.locator('[data-pick]').first().click();
  assert.equal(await p.locator('#fqnext').count(), 0); assert.deepEqual((await p.ls('cards')).cards, cards);
  await p.waitForTimeout(450); await p.click('[data-pick="0"]'); assert.equal(await p.locator('#fqnext').count(), 1, '정상 속도는 눌림');
  if (await p.locator('.fqres .no').count()) { // 틀렸을 때만 다음 단추로 넘어가요
    await p.waitForTimeout(450); await p.click('#fqnext');
    await p.locator('[data-pick]').first().click(); assert.equal(await p.locator('#fqnext').count(), 0);
  } else { await p.waitForFunction(() => !document.querySelector('#fqnext')); }
  await p.keyboard.press('2'); assert.equal(await p.locator('#fqnext').count(), 1, '키보드는 바로 눌림');
});
await check('과목 선택: 적던 학과·과목이 다른 탭에 다녀와도 남음', {}, async p => {
  await p.open('course'); await p.click('[data-seg=g] [data-v="2"]'); await p.fill('#cMajor', '의예과'); await p.fill('#cText', '대수, 화학'); await p.selectOption('#cPer', '5');
  await p.click('.cdet summary'); await p.check('.cdet input[value="기하"]');
  await p.nav('course'); await p.waitForSelector('#cText');
  assert.equal(await p.inputValue('#cMajor'), '의예과'); assert.equal(await p.inputValue('#cText'), '대수, 화학'); assert.equal(await p.inputValue('#cPer'), '5');
  assert.equal(await p.isChecked('.cdet input[value="기하"]'), true); assert.equal(await p.getAttribute('[data-seg=g] .on', 'data-v'), '2');
  assert.equal(await p.locator('.cplan').count(), 0, '만들기를 누르기 전에는 결과 없음');
});
const ROOM = `export const ready = () => true, why = () => '오류', cleanCode = v => String(v), cleanNick = v => String(v);
export const myRooms = async () => [{ id: 'r1', name: '방', code: 'ABCDEFGH', nick: '나', mine: true }, { id: 'r2', name: '둘', code: 'HGFEDCBA', nick: '나', mine: false }];
export const board = () => new Promise(r => { window.__board = () => r([{ me: true, nick: '나', today: 60, week: 120, badges: 0, mid: 1 }]); });
export const pushDays = async () => true, setBadges = async () => {}, createRoom = async () => 'x', joinRoom = async () => 'x', newCode = async () => {}, leave = async () => {}, setNick = async () => {}, kick = async () => {};`;
await check('스터디방: 순위가 오거나 단추를 눌러도 적던 값과 초점이 남음', {}, async p => {
  await p.open('room'); await p.waitForFunction(() => window.__board);
  await p.fill('#sr-new [name=name]', '독서실'); await p.fill('#sr-join [name=code]', 'AB12');
  const same = async () => { assert.equal(await p.inputValue('#sr-new [name=name]'), '독서실'); assert.equal(await p.inputValue('#sr-join [name=code]'), 'AB12'); };
  await p.evaluate(() => window.__board()); await p.waitForSelector('.sr-rank'); await same();
  assert.equal(await p.evaluate(() => document.activeElement.name), 'code');
  await p.click('[data-mode=week]'); await same(); assert.match(await p.locator('#sr-standing').innerText(), /이번 주/);
  await p.click('[data-room=r2]'); await same(); assert.equal(await p.locator('.sr-board h3').innerText(), '둘');
  await p.evaluate(() => window.__board()); await p.waitForSelector('.sr-rank'); await p.click('#sr-ref'); await same();
}, ctx => ctx.route(/\/js\/lib\/room\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: ROOM })));
await check('챌린지: 늦게 확인해도 배지 끝 날짜는 마지막 날', { 'st.chal': { id: 'z', start: d(-9), days: 7, min: 1, title: '7일' }, study: Array.from({ length: 7 }, (_, i) => ({ id: 's' + i, date: d(i - 9), subject: '수학', sec: 600 })) }, async p => {
  await p.open('challenge'); const b = (await p.ls('st.badges'))[0]; assert.equal(b.end, d(-3));
});
await check('소개 페이지: 빈도만 바뀌고 음량은 그대로, 콘솔 오류 없음', {}, async p => {
  await p.goto(base + 'intro.html'); await p.waitForSelector('[data-trial]');
  await p.click('#ambience summary');
  assert.deepEqual(await p.locator('#seg button').allInnerTexts(), ['드물게', '보통', '자주']);
  assert.equal(await p.getAttribute('#seg', 'aria-label'), '주변 소리 빈도');
  await p.locator('#ambient').click(); const got = [];
  for (const i of [0, 1, 2]) {
    await p.evaluate(() => { window.__noise = []; });
    await p.locator('#seg button').nth(i).click();
    const calls = await p.evaluate(() => window.__noise);
    got.push({ freq: calls.find(x => x[0] === 'freq')?.[1], gain: calls.find(x => x[0] === 'gain')?.[1] });
  }
  assert.ok(got[0].freq > got[1].freq && got[1].freq > got[2].freq, JSON.stringify(got));
  assert.ok(got[1].gain > 0); assert.deepEqual(got.map(g => g.gain), [got[1].gain, got[1].gain, got[1].gain]);
  await p.click('#ambient'); assert.equal(await p.getAttribute('#ambient', 'aria-pressed'), 'false');
}, ctx => ctx.route(/\/js\/lib\/noise\.js$/, r => r.fulfill({ contentType: 'application/javascript', body: `
  window.__noise = []; export const ac = () => ({}), DEFAULT_MASTER = .3;
  export const setFreq = v => window.__noise.push(['freq', v]), setMaster = v => window.__noise.push(['gain', v]);
  export const startNoise = () => {}, stopNoise = () => {}, previewSound = async () => {}, stopPreview = () => {};
  export const openingPages = async () => {}, stopOpening = () => {}, warmPages = () => {};
` })));
await browser.close(); srv.close();
if (failed) process.exit(1);
console.log('TAPS OK');
