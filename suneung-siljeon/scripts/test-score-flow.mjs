// 시험·채점 흐름: 수학 배열 확인과 바꾸기, 틀린 번호만 채점, 번호별 내 답, 인적사항 없이 제출, 첫 이용 범위.
import { declineFill } from './candidate-fixture.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { subjectSpec } from '../public/js/domain/data.js';
import { layoutCheck } from '../public/js/domain/answer-key.js';

const sample = subjectSpec('y28', 'math', 'sample28'), practice = subjectSpec('y28', 'math', 'practice');
const mc = n => '13524'.repeat(9).slice(0, n);
// 기출 배열 정답 (16~22, 29~30번 단답형). 모두 합성한 값이에요
const past = `${mc(15)} 12 3 24 5 100 7 2 ${mc(6)} 15 240`;
const example = `${mc(21)} 12 3 24 5 100 7 2 15 240`;
assert.deepEqual(layoutCheck(past, sample, practice), { swap: true, at: 16 });
assert.equal(layoutCheck(past, practice, sample), null);
assert.equal(layoutCheck(example, sample, practice), null);
assert.equal(layoutCheck(example, practice, sample).swap, true);
assert.equal(layoutCheck(mc(15) + ' 12 3 24 5 100', sample, practice).at, 16, '어긋난 첫 번호');
assert.equal(layoutCheck(mc(15), sample, practice), null, '덜 적은 것은 밀린 것이 아니에요');

