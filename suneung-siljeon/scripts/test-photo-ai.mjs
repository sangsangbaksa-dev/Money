// 사진 풀이·AI 학습 도구 회귀 테스트: 답을 기다리는 동안 화면을 옮기거나 새 글을 써도 잃지 않는지
// 바깥 요청은 모두 막고 /api/ai는 늦게 오는 가짜 답이에요. 실행: suneung-siljeon/ 에서 `node scripts/test-photo-ai.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { localMode } = await import('./mobile.mjs');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let failed = 0;
async function check(name, reply, fn) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
    const waiting = []; // 테스트가 answer()를 부를 때까지 답을 붙잡아 둬요
    await ctx.route(/\/api\/ai/, r => { waiting.push(r); });
    await ctx.addInitScript(() => { localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('md.mig', '1'); });
    await ctx.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *');
    p.to = async v => { await p.evaluate(h => { location.hash = h; }, v); await p.waitForFunction(h => document.body.dataset.view === h, v); };
    p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
    p.sent = async () => { for (let i = 0; i < 200 && !waiting.length; i++) await p.waitForTimeout(20); assert.ok(waiting.length, 'AI 요청이 안 나감'); };
    p.answer = async () => { await p.sent(); const done = p.waitForResponse(/\/api\/ai/); await waiting.shift().fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) }); await done; await p.waitForSelector('.mkthink', { state: 'detached' }); };
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await ctx.close(); }
}
const toasts = async p => (await p.locator('.toast').allInnerTexts()).join(' ');

await check('사진 풀이: 받는 중 홈에 다녀와도 저장되고, 두 번 저장되지 않음', { text: '문제: 더하기\n**정답**: 3\n===\n새 문제\n---\n풀이' }, async p => {
  await p.to('ai');
  assert.equal(await p.locator('#phimg').getAttribute('capture'), null, '갤러리를 고를 수 없음');
  await p.setInputFiles('#phimg', { name: 'q.png', mimeType: 'image/png', buffer: PNG }); await p.click('#aiphoto'); await p.sent();
  await p.to('home'); await p.to('ai'); await p.answer();
  await p.click('#phkeep'); assert.match(await p.locator('#phkeep').innerText(), /저장했습니다/);
  await p.locator('#phkeep').click({ force: true });
  const lists = await p.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).filter(v => v.includes('더하기') && v.startsWith('[')).map(v => JSON.parse(v).length));
  assert.deepEqual(lists, [1]);
});

await check('이어 묻기: 풀이 아래에서 한 번 더 묻고, 저장한 풀이에도 같이 남음', { text: '문제: 더하기\n1) 세요\n**정답**: 3\n===\n새 문제\n---\n풀이' }, async p => {
  await p.to('ai'); await p.setInputFiles('#phimg', { name: 'q.png', mimeType: 'image/png', buffer: PNG }); await p.click('#aiphoto'); await p.answer();
  const box = p.locator('#phout + .aifollow'); await box.locator('input').fill('1)번을 더 알려 주세요'); await box.locator('button').click(); await p.answer();
  assert.equal(await box.locator('.aifqa').count(), 1); assert.equal(await box.locator('input').inputValue(), '');
  await p.click('#phkeep'); const [n] = await p.ls('photoNotes'); assert.match(n.ai, /이어서 물은 것\*\*: 1\)번을 더 알려 주세요/); assert.equal(n.k, '3');
});

const essay = { criteria: [{ name: '근거', level: '보통', comment: '더 필요' }], good: [], fix: [], rewrite: '' };
const writeEssay = async p => { await p.to('ai-essay'); await p.fill('#eq', '첫 문제'); await p.fill('#ea', '첫 번째 답안을 열 자 넘게 씁니다'); await p.click('#emake'); await p.sent(); };
await check('첨삭: 기다리며 새로 쓴 글은 남고 답은 기록에 저장', essay, async p => {
  await writeEssay(p); await p.fill('#ea', '기다리며 새로 쓴 답안입니다'); await p.answer();
  assert.equal(await p.inputValue('#ea'), '기다리며 새로 쓴 답안입니다'); assert.equal((await p.ls('ai2.essayDraft')).answer, '기다리며 새로 쓴 답안입니다');
  assert.equal((await p.ls('ai2.essay')).length, 1); assert.match(await toasts(p), /지난 첨삭/);
});
await check('첨삭: 다른 화면에서 새 글을 써 두면 화면을 옮기지 않음', essay, async p => {
  await writeEssay(p); await p.fill('#eq', '다음 문제'); await p.to('home'); await p.answer();
  assert.equal(await p.evaluate(() => document.body.dataset.view), 'home'); assert.equal((await p.ls('ai2.essayDraft')).question, '다음 문제');
});
await check('첨삭: 글이 그대로면 전처럼 비우고 결과를 보여 줌', essay, async p => {
  await writeEssay(p); await p.answer(); await p.waitForSelector('.ai2-rubric');
  assert.equal(await p.inputValue('#ea'), ''); assert.equal((await p.ls('ai2.essayDraft')).answer, '');
});

