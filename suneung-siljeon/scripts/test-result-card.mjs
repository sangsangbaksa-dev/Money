// 수능실전 결과 카드. 파일과 공유 동작은 합성 데이터와 가짜 공유 창으로만 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const testUrl = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
const errors = [];
page.on('pageerror', err => errors.push(err.message));
page.setDefaultTimeout(6000);
try {
  await page.route('**/*', route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (origin !== testUrl || req.method() !== 'GET') return route.abort();
    if (pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG = {};' });
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root) || !/\.(html|css|js|woff2|svg|webp|png)$/.test(file)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    localStorage.setItem('md.mig', '1');
    localStorage.setItem('md.seenWelcome', 'true');
    window.mock = { sent: [] };
    navigator.canShare = () => true;
    navigator.share = async data => {
      if (window.mock.fail) throw new DOMException('fixture', window.mock.fail);
      window.mock.name = data.files[0].name;
      window.mock.sent.push([data.files.length, data.files[0].type, data.title]);
    };
  });
  const loaded = [];
  page.on('request', r => {
    const path = new URL(r.url()).pathname;
    if (/\/(result-card|sharecard|qr)\.js$/.test(path)) loaded.push(path);
  });
  await page.goto(testUrl + '/#home');
  await page.waitForSelector('body[data-view=home] #app h1');
  const card = page.locator('.result-pop'), image = card.locator('canvas');
  const result = async (item = {}) => {
    await page.evaluate(async overrides => {
      const { resultView } = await import('./js/exam/score.js');
      resultView({ id: 'practice', wrong: [], type: 'suneung', date: '2026-12-27', subject: '국어', choice: '독서와 문학', title: '국어', score: 87.25, max: 100, right: 40, total: 45, used: 4560, ...overrides });
    }, item);
  };
  const open = async (item = {}) => {
    await result(item);
    await page.click('#sharecard');
    await image.waitFor();
  };
  const words = () => image.getAttribute('aria-label');
  const sent = () => page.evaluate(() => window.mock.sent);
  assert.deepEqual(loaded, [], '홈에서는 결과 카드 전용 파일을 받지 않음');
  await result();
  let resume;
  const blocked = new Promise(done => { resume = done; });
  await page.route('**/js/exam/result-card.js', async route => { await blocked; await route.fallback(); }, { times: 1 });
  const request = page.waitForRequest('**/js/exam/result-card.js');
  const oldButton = await page.locator('#sharecard').elementHandle();
  await oldButton.click();
  await request;
  assert.equal(await oldButton.isDisabled(), true);
  await result({ title: '다른 시험' });
  resume();
  await page.waitForFunction(button => !button.disabled, oldButton);
  await oldButton.dispose();
  assert.equal(await card.count(), 0, '이전 시험의 늦은 응답은 카드를 열지 않음');
  await open();
  assert.equal(loaded.length, 3);
  assert.doesNotMatch(await words(), /문항|87\.25|100점/);
  assert.equal(await card.locator('[name=score]').isChecked(), false);
  await card.locator('[name=score]').check();
  assert.equal((await words()).match(/국어/g)?.length, 1);
  assert.match(await words(), /국어.*87\.25.*40 \/ 45문항/);
  assert.deepEqual(await sent(), []);
  for (const name of ['score', 'title']) await card.locator('[name=' + name + ']').uncheck();
  assert.doesNotMatch(await words(), /국어|문학|문항|87\.25|100점/);
  assert.match(await words(), /1시간 16분/);
  const downloading = page.waitForEvent('download');
  await card.locator('#save-result').click();
  const file = await downloading;
  assert.match(file.suggestedFilename(), /^suneungsiljeon-2026-12-27\.png$/);
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1350);
  assert.equal(png.toString('base64'), await image.evaluate(c => c.toDataURL().split(',')[1]));
  assert.deepEqual(await sent(), []);
  await card.locator('#send-result').click();
  assert.deepEqual(await sent(), [[1, 'image/png', '수능실전 연습 기록']]);
  const timing = card.locator('[name=timing]');
  assert.equal(await timing.isChecked(), true);
  assert.match(await card.locator('[name=title]').locator('..').innerText(), /선택과목/);
  await timing.uncheck();
  assert.doesNotMatch(await words(), /미확인|2026|걸린 시간|\d+분|국어|문학|87\.25|문항/);
  assert.match(await words(), /채점 완료/);
  const privateDownload = page.waitForEvent('download');
  await card.locator('#save-result').click();
  const hidden = await privateDownload;
  assert.equal(hidden.suggestedFilename(), 'suneungsiljeon.png');
  const parts = [];
  for await (const chunk of await hidden.createReadStream()) parts.push(chunk);
  assert.equal(Buffer.concat(parts).toString('base64'), await image.evaluate(c => c.toDataURL().split(',')[1]));
  await card.locator('#send-result').click();
  assert.equal(await page.evaluate(() => window.mock.name), 'suneungsiljeon.png');
  await card.locator('[name=score]').check();
  assert.match(await words(), /87\.25/);
  assert.doesNotMatch(await words(), /미확인|2026|걸린 시간|\d+분|국어|문학/);
  await card.locator('[name=title]').check();
  assert.match(await words(), /국어.*독서와 문학/);
  assert.doesNotMatch(await words(), /2026|1시간 16분/);
  let unwantedSave = false;
  page.on('download', () => { unwantedSave = true; });
  for (const error of ['NotAllowedError', 'AbortError']) {
    await page.evaluate(type => { window.mock.fail = type; }, error);
    await card.locator('#send-result').click();
    assert.equal((await card.locator('[role=status]').textContent()).length > 0, error === 'NotAllowedError');
  }
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  await page.evaluate(() => { navigator.canShare = () => false; });
  await open({ title: '학생명 예시', right: -1 });
  assert.equal(await timing.isChecked(), true);
  assert.doesNotMatch(await words(), /학생명|87\.25|100점|확인 필요/);
  await card.locator('[name=score]').check();
  assert.doesNotMatch(await words(), /학생명/);
  assert.match(await words(), /확인 필요/);
  assert.ok(await card.locator('#send-result').isHidden());
  await card.locator('[name=title]').check();
  assert.match(await words(), /학생명 예시/);
  await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
  await card.waitFor({ state: 'detached' });
  await open({ type: 'naesin', date: '2027-02-29', score: null, max: null, title: '가상 고등학교', used: 0 });
  assert.match(await words(), /날짜 미확인/);
  assert.equal(await card.locator('[name=score]').count(), 0);
  assert.doesNotMatch(await words(), /국어|고등학교|0점|문항|확인 필요|NaN/);
  await page.evaluate(() => { location.hash = 'records'; });
  await card.waitFor({ state: 'detached' });
  assert.equal(unwantedSave, false);

  // 틀린 문항마다 전체 노트·시험 목록을 다시 읽지 않습니다. 저장이나 캐시를 거치지 않은 실제 결과 화면으로 비교합니다.
  const review = n => page.evaluate(async n => {
    const { resultView } = await import('./js/exam/score.js');
    const wrong = Array.from({ length: n }, (_, i) => ({ q: i + 1, a: '1', k: '3' }));
    const rec = { id: 'study', date: '2026-12-27', title: '실전', subject: '국어', type: 'suneung', right: 45 - n, score: 0, max: 100, total: 45, used: 4200, wrong };
    const notes = { 'study:1': { tags: ['계산 실수', '시간 부족', '계산 실수', '오류'], unit: '문장 <예시>' },
      'study:45': { tags: 7, unit: '어휘' }, 'unrelated:1': { unit: '타 과목' } };
    localStorage.setItem('md.records', JSON.stringify([rec, { ...rec, id: 'unrelated', subject: '한국사' }]));
    localStorage.setItem('md.notes', JSON.stringify(notes));
    const get = Storage.prototype.getItem, reads = { notes: 0, records: 0 };
    try {
      Storage.prototype.getItem = function(k) {
        if (k === 'md.notes') reads.notes++;
        if (k === 'md.records') reads.records++;
        return get.call(this, k);
      };
      resultView(rec);
    } finally { Storage.prototype.getItem = get; }
    return reads;
  }, n);
  const one = await review(1), many = await review(45);
  assert.deepEqual(many, one);
  await page.click('.whyres summary');
  assert.equal(await page.locator('.whyrow').count(), 45);
  assert.deepEqual(await page.locator('.whyrow [data-tag][aria-pressed=true]').allTextContents(), ['계산 실수', '시간 부족']);
  assert.equal(await page.inputValue('[data-unit="study:1"]'), '문장 <예시>');
  assert.equal(await page.inputValue('[data-unit="study:45"]'), '어휘');
  assert.deepEqual(await page.locator('#whyunits option').evaluateAll(els => els.map(e => e.value)), ['문장 <예시>', '어휘']);
  assert.deepEqual(errors, []);
  console.log('RESULT CARD OK · 선택 공개, 이미지 대조, 공유 거절과 취소, 기록 이동과 계정 전환');
} finally { await browser.close(); }
