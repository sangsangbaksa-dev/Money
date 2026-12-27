// Offline ordinary UI: explicit planner time, valid and malformed restored quiz records.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', browser = await chromium.launch({ args: ['--disable-background-networking'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(8000);
  await ctx.routeWebSocket('**/*', ws => ws.close());
  await ctx.route('**/*', r => {
    const { pathname, origin } = new URL(r.request().url());
    if (origin !== base || r.request().method() !== 'GET') return r.abort();
    if (pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const f = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    return f.startsWith(root) ? r.fulfill({ path: f }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  const p = await ctx.newPage(), errors=[];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(base + '/2028.html');
  await p.locator('.settings:not([inert])').waitFor();
  await p.click('#practice-range');
  await p.waitForSelector('#f');
  assert.equal(await p.inputValue('[name=scope]'), 'day5');
  assert.equal(await p.inputValue('[name=real]'), 'custom');
  assert.equal(await p.inputValue('[name=customStart]'), '08:40');
  await p.goto(base + '/2028.html?range=fourth&start=14%3A50');
  await p.locator('.settings:not([inert])').waitFor();
  await p.click('#practice-range');
  await p.waitForSelector('#f');
  assert.equal(await p.inputValue('[name=scope]'), 'fourth');
  assert.equal(await p.inputValue('[name=real]'), 'custom');
  assert.equal(await p.inputValue('[name=customStart]'), '14:50');
  await p.goto(base + '/#lf-backup');
  await p.waitForSelector('#lfbExport');
  const Q = { q: '다음 중 2보다 큰 수는?', choices: ['1', '3'], answer: 2, explain: '3 > 2' };
  const S = (id, questions, picks) => ({ id, at: 1, subject: '수학', unit: id, level: 'mid', graded: true, questions, picks });
  const sets = [S('normal', [Q], [2]), S('bad format', [{ ...Q, answer: '정답 불명' }], [1]), S('lost question', [Q, null], [2,1]), S('bad pick', [Q], [3])];
  const wrong = [{ ...Q, id: 'normal wrong', subject: '수학', unit: '수', mine: 1 }, { ...Q, id: 'bad wrong', answer: 99 }];
  await p.uncheck('#lfbSafe');
  await p.locator('#lfbFile').setInputFiles({ name: 'quiz.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'markingday', version: 1, data: { 'md.ai2.quiz': JSON.stringify(sets), 'md.ai2.quizWrong': JSON.stringify(wrong) } })) });
  await p.click('.dlg [data-a="1"]');
  await p.waitForFunction(() => localStorage.getItem('md.ai2.quiz') !== null);
  await p.evaluate(() => location.hash = 'ai-quiz');
  await p.locator('[data-to="normal"]').waitFor();
  for (const id of ['bad format', 'lost question', 'bad pick']) {
    assert.match(await p.locator('[data-to="'+id+'"]').innerText(), /채점 보류/);
    await p.locator('[data-to="'+id+'"]').click();
    assert.match(await p.locator('.ai2').innerText(), /문항 형식 확인 필요/);
    assert.equal(await p.locator('.ai2-score, .ai2-ch, #qgrade').count(), 0);
    await p.locator('.ai2-bar [data-go="ai-quiz"]').click();
  }
  await p.locator('[data-to="normal"]').click();
  assert.match(await p.textContent('.ai2-score'), /1\/1/);
  await p.locator('.ai2-bar [data-to="wrong"]').click();
  assert.match(await p.locator('.ai2').innerText(), /풀이를 보류/);
  assert.equal(await p.locator('[data-w]').count(), 1);
  await p.locator('[data-try="2"]').click();
  assert.match(await p.locator('.ai2-exp').innerText(), /이번엔 맞았습니다/);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.ai2.quiz'))), sets);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.ai2.quizWrong'))), wrong);
  assert.deepEqual(errors, []);
  console.log('RECOVERY PLANNER/QUIZ OK: standard explicit times, malformed backup withheld, normal quiz and wrong review, raw preserved');
} finally { await browser.close(); }