const sum = { title: '광합성', points: ['빛'], traps: [] };
await check('요약 노트 검색은 글과 과목을 유지하고 화면을 떠나면 해제', sum, async p => {
  const prior = '예전 찾기 값';
  await p.evaluate(value => {
    localStorage.setItem('md.ai2.sumQ', JSON.stringify(value));
    localStorage.setItem('md.ai2.summary', JSON.stringify([{ id: 'note', at: Date.now(), title: '확률', points: ['모집단'], traps: ['Sample'] }]));
  }, prior);
  await p.to('ai-summary');
  const note = p.locator('[data-open="note"]');
  assert.ok(await note.isVisible()); assert.equal(await p.innerText('#sumCount'), '1개');
  await p.fill('#stext', '요약할 가상 글을 보냅니다.'); await p.click('#smake'); await p.sent();
  await p.selectOption('#ssub', { label: '영어' });
  await p.fill('#sq', '없는 낱말'); await p.press('#sq', 'Enter');
  assert.ok(await p.isVisible('#sumEmpty')); assert.ok(await note.isHidden());
  assert.equal(await p.innerText('#sumCount'), '검색 결과 0개');
  assert.ok(await p.isDisabled('#smake')); assert.equal(await p.inputValue('#ssub'), '영어');
  await p.fill('#sq', ' sample '); assert.ok(await note.isVisible());
  assert.equal(await p.innerText('#sumCount'), '검색 결과 1개');
  assert.equal(await p.ls('ai2.sumQ'), prior);
  await note.focus(); await p.answer();
  assert.ok(await note.evaluate(el => document.activeElement === el));
  assert.match(await p.innerText('#sumSaved[role="status"]'), /내 요약 노트.+검색어를 지우면 맨 위/);
  assert.equal(await p.inputValue('#stext'), '요약할 가상 글을 보냅니다.'); assert.equal(await p.inputValue('#ssub'), '영어');
  assert.equal(await p.inputValue('#sq'), ' sample ');
  await p.fill('#sq', '광합성'); assert.equal(await p.innerText('#sumSaved'), '');
  assert.equal(await p.locator('#sumList [data-open]:visible').count(), 1);
  assert.match(await p.innerText('#sumList'), /광합성/);
  await p.to('home'); await p.to('ai-summary');
  assert.equal(await p.inputValue('#sq'), ''); assert.equal(await p.locator('[data-open]:visible').count(), 2);
});

await check('영단어를 뽑는 동안 적은 다음 지문은 남고 단어장 목록만 갱신', { words: [{ word: 'sample', meaning: '예시' }] }, async p => {
  await p.to('ai-vocab'); await p.fill('#vtext', 'first passage'); await p.click('#vmake'); await p.sent();
  await p.fill('#vtext', '다음에 입력한 지문'); await p.$eval('#vtext', el => el.setSelectionRange(1, 4));
  await p.answer(); await p.waitForSelector('.ai2-list [data-open]');
  assert.equal(await p.inputValue('#vtext'), '다음에 입력한 지문');
  assert.equal(await p.ls('ai2.vocabDraft'), '다음에 입력한 지문');
  assert.deepEqual(await p.evaluate(() => [document.activeElement.id, document.activeElement.selectionStart, document.activeElement.selectionEnd]), ['vtext', 1, 4]);
  assert.equal((await p.ls('ai2.vocab')).length, 1);
  assert.match(await p.innerText('#vstatus[role="status"]'), /목록 맨 위/);
  await p.click('.ai2-list [data-open]'); await p.waitForSelector('.ai2-wtop');
  assert.match(await p.innerText('.ai2-wtop'), /sample/);
  await p.click('.ai2-bar [data-go=ai-vocab]');
  assert.equal(await p.inputValue('#vtext'), '다음에 입력한 지문');
  const [first] = await p.ls('ai2.vocab');
  await p.click('#vmake'); await p.sent(); await p.click('#vhistory [data-del]');
  await p.answer(); assert.ok(await p.isVisible('.dlg [data-a="0"]'));
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.del), first.id);
  assert.equal((await p.ls('ai2.vocab')).length, 2);
  assert.equal(await p.inputValue('#vtext'), '다음에 입력한 지문');
});