const root = fileURLToPath(new URL('../public/', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function open(seed = {}, hash = '#setup', query = '') {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url()); if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream';
    try { await r.fulfill({ contentType: type, body: await readFile(f) }); } catch { await r.fulfill({ status: 404, body: '' }); }
  });
  await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, ...seed });
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
  await p.goto(`http://localhost/${query}${hash}`); await p.waitForSelector('#app > *');
  return p;
}
const get = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
const quiet = { sys: 'y28', scope: 'one', subject: 'kor', noise: 'off', voice: 'off', prep: '0' };
const start = async (p, sel = '#f [type=submit]') => { await p.click(sel); await p.waitForSelector('#submit'); };
const finish = async p => {
  await p.click('#submit'); await declineFill(p); await p.locator('.dlg [data-a="1"]').click(); await p.waitForSelector('#grade-btn');
};
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
try {
  // 처음 온 학생은 국어 한 교시, 저장한 설정이 있으면 그대로
  let p = await open();
  assert.equal(await p.inputValue('[name=scope]'), 'one'); assert.equal(await p.inputValue('[name=subject]'), 'kor');
  await p.waitForFunction(() => document.querySelector('#exam-audio-readiness').textContent === '연습용 방송으로 진행합니다');
  assert.match(await p.textContent('#original-count'), /0\/2/);
  await p.context().close();
  p = await open({ cfg: { ...quiet, scope: 'day' } }); assert.equal(await p.inputValue('[name=scope]'), 'day'); await p.context().close();

  // 소개 페이지에서 과목을 골라 들어와도 전에 고른 수학 배열은 남아요
  p = await open({ cfg: { ...quiet, mathLayout: 'practice', mathLayoutChosen: true } }, '#setup', '?practice=math');
  assert.equal(await p.inputValue('[name=mathLayout]'), 'practice');
  assert.match(await p.locator('[name=mathLayout] option').allTextContents().then(a => a.join()), /기출·사설 문제지.*2028 예시 문항/);
  await p.context().close();

  // 화면 답안지: 인적사항 없이 제출하고, 다른 배열 정답을 넣으면 바꿔서 채점해요
  p = await open({ cfg: { ...quiet, subject: 'math', omr: 'digital' } });
  await p.evaluate(() => localStorage.setItem('suneung-siljeon-omr-choice-phone', 'digital'));
  await p.selectOption('[name=omr]', 'digital'); await start(p);
  const first = await p.locator('#omr .b[data-q="1"][data-v="1"]').boundingBox();
  assert.ok(first.y + first.height < 844, '1번 문항이 첫 화면에 보여야 해요: ' + first.y);
  await p.click('#omr .b[data-q="1"][data-v="1"]');
  await p.click('#omr .b[data-q="16"][data-v="3"]');            // 객관식 칸에 칠한 답
  await p.click('#omr .b[data-q="23_1"][data-v="1"]');          // 23번 단답 12는 객관식 칸에 못 담아요
  await p.click('#omr .b[data-q="23_2"][data-v="2"]');
  await p.click('#submit'); await declineFill(p); await p.waitForSelector('.precheck');
  assert.equal(await p.locator('.precheck .optional, .precheck .required').count(), 0, '손대지 않은 인적사항은 말하지 않아요');
  await p.click('.precheck [data-a="1"]'); await p.waitForSelector('#grade-btn');
  await p.fill('#paste', past);
  assert.match(await p.textContent('#layoutmsg'), /기출 배열.*16번/);
  await p.click('#grade-btn');
  assert.equal(await p.locator('#next').count(), 0, '배열이 안 맞으면 채점하지 않아요');
  await p.click('#layoutswap');
  await p.waitForFunction(() => document.querySelector('[data-k="16"].ki')?.value === '12');
  assert.ok(await p.locator('#layoutmsg').isHidden());
  assert.match((await p.locator('.toast').allTextContents()).join(), /23번 내 답은 새 배열로 옮기지 못했습니다/);
  const run = (await get(p, 'examRun')).run;
  assert.deepEqual(run.done[0].marks['16_2'], [3], '번호대로 옮긴 답'); assert.deepEqual(run.done[0].marks[1], [1]);
  assert.equal(run.done[0].marks['23_2'], undefined); assert.equal(run.cfg.mathLayout, 'practice');
  assert.equal((await get(p, 'cfg')).mathLayout, 'practice');
  await p.reload(); await p.waitForSelector('#grade-btn');
  assert.equal(await p.inputValue('[data-k="16"].ki'), '12', '새로고침 뒤에도 바꾼 배열');
  await p.click('#grade-btn'); await p.locator('.dlg [data-a="1"]').click().catch(() => {}); await p.waitForSelector('#next');
  assert.equal((await get(p, 'records'))[0].mathLayout, undefined);
  await p.context().close();

  // 종이 시험: 번호별 큰 버튼으로 내 답, 틀린 번호만 채점
  p = await open({ cfg: { ...quiet, omr: 'paper' } });
  await p.selectOption('[name=omr]', 'paper');
  await start(p);
  await p.click('#lap'); await p.fill('#lapq', '12'); await p.click('.lapbox [type=submit]');
  assert.equal((await get(p, 'examRun')).run.queue[0].laps[0].q, 12);
  await finish(p);
  assert.equal(await p.getAttribute('#mine', 'inputmode'), 'numeric');
  await p.click('#padbtns [data-pad="2"]'); await p.click('#padbtns [data-pad="4"]');
  assert.equal(await p.textContent('#padq'), '3번'); assert.equal(await p.inputValue('[data-m="2"]'), '4');
  for (const b of await p.locator('#minepad button:visible').all()) assert.ok((await b.boundingBox()).height >= 44);
  await p.click('[data-gm="wrong"]');
  for (const q of [2, 7, 45]) await p.click(`#wrongpick [data-w="${q}"]`);
  assert.match(await p.textContent('#wrongsum'), /틀린 3문항.*연습용 기본 배점/);
  assert.ok(await fits(p)); assert.ok((await p.locator('#wrongpick button').first().boundingBox()).width >= 44);
  await p.click('[data-name="9월 모평"]'); assert.equal(await p.inputValue('#ttl'), '9월 모평 국어');
  await p.reload(); await p.waitForSelector('#grade-btn');
  assert.equal(await p.locator('#wrongpick [aria-pressed=true]').count(), 3, '새로고침 뒤에도 고른 번호');
  await p.click('#grade-btn'); await p.waitForSelector('#next');
  const rec = (await get(p, 'records'))[0], kor = subjectSpec('y28', 'kor');
  assert.equal(rec.title, '9월 모평 국어'); assert.equal(rec.right, 42);
  assert.equal(rec.score, 100 - [2, 7, 45].reduce((a, q) => a + kor.defaultPts(q), 0));
  assert.deepEqual(rec.wrong.map(w => [w.q, w.a, w.k]), [[2, '4', '?'], [7, '-', '?'], [45, '-', '?']], '모르는 답은 지어내지 않아요');
  assert.equal(await get(p, 'key.kor.'), null, '빈 정답으로 지난 정답을 덮지 않아요');
  assert.match(await p.textContent('#score-basis'), /기본 배점/);
  assert.match(await p.textContent('.wrongnums'), /2, 7, 45/);
  assert.ok(await p.locator('#tonotes.pri').isVisible()); assert.ok(await p.locator('#tocut').isVisible()); assert.ok(await fits(p));
  await p.click('#tocut'); assert.ok(await p.locator('#cutbox form').isVisible());
  await p.context().close();

  // 인적사항 연습을 시작했으면 빠진 칸을 알려 주되 제출은 돼요
  p = await open({ cfg: { ...quiet, omr: 'digital' } });
  await p.selectOption('[name=omr]', 'digital'); await start(p);
  await p.fill('#nm', '가상'); await p.click('#submit'); await declineFill(p); await p.waitForSelector('.precheck .optional');
  assert.equal(await p.locator('.precheck [data-a="1"]').count(), 1);
  await p.context().close();
  assert.deepEqual(errors, []);
  console.log('SCORE FLOW OK · 수학 배열, 틀린 번호 채점, 번호별 입력, 인적사항 선택, 첫 범위');
} finally { await browser.close(); }
