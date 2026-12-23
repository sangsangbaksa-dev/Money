// node scripts/test-mark-replay.mjs
// 브라우저 안에서만 시험 기록을 만들고, 계정과 외부 사이트에는 연결하지 않아요.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buffer } from 'node:stream/consumers';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(10000);
  const local = r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin !== base) return r.abort();
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>' });
    const contentType = 'application/javascript';
    if (pathname === '/config.js') return r.fulfill({ contentType, body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + pathname);
    return file.startsWith(root) && file.endsWith('.js') ? r.fulfill({ path: file, contentType }) : r.abort();
  };
  await ctx.route('**/*', local);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/#home');
  await page.waitForSelector('#now-go');
  const read = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('md.'))));
  await page.evaluate(async () => {
    const { today } = await import('./core/util.js');
    const { render } = await import('./core/router.js');
    const r = { id: 'r1', date: today(), type: 'suneung', sys: 'y28', subject: '수학', title: '마킹 연습', score: 80, max: 100, right: 25, total: 30, transfer: 74,
      wrong: [4, 7, 9, 16, 23].map(q => ({ q, s: q === 16, a: q === 23 ? '-' : '2', k: '3' })),
      flag: [4, 6], slow: [{ q: 4, sec: 90, ok: false }, { q: 6, sec: 75, ok: true }],
      qt: { 4: 90, 6: 75 }, cp: [{ q: 10, min: 20, ok: true }], laps: [{ t: 600, q: 10 }],
      away: { n: 1, sec: 12 }, events: 1, reserve: 5, limit: 6000,
      // 4번은 잘못 옮긴 답, 23번은 빈칸. 일반 오답·단답형·채점과 다른 기록은 제외합니다.
      mis: [{ q: 23, s: '3', o: '-', lost: 3 }, { q: 4, s: '3', o: '2', lost: 3 },
        { q: 7, s: '4', o: '2', lost: 0 }, { q: 16, s: '3', o: '2', lost: 3 }, { q: 9, s: '3', o: '1', lost: 3 }] };
    localStorage.setItem('md.records', JSON.stringify([r]));
    render('home');
  });
  // 동기화된 옛 기록은 백업 가져오기를 거치지 않습니다. 수능 수학의 단답형 표기가 잘못된 경우도 확인합니다.
  const direct = await page.evaluate(async () => {
    const { replayFor } = await import('./exam/score.js');
    const qs = [4, 16, 17, 18, 19, 20, 21, 22, 23, 29, 30];
    const math = { id: 'old', subject: '수학', type: 'suneung', total: 30,
      wrong: qs.map(q => ({ q, s: false, k: q === 23 ? '③' : 3, a: q === 23 ? '-' : '2' })),
      mis: qs.map(q => ({ q, s: q === 23 ? '3' : '③', o: q === 23 ? '-' : '②', lost: 3 })) };
    const repeats = { ...math, mis: [...math.mis, { q: 4, s: '1', o: '2', lost: 0 }],
      wrong: [...math.wrong, { q: '23', s: false, k: '1', a: '-' }] };
    return { old: replayFor(math), y27: replayFor({ ...math, sys: 'y27' }), y28: replayFor({ ...math, sys: 'y28' }),
      school: replayFor({ ...math, type: 'naesin' }).map(x => x.q), repeats: replayFor(repeats) };
  });
  for (const sys of ['old', 'y27', 'y28']) assert.deepEqual(direct[sys], [{ q: 4, v: 3 }, { q: 23, v: 3 }]);
  assert.deepEqual(direct.school, [4, 16, 17, 18, 19, 20, 21, 22, 23, 29, 30]);
  assert.deepEqual(direct.repeats, []);
  const before = await read();
  await page.click('#now-go');
  const nums = () => page.locator('.drillomr .n').allTextContents();
  assert.deepEqual(await nums(), ['4', '23']);
  assert.deepEqual(await page.locator('.danswers b').allTextContents(), ['③', '③']);
  await page.keyboard.press('2'); await page.keyboard.press('3');
  await page.click('#dwrong');
  assert.deepEqual(await nums(), ['4']);
  await page.keyboard.press('3');
  await page.click('.drillres [data-go="home"]');
  assert.doesNotMatch(await page.textContent('#learn-next'), /놓친/);
  assert.deepEqual(await read(), before, '재연습이 원본 기록을 바꿨습니다.');
  await page.click('.dash-stats [data-go="records"]');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#exp')]);
  const backup = await buffer(await file.createReadStream());
  await page.click('.rec summary');
  await page.click('.rec [data-replay]');
  assert.deepEqual(await nums(), ['4', '23'], '수동 재연습이 사라졌습니다.');

  // 백업 파일 그대로 빈 브라우저에 불러와도 같은 문항으로 이어져야 합니다.
  const fresh = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  fresh.on('pageerror', e => errors.push(e.message));
  fresh.setDefaultTimeout(15000);
  await fresh.route('**/*', local);
  const restore = async (data, id) => {
    await fresh.goto(base + '/#records');
    await fresh.locator('#imp').setInputFiles({ name: 'markingday.json', mimeType: 'application/json', buffer: data });
    await fresh.waitForFunction(k => JSON.parse(localStorage.getItem('md.records') || '[]').some(r => r.id === k), id);
    return fresh.evaluate(() => JSON.parse(localStorage.getItem('md.records')));
  };
  const [saved] = await restore(backup, 'r1');
  assert.equal(saved.sys, 'y28');
  assert.equal(saved.transfer, 74);
  assert.deepEqual(saved.flag, [4, 6]);
  assert.deepEqual(saved.slow, [{ q: 4, sec: 90, ok: false }, { q: 6, sec: 75, ok: true }]);
  assert.deepEqual(saved.qt, { 4: 90, 6: 75 });
  assert.deepEqual(saved.cp, [{ q: 10, min: 20, ok: true }]);
  assert.deepEqual(saved.laps, [{ t: 600, q: 10 }]);
  assert.deepEqual(saved.away, { n: 1, sec: 12 });
  assert.equal(saved.events, 1); assert.equal(saved.reserve, 5); assert.equal(saved.limit, 6000);
  assert.deepEqual(saved.mis.map(m => m.q), [23, 4, 7, 16], '오답과 맞지 않는 9번만 제외합니다.');
  // 기록 가져오기에서 뒤쪽 항목 저장이 실패하면 먼저 저장했던 시험 기록도 되돌립니다.
  await fresh.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.blockNotes && key === 'md.notes') throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    window.blockNotes = true;
  });
  const extra = { records: [{ ...saved, id: 'extra' }], notes: { 'extra:4': { memo: '새 오답노트' } } };
  await fresh.locator('#imp').setInputFiles({ name: 'extra.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(extra)) });
  await fresh.locator('.toast').filter({ hasText: '기존 기록은 유지했습니다' }).waitFor();
  assert.deepEqual(await fresh.evaluate(() => JSON.parse(localStorage.getItem('md.records'))), [saved]);
  await fresh.evaluate(() => { window.blockNotes = false; });
  await fresh.click('.rec summary');
  await fresh.click('.rec [data-replay]');
  assert.deepEqual(await fresh.locator('.drillomr .n').allTextContents(), ['4', '23']);

  // 다른 기기에서 온 예전 백업 배열과 변형된 입력을 섞습니다. 한 줄이 잘못돼도 정상 기록은 남깁니다.
  const basic = { date: saved.date, subject: '수학', type: 'suneung', title: '과거 시험', total: 20, max: 100 };
  const wrong = (q, k = '3', a = '2', s = false) => ({ q, k, a, s });
  const miss = (q, s = '3', o = '2', lost = 3) => ({ q, s, o, lost });
  const school = {
    ...basic, id: 'school', type: 'naesin', sys: 'y28', transfer: -7,
    flag: [1, '1', 21, '<b>', -1], slow: [{ q: 1, sec: 53, ok: true }, { q: 0, sec: 120 }, { q: 3, sec: -1 }, { q: 4, sec: 'overflow' }],
    cp: [{ q: 2, min: 10, ok: false }, { q: 21, min: 10, ok: true }, { q: 2, min: '<b>', ok: true }],
    laps: [{ t: 30, q: null }, { t: 40, q: '<b>' }], away: { n: '<b>', sec: 5 }, events: '<b>', reserve: 5, limit: -1,
    wrong: [wrong('1', '②', '①'), ...[2, 3, 4, 5, 6, 7, 8].map(q => wrong(q)), wrong(9, '3', '5'), wrong(10, '4'),
      wrong(11, '17', '오류', true), wrong(12, '3', '중복'), { q: 13, k: '3', a: '2' }, wrong(14, '7'),
      wrong(15), wrong('15'), wrong(16, '⑤', '-'), wrong(17), wrong(18), wrong(19, '3', ['2'])],
    mis: [null, miss(1, '②', '①', 1.5), miss(2), miss('2'), miss(3, [3]), miss(4, '3', '+2'),
      miss(5, '3', '2', -1), miss(6, '3', '2', 101), miss(7, '3', '2', 'overflow'), miss(8, '3', '2', 0),
      miss(9), miss(10), { ...miss(11, '17', '오류'), short:true }, miss(12, '3', '중복'), miss(13), miss(14, '7'), miss(15),
      miss(16, 5, '-'), miss(17, 3, 3), miss(18, { toString: 3 }), miss(19), { ...miss(20, '2', '3', 0), short:true }, miss(0), miss(21), miss(1.5)]
  };
  const qs = Array.from({ length: 205 }, (_, i) => i + 1);
  const cases = [school, { ...basic, id: 'past', sys: 'y27', mis: [], transfer: null },
    { ...basic, id: 'legacy', sys: 'unknown', transfer: 'overflow', wrong: [{ q: 1, a: '2', k: '3' }] },
    { ...basic, id: 'long', total: 205, wrong: qs.map(q => wrong(q)), mis: qs.map(q => miss(q, 3, 2, .25)) }];
  const raw = Buffer.from(JSON.stringify(cases).replaceAll('"overflow"', '1e400'));
  const all = await restore(raw, 'school'), by = Object.fromEntries(all.map(r => [r.id, r]));
  assert.equal(all.length, 5);
  assert.deepEqual(by.r1, saved);
  assert.equal(by.past.sys, 'y27'); assert.equal(by.past.transfer, null); assert.deepEqual(by.past.mis, []);
  assert.equal(by.legacy.sys, undefined); assert.equal(by.legacy.transfer, undefined); assert.equal(by.legacy.mis, undefined);
  assert.equal(by.long.mis.length, 200); assert.equal(by.long.mis.at(-1).q, 200);
  assert.deepEqual(by.school.flag, [1]);
  assert.deepEqual(by.school.slow, [{ q: 1, sec: 53, ok: false }]);
  assert.deepEqual(by.school.cp, [{ q: 2, min: 10, ok: false }]);
  assert.deepEqual(by.school.laps, [{ t: 30, q: null }]);
  for (const field of ['away', 'events', 'reserve', 'limit']) assert.equal(by.school[field], undefined);
  assert.equal(by.school.sys, undefined); assert.equal(by.school.transfer, undefined);
  assert.deepEqual(by.school.mis.map(m => m.q), [1, 8, 11, 12, 13, 16, 20]);
  assert.equal(by.school.mis.find(m=>m.q===11).short,true);
  assert.deepEqual(by.school.mis.find(m=>m.q===20),{...miss(20,'2','3',0),short:true});
  assert.deepEqual(by.school.mis[0], miss(1, '2', '1', 1.5));
  // 수능 수학과 달리 내신 수학 16번은 객관식으로 낼 수 있습니다.
  const item = fresh.locator('.rec').filter({ has: fresh.locator('[data-replay="school"]') });
  await item.locator('summary').click();
  await item.locator('[data-replay]').click();
  assert.deepEqual(await fresh.locator('.drillomr .n').allTextContents(), ['1', '16']);
  assert.deepEqual(await fresh.locator('.danswers b').allTextContents(), ['②', '⑤']);

  // 마지막 교시에 옮겨 적기 실수가 없으면 오늘 남은 시험을 최근 것부터 하나씩 권합니다.
  await fresh.evaluate(async rec => {
    const { render } = await import('./core/router.js');
    const { today, addDays } = await import('./core/util.js');
    const a = { ...rec, date: today() }, b = { ...a, id: 'r2', subject: '영어', total: 45 };
    localStorage.setItem('md.records', JSON.stringify([a, b, { ...b, id: 'r3', mis: [] }, { ...b, id: 'r4', date: addDays(today(), 1) }]));
    render('home');
  }, saved);
  for (const subject of ['영어', '수학']) {
    assert.equal(await fresh.textContent('.learn-label span'), subject + ' · 마킹 점검');
    await fresh.click('#now-go');
    await fresh.keyboard.press('3'); await fresh.keyboard.press('3');
    await fresh.click('.drillres [data-go="home"]');
  }
  assert.doesNotMatch(await fresh.textContent('#learn-next'), /놓친/);
  for (const [total, sys] of [[30, 'y27'], [20, 'y28']]) {
    await fresh.evaluate(async total => {
      const { render } = await import('./core/router.js');
      const { today, addDays } = await import('./core/util.js');
      const fifth = { id: 'lang', type: 'suneung', date: addDays(today(), -8), subject: '제2외국어/한문', total, max: 50, score: 50 };
      localStorage.setItem('md.records', JSON.stringify([fifth]));
      render('home');
    }, total);
    await fresh.click('#now-go');
    await fresh.waitForSelector('body[data-view="setup"]');
    const cfg = await fresh.evaluate(() => JSON.parse(localStorage.getItem('md.cfg')));
    assert.deepEqual([cfg.sys, cfg.subject], [sys, 'lang2']);
  }

  // 실제 계정·네트워크 없이 인증 알림, 사용자 교체, 날짜 변경에 따른 완료 표시를 확인합니다.
  const auth = await browser.newPage({ serviceWorkers: 'block' });
  auth.on('pageerror', e => errors.push(e.message));
  await auth.route('**/*', local);
  await auth.route(base + '/', r => r.fulfill({ contentType: 'text/html', body: '<nav id="tabs"></nav><main id="app"></main>' }));
  const js = body => ({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': base }, body });
  await auth.route(base + '/config.js', r => r.fulfill(js("export const CONFIG = { SUPABASE_URL:'https://fixture.invalid', SUPABASE_ANON_KEY:'fixture' };")));
  await auth.route('https://esm.sh/@supabase/supabase-js@2', r => r.fulfill(js(`
    export const createClient = () => ({ auth: {
      onAuthStateChange(fn) { window.switchUser = id => fn('SIGNED_IN', { user: { id } }); },
      updateUser: async () => ({ data: { user: { id: 'a' } } })
    } });
  `)));
  await auth.goto(base);
  const states = await auth.evaluate(async rec => {
    const acct = await import('./lib/account.js');
    const { today, addDays } = await import('./core/util.js');
    const { finishReplay, replayed, replayStep } = await import('./views/replay.js');
    await acct.setKind('student'); finishReplay(rec.id);
    await acct.setKind('student');
    const same = replayed(rec.id);
    const switched = new Promise(resolve => acct.onAuth(resolve));
    window.switchUser('b'); await switched;
    const other = replayed(rec.id);
    finishReplay(rec.id);
    const day = addDays(today(), 1), next = { ...rec, date: day };
    return [same, other, replayStep([rec], day), replayStep([next], day)?.id, replayStep([next, next], day)];
  }, saved);
  assert.deepEqual(states, [true, false, null, saved.id, null]);
  // 저장 ID가 긴 시험을 백업에서 잘라 버리면 같은 성적이 중복되고 오답노트 연결이 끊어집니다.
  const longId='1798070400000-01234567-1234-4567-8123-0123456789ab';
  const longNote=longId+':4', longRecord={...saved,id:longId};
  const longBackup=Buffer.from(JSON.stringify({records:[longRecord],notes:{[longNote]:{memo:'긴 ID 오답 메모'}}}));
  const longRows=await restore(longBackup,longId);
  assert.equal(longRows.filter(r=>r.id===longId).length,1);
  const importInput=await fresh.locator('#imp').elementHandle();
  await fresh.locator('#imp').setInputFiles({name:'same.json',mimeType:'application/json',buffer:longBackup});
  await fresh.waitForFunction(el=>!el.isConnected,importInput);
  await fresh.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();
  const linked=await fresh.evaluate(async id=>{const {wrongItems}=await import('./domain/model.js');const rows=JSON.parse(localStorage.getItem('md.records'));return {count:rows.length, memo:wrongItems().find(w=>w.id===id)?.memo};},longNote);
  assert.deepEqual(linked,{count:longRows.length,memo:'긴 ID 오답 메모'});

  assert.deepEqual(errors, []);
  console.log('MARK REPLAY OK');
} finally { await browser.close(); }