await check('요약: 기다리며 새로 붙인 글은 남음', sum, async p => {
  await p.to('ai-summary'); await p.fill('#stext', '첫 번째 필기를 열 자 넘게 적어요'); await p.click('#smake'); await p.sent();
  await p.fill('#stext', '다음에 요약할 필기'); await p.answer();
  assert.equal(await p.inputValue('#stext'), '다음에 요약할 필기'); assert.equal(await p.ls('ai2.sumDraft'), '다음에 요약할 필기');
  assert.equal((await p.ls('ai2.summary')).length, 1); assert.match(await toasts(p), /내 요약 노트/);
});

await check('다른 탭에서 쓴 실전쌤 횟수와 자정 갱신은 입력 중인 화면에서도 반영', {}, async p => {
  const other = await p.context().newPage(), noon = new Date(2026, 11, 28, 12);
  await p.clock.install({ time: noon });
  let calls = 0;
  p.on('request', r => { if (new URL(r.url()).pathname === '/api/ai') calls++; });
  await other.goto(base + '#home');
  await p.bringToFront();
  await p.evaluate(async () => {
    const { addDays, today } = await import('/js/core/util.js');
    localStorage.setItem('md.records', JSON.stringify([1, 2, 3, 4].map(n => ({
      id: 'exam' + n, subject: n === 4 ? '영어' : '국어', date: addDays(today(), -n), score: 100, max: 100,
      total: 45, right: 45, wrong: [], pace: [25, 60, 72], used: 4200,
    }))));
  });
  const views = ['records', 'cards', 'ai-quiz', 'ai-vocab', 'ai-pacecoach', 'ai-essay', 'ai-summary'];
  for (const [i, view] of views.entries()) {
    await p.to(view);
    if (view === 'cards') await p.click('.seg [data-ft="ai"]');
    const input = await p.$('#fctext,#qunit,#vtext,#pnext,#ea,#stext');
    const value = view === 'ai-pacecoach' ? '영어' : '작성 중인 내용';
    if (view !== 'records') {
      assert.ok(input, view);
      if (view === 'ai-pacecoach') await input.selectOption({ label: value });
      else await input.fill(value);
    }
    await other.evaluate(async n => {
      const { today } = await import('/js/core/util.js');
      localStorage.setItem('md.aiUse', JSON.stringify({ d: today(), n }));
    }, i + 1);
    await p.waitForFunction(n => document.querySelector('[data-ai-left]')?.textContent === String(n), 9 - i);
    if (input) assert.equal(await input.inputValue(), value, view);
  }
  // 통계가 없는 과목에서 세 회 이상인 과목으로 바꾸면 화면 이동 없이 한도가 나타납니다.
  await p.evaluate(() => localStorage.setItem('md.recPick', JSON.stringify('영어')));
  await p.to('records');
  assert.equal(await p.locator('[data-ai-left]').count(), 0);
  await p.click('[data-s="국어"]');
  assert.equal(await p.innerText('[data-ai-left]'), '3');
  await p.clock.fastForward(12 * 3600e3 + 1000);
  assert.equal(await p.innerText('[data-ai-left]'), '10');
  await other.close();
  assert.equal(calls, 0, '잔여 횟수를 확인하는 동안 새 질문을 보내지 않습니다.');
});

await check('불안 안내: 글을 받는 칸이 없고 상담 전화가 보이며, 예전 상담은 남음', { }, async p => {
  await p.evaluate(() => localStorage.setItem('md.ai2.mental', JSON.stringify([{ id: 'm1', at: Date.now(), text: '예전 걱정', reply: '예전 답' }])));
  await p.to('ai-mental');
  assert.equal(await p.locator('#app textarea').count(), 0); assert.equal(await p.locator('#app a[href="tel:1388"]').count(), 1);
  assert.match(await p.textContent('#app'), /예전 걱정/);
});
await browser.close(); srv.close();
if (failed) process.exit(1);
console.log('PHOTOAI OK');
