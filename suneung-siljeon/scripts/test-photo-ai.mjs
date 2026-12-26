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
await check('요약: 기다리며 새로 붙인 글은 남음', sum, async p => {
  await p.to('ai-summary'); await p.fill('#stext', '첫 번째 필기를 열 자 넘게 적어요'); await p.click('#smake'); await p.sent();
  await p.fill('#stext', '다음에 요약할 필기'); await p.answer();
  assert.equal(await p.inputValue('#stext'), '다음에 요약할 필기'); assert.equal(await p.ls('ai2.sumDraft'), '다음에 요약할 필기');
  assert.equal((await p.ls('ai2.summary')).length, 1); assert.match(await toasts(p), /내 요약 노트/);
});

await check('상담: 적던 글은 다른 화면에 다녀와도 남음', {}, async p => {
  await p.to('ai-mental'); await p.fill('#mtext', '시험이 걱정돼요'); await p.to('home'); await p.to('ai-mental');
  assert.equal(await p.inputValue('#mtext'), '시험이 걱정돼요'); assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('시험이 걱정돼요'), '상담 글은 보내기 전에 기기에 남기지 않아요');
});
await check('상담: 기다리며 새로 쓴 글은 남음 (화면에 다녀온 뒤에도)', { text: '괜찮아요' }, async p => {
  await p.to('ai-mental'); await p.fill('#mtext', '처음 걱정'); await p.click('#mmake'); await p.sent();
  await p.to('home'); await p.to('ai-mental'); await p.fill('#mtext', '새로 생긴 걱정'); await p.answer();
  assert.equal(await p.inputValue('#mtext'), '새로 생긴 걱정');
  assert.equal((await p.ls('ai2.mental'))[0].text, '처음 걱정'); assert.match(await toasts(p), /지난 상담/);
});
await check('상담: 보낸 글 그대로면 칸과 임시 저장을 비움', { text: '괜찮아요' }, async p => {
  await p.to('ai-mental'); await p.fill('#mtext', '처음 걱정'); await p.click('#mmake'); await p.answer();
  assert.equal(await p.inputValue('#mtext'), '');
});
await browser.close(); srv.close();
if (failed) process.exit(1);
console.log('PHOTOAI OK');
