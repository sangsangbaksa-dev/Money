// 학습 도구 회귀 테스트: 오답 복습 날짜, 오답 정리 수, 백지 복습 묶음, 뽀모도로 이중 기록, 계획표 저장
// 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-studytools.mjs`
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
async function check(name, data, fn) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
    await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); }, { seenWelcome: true, mig: 1, ...data });
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message));
    // CI의 병렬 브라우저 준비는 느릴 수 있으므로 최초 앱 진입에만 별도 시간을 허용합니다. 실제 조작 검사는 3초 그대로.
    await p.goto(base + '#home', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await p.waitForSelector('body[data-view] #app > *', { timeout: 10000 });
    p.nav = async v => { for (const h of ['home', v]) { await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.body.dataset.view === h, h); } };
    p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
    p.put = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('md.' + k, JSON.stringify(v)), [k, v]);
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await ctx.close(); }
}
const rec = { id: 'r1', date: d(-20), at: 1, type: 'suneung', title: '국어 실전', subject: '국어', score: 90, max: 100, right: 43, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4000 };
// 복습 날짜는 오답노트 하나예요. 예전 복습 큐(st.review)는 읽기만 해요
const answer = async p => { await p.nav('notes'); await p.click('[data-id="r1:7"] [data-try="4"]'); };
await check('오답노트: 한 번 맞히면 다음 복습일에 한 번 더 맞혀야 해결', { records: [rec] }, async p => {
  await answer(p); let n = (await p.ls('notes'))['r1:7']; assert.equal(n.status, undefined); assert.equal(n.due, d(1));
  await p.waitForSelector('[data-id="r1:7"]', { state: 'detached' }); assert.equal((await p.ls('st.reviewLog')).length, 1);
  // 복습일 전에 또 맞혀도 해결이 아니에요
  await p.click('[data-st=open]'); await p.click('[data-id="r1:7"] [data-try="4"]'); n = (await p.ls('notes'))['r1:7']; assert.equal(n.status, undefined); assert.equal(n.due, d(1));
  // 하루가 지난 것처럼: 첫 채점은 어제, 복습일은 오늘
  await p.put('notes', { 'r1:7': { ...n, due: d(0) } }); await p.put('st.reviewLog', [{ d: d(-1), ok: true, id: 'r1:7' }]);
  await p.nav('home'); await p.nav('notes'); await p.click('[data-st=due]'); await p.click('[data-id="r1:7"] [data-try="4"]');
  assert.equal((await p.ls('notes'))['r1:7'].status, 'done');
});
await check('오답노트: 큐를 졸업했거나 미룬 문항은 밀린 것으로 나오지 않음', { records: [{ ...rec, wrong: [7, 8, 9].map(q => ({ q, a: '2', k: '4' })) }], 'st.review': { 'r1:7': { s: 4, next: d(-1), n: 4, last: d(-15) }, 'r1:8': { s: 2, next: d(5), n: 2, last: d(-2), v: 2 } } }, async p => {
  await p.evaluate(() => { location.hash = 'st-wrongq'; }); await p.waitForFunction(() => document.body.dataset.view === 'notes');
  assert.deepEqual(await p.locator('.nlist .note').evaluateAll(l => l.map(x => x.dataset.id)), ['r1:9']);
  assert.match(await p.locator('[data-st=done]').innerText(), /1/);
  const sum = await p.evaluate(async () => (await import('/js/domain/model.js')).wrongSummary()); assert.deepEqual([sum.done, sum.open, sum.due], [1, 2, 1]);
  assert.equal(await p.ls('notes'), null); assert.equal(Object.keys(await p.ls('st.review')).length, 2);
  // 되돌리면 오답노트 일정을 따라요
  await p.click('[data-st=done]'); await p.click('details.more > summary'); await p.click('[data-toggle]');
  assert.equal((await p.ls('notes'))['r1:7'].status, 'open'); assert.match(await p.locator('[data-st=done]').innerText(), /0/);
});
await check('주간 리포트: 버튼으로 해결하면 세고, 되돌리면 뺌', { records: [rec], noteF: { st: 'open' } }, async p => {
  const count = async () => { await p.nav('st-report'); if (!await p.locator('.st-rnote').count()) return '0'; return (await p.locator('.st-rnote b').innerText()).replace(/\s+/g, '').split('개')[0]; };
  await p.nav('notes'); await p.click('details.more > summary'); await p.click('[data-toggle]'); assert.equal(await count(), '1');
  await p.nav('notes'); await p.click('[data-st=done]'); await p.click('details.more > summary'); await p.click('[data-toggle]'); assert.equal(await count(), '0');
  await p.put('notes', { 'r1:7': { status: 'open', solved: d(0) } }); assert.equal(await count(), '0'); // 예전에 남은 표시
});
await check('백지 복습: 과목이 다르면 같은 주제 이름도 따로', { blank: [{ id: 'a', d: d(-2), subj: '수학', topic: '1단원', score: 30 }, { id: 'b', d: d(-1), subj: '영어', topic: '1단원', score: 40 }] }, async p => {
  await p.nav('st-blank'); const t = await p.locator('section.card:has(h3:text("다시 써 볼 주제")) li').allInnerTexts();
  assert.equal(t.length, 2, t.join());
});
const two = { ...rec, id: 'm1', subject: '수학', title: '수학 실전', total: 30, wrong: [{ q: 7, a: '2', k: '4' }, { q: 22, a: '12', k: '15' }] };
await check('오답노트: 한 문항을 맞혀도 다른 문항에 적던 답이 남고, 사진은 키보드로 고름', { records: [two] }, async p => {
  await p.nav('notes'); await p.fill('[data-id="m1:22"] [name=ans]', '1'); await p.click('[data-id="m1:7"] [data-try="4"]');
  await p.waitForFunction(() => !document.querySelector('[data-id="m1:7"]')); assert.equal(await p.inputValue('[data-id="m1:22"] [name=ans]'), '1');
  // 파일 창이 열린 칸은 닫히기 전까지 다시 열리지 않아서, 두 번째 글쇠는 화면을 새로 그린 뒤에 눌러요.
  // 창을 기다리는 준비(브라우저에 알리기)가 끝나기 전에 글쇠가 먼저 가면 창을 놓치므로, 먼저 기다리기 시작하고 초점을 확인한 다음 눌러요
  const pick = '[data-id="m1:22"] label.file';
  for (const key of ['Enter', 'Space']) {
    await p.nav('notes'); if (!await p.locator('[data-id="m1:22"] details.more[open]').count()) await p.click('[data-id="m1:22"] details.more > summary'); const opened = p.waitForEvent('filechooser'); opened.catch(() => {});
    await p.focus(pick); assert.ok(await p.evaluate(s => document.activeElement?.matches(s), pick), `${key}: 사진 단추에 초점이 없음`);
    await p.keyboard.press(key); await opened;
  }
});
const twice = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await p.mouse.click(x, y); await p.waitForTimeout(120); await p.mouse.click(x, y); };
await check('공부: 할 일을 지우거나 체크해도 적던 질문이 남고, 두 번 눌러도 하나만 지움', { todos: { [d(0)]: ['가', '나', '다'].map(t => ({ t, done: false })) } }, async p => {
  await p.nav('study'); await p.fill('#askq', '조건부확률이 헷갈려요'); await p.fill('#addtodo [name=t]', '영어 단어');
  await p.click('#todo [data-i="0"]'); assert.equal((await p.ls('todos'))[d(0)][0].done, true);
  await twice(p, '#todo [data-del="0"]'); assert.deepEqual((await p.ls('todos'))[d(0)].map(x => x.t), ['나', '다']);
  assert.equal(await p.inputValue('#askq'), '조건부확률이 헷갈려요'); assert.equal(await p.inputValue('#addtodo [name=t]'), '영어 단어');
  await p.press('#addtodo [name=t]', 'Enter'); assert.equal(await p.inputValue('#addtodo [name=t]'), ''); assert.deepEqual((await p.ls('todos'))[d(0)].map(x => x.t), ['나', '다', '영어 단어']);
});
await check('공부: 지운 할 일은 되돌리기로 같은 자리에 돌아오고, 다른 화면으로 가면 알림을 거둠', { todos: { [d(0)]: ['가', '나', '다'].map(t => ({ t, done: t === '나' })) } }, async p => {
  const list = async () => (await p.ls('todos'))[d(0)].map(x => x.t + (x.done ? '✓' : '')).join();
  await p.nav('study'); await p.click('#todo [data-del="1"]'); assert.equal(await list(), '가,다');
  await p.waitForTimeout(420); await p.click('.toast button'); assert.equal(await list(), '가,나✓,다'); assert.equal(await p.locator('#todo li').count(), 3); assert.equal(await p.locator('.toast button').count(), 0);
  await p.click('#todo [data-del="0"]'); assert.equal(await p.locator('.toast button').count(), 1); await p.nav('cards'); assert.equal(await p.locator('.toast button').count(), 0); assert.equal(await list(), '나✓,다');
});
await check('문제집: 지운 마지막 풀이 기록을 되돌림', { psets: { sets: [{ id: 's', subj: '수학', name: 'N제', total: 0, logs: [{ d: d(-1), n: 10, ok: 5 }, { d: d(0), n: 20, ok: 15 }] }] } }, async p => {
  const logs = async () => (await p.ls('psets')).sets[0].logs.map(l => l.n).join();
  await p.nav('st-sets'); await p.click('[data-undo="s"]'); assert.equal(await logs(), '10');
  await p.waitForTimeout(420); await p.click('.toast button'); assert.equal(await logs(), '10,20');
});
const fcard = (id, x = {}) => ({ id, deck: '', front: 'w' + id, back: '뜻' + id, due: d(0), ivl: 0, ease: 2.5, reps: 0, lapses: 0, ...x });
await check('암기 카드: 다른 기기에서 이미 외운 카드는 또 채점하지 않음', { cards: { decks: [], cards: [fcard('0'), fcard('1')] } }, async p => {
  await p.nav('cards'); assert.equal(await p.locator('.fcq').innerText(), 'w0');
  await p.put('cards', { decks: [], cards: [fcard('0', { due: d(1), ivl: 1, reps: 1 }), fcard('1')] });
  await p.click('#fcflip'); assert.equal(await p.locator('.fcq').innerText(), 'w1'); assert.equal(await p.locator('[data-g]').count(), 0);
  await p.click('#fcflip'); await p.click('[data-g="2"]'); assert.deepEqual((await p.ls('cards')).cards.map(c => c.reps), [1, 1]);
});
await check('진도: 체크를 잘못 풀어도 다시 켜면 복습 단계가 돌아옴', { syllabus: { books: [{ id: 'b', subj: '수학', name: '교재', units: [{ id: 'u', t: '1단원', done: d(-20), st: 3, next: d(5), last: d(-9) }] }] } }, async p => {
  await p.nav('syllabus'); await p.click('[data-open]'); const u = async () => (await p.ls('syllabus')).books[0].units[0];
  await p.click('[data-tog]'); assert.equal((await u()).done, null); await p.click('[data-tog]'); const x = await u(); assert.deepEqual([x.done, x.st, x.next], [d(-20), 3, d(5)]);
});
await check('다짐·회고: 저장하지 않은 글이 있으면 날짜를 바꾸기 전에 물어봄', {}, async p => {
  await p.nav('lf-diary'); await p.fill('#lfdP', '수학 21번'); await p.fill('#lfdDay', d(-1)); await p.click('.dlg [data-a="0"]');
  assert.equal(await p.inputValue('#lfdP'), '수학 21번'); assert.equal(await p.inputValue('#lfdDay'), d(0));
  await p.fill('#lfdDay', d(-1)); await p.click('.dlg [data-a="1"]'); assert.equal(await p.inputValue('#lfdP'), ''); assert.equal(await p.inputValue('#lfdDay'), d(-1));
});
const running = { start: Date.now(), acc: 0, paused: false, subject: '수학' };
await check('뽀모도로: 공부 타이머가 도는 중에는 시작도 이어서도 안 함', { studyRun: running }, async p => {
  await p.nav('st-pomo'); await p.click('#st-pgo'); assert.equal(await p.ls('st.pomoRun'), null);
  assert.match(await p.locator('.toast').last().innerText(), /공부 탭의 타이머가 실행 중/);
  await p.put('st.pomoRun', { phase: 'focus', start: Date.now(), dur: 1500, paused: true, left: 1000, cycle: 1, subject: '수학' });
  await p.nav('st-pomo'); await p.click('#st-ppause'); assert.equal((await p.ls('st.pomoRun')).paused, true);
});
await check('뽀모도로: 자동 시작도 막고, 멈춘 타이머는 상관없음', { studyRun: running, 'st.pomoSet': { auto: true } }, async p => {
  await p.put('st.pomoRun', { phase: 'brk', start: Date.now() - 400000, dur: 300, paused: false, left: 300, cycle: 1, subject: '수학' });
  await p.nav('st-pomo'); assert.equal(await p.ls('st.pomoRun'), null); assert.equal((await p.ls('st.pomoNext')).phase, 'focus');
  await p.put('studyRun', { ...running, paused: true }); await p.click('#st-pgo'); assert.equal((await p.ls('st.pomoRun')).phase, 'focus');
});
await check('뽀모도로: 저장 공간이 부족하면 멈춘 시각을 유지하고 다시 저장', {}, async p => {
  await p.put('st.pomoRun',{phase:'focus',subject:'수학',start:Date.now()-120000,pausedAt:Date.now(),dur:1500,left:1380,days:{[d(0)]:120},paused:true,cycle:1,sid:'hold'});
  await p.nav('st-pomo');
  await p.evaluate(()=>{const put=Storage.prototype.setItem;window.unblockP=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.st.pomo')throw new DOMException('full','QuotaExceededError');return put.call(this,k,v);};});
  await p.click('#st-pstop'); await p.click('.dlg [data-a="1"]');
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomoRun')).pendingSave);
  assert.equal(await p.ls('st.pomo'),null);
  assert.match(await p.textContent('#st-pstop'),/다시 저장/);
  assert.equal(await p.isDisabled('#st-ppause'),true);
  await p.evaluate(()=>{window.unblockP();const real=Date.now;Date.now=()=>real()+3600000;});
  await p.click('#st-pstop');
  assert.equal(await p.ls('st.pomoRun'),null);
  const list=await p.ls('st.pomo'); assert.equal(list.length,1); assert.equal(list[0].sec,120); assert.equal(list[0].full,false);
});
await check('뽀모도로: 자동 종료 상태 쓰기만 실패해도 기록은 중복 없이 함께 저장', {}, async p => {
  await p.evaluate(()=>{const put=Storage.prototype.setItem;window.unblockP=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.st.pomoRun'&&v==='null')throw new DOMException('full','QuotaExceededError');return put.call(this,k,v);};});
  await p.put('st.pomoRun',{phase:'focus',subject:'영어',start:Date.now()-1600000,dur:1500,left:1500,days:{},paused:false,cycle:1,sid:'auto-hold'});
  await p.nav('st-pomo');
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomoRun')).pendingSave);
  assert.equal(await p.ls('st.pomo'),null);
  await p.evaluate(()=>window.unblockP()); await p.click('#st-pstop');
  assert.equal(await p.ls('st.pomoRun'),null);
  assert.equal((await p.ls('st.pomoNext')).phase,'brk');
  const rows=await p.ls('st.pomo'); assert.equal(rows.reduce((sum,x)=>sum+x.sec,0),1500); assert.equal(rows.filter(x=>x.full).length,1);
});
await check('계획표: 요일이나 주를 바꿔도 적은 목표가 남음', {}, async p => {
  await p.nav('st-plan'); const day = +(await p.locator('.st-wd.on').getAttribute('data-pd')), other = (day + 1) % 7;
  const settled=()=>p.waitForFunction(()=>document.querySelector('#st-pf')?.getAttribute('aria-busy')!=='true');
  await p.fill('#st-pf [name=국어]', '60'); await p.click(`[data-pd="${other}"]`); await settled(); assert.equal((await p.ls('st.plan')).t[day].국어, 60);
  await p.fill('#st-pf [name=수학]', '30'); await p.click('#st-wprev'); await settled(); assert.equal((await p.ls('st.plan')).t[other].수학, 30);
  await p.fill('#st-pf [name=영어]', '950'); await p.click(`[data-pd="${day}"]`); // 받을 수 없는 값이면 물어봐요
  await p.click('.dlg [data-a="0"]'); await settled(); assert.equal(await p.inputValue('#st-pf [name=영어]'), '950');
  await p.click(`[data-pd="${day}"]`); await p.click('.dlg [data-a="1"]'); await settled(); assert.equal((await p.ls('st.plan')).t[other].영어, undefined);
  assert.equal(await p.inputValue('#st-pf [name=국어]'), '60');
});
await browser.close(); srv.close();
if (failed) process.exit(1);
console.log('STUDYTOOLS OK');
