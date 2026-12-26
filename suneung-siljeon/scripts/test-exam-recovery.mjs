import { fillCandidate } from './candidate-fixture.mjs';
// node scripts/test-exam-recovery.mjs
// 같은 브라우저의 두 탭에서 실제 앱을 엽니다. 계정·외부 요청·소리는 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  ctx.on('page', tab => tab.on('pageerror', e => errors.push(e.message)));
  ctx.setDefaultTimeout(10000);
  await ctx.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin !== base) return r.abort();
    if (pathname === '/') return r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>',
    });
    const contentType = 'application/javascript';
    if (pathname === '/config.js') return r.fulfill({ contentType, body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root) || !file.endsWith('.js')) return r.abort();
    return r.fulfill({ path: file, contentType });
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('md.naesinPreview', 'true'));
  await page.addInitScript(() => {
    if (localStorage.getItem('md.mig')) return;
    const cfg = { sys: 'y28', scope: 'fourth', subject: 'hist', omr: 'digital', real: '0', prep: '0', noise: 'off', voice: 'off' };
    const customExams = [{ id: 'practice', name: '연습용 OMR', q: 1, min: 10, key: { 1: '1' }, pts: { 1: 100 } }];
    for (const [k, v] of Object.entries({ mig: 1, seenWelcome: true, cfg, customExams })) localStorage.setItem('md.' + k, JSON.stringify(v));
  });
  const click = sel => page.locator(sel).click();
  const read = key => page.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), key);
  const snapshot = async () => (await read('examRun'))?.run;
  const view = name => page.locator('body[data-view="' + name + '"] #app > *').first().waitFor({ state: 'attached' });
  const visit = async name => { await page.evaluate(v => { location.hash = v; }, name); await view(name); };
  const confirm = () => click('.dlg [data-a="1"]');
  const cancelNew = async (sel, expected, escape = false) => {
    await click(sel);
    await page.locator('.dlg [data-a="0"]').waitFor();
    if (escape) await page.keyboard.press('Escape'); else await click('.dlg [data-a="0"]');
    await page.locator('.dlg').waitFor({ state: 'detached' });
    assert.equal(await page.getAttribute('body', 'data-view'), expected, '취소 후 새 시험이 열림');
  };
  const openHome = async () => {
    const tab = await ctx.newPage();
    await tab.goto(base + '/#home');
    await tab.waitForSelector('body[data-view="home"] #app > *', { state: 'attached' });
    await tab.evaluate(() => {
      localStorage.setItem('test.homeHidden', '0');
      addEventListener('pagehide', () => localStorage.setItem('test.homeHidden', '1'), { once: true });
    });
    return async () => {
      // 브라우저가 강제 종료한 탭에서는 pagehide를 생략할 수 있어 빈 문서로 이동한 뒤 닫습니다.
      await tab.goto('about:blank');
      await tab.close();
      assert.equal(await page.evaluate(() => localStorage.getItem('test.homeHidden')), '1', '홈 탭에서 pagehide가 발생하지 않음');
    };
  };

  // 진행 중과 교시 사이 모두 새 시험을 취소하면 답안과 원래 일정까지 그대로 남아야 합니다.
  const start = '#f button[type="submit"]';
  await page.goto(base + '/#setup');
  await click(start);
  const first = '#omr .b[data-q="1"][data-v="2"]';
  await click(first);
  const t0 = (await snapshot()).queue[0].t0;
  await page.evaluate(() => history.back()); await view('setup');
  await cancelNew(start, 'setup', true);
  await cancelNew(start, 'setup');
  await click('#resume');
  assert.ok(await page.locator(first + '.on').count(), '진행 중 취소 후 첫 마킹 누락');
  assert.equal((await snapshot()).queue[0].t0, t0, '취소 후 한국사 시작 시각 변경');
  await fillCandidate(page); await click('#submit'); await confirm(); await page.waitForSelector('#br');
  const end = (await snapshot()).queue[1].end;
  await page.evaluate(() => history.back()); await view('setup');
  await cancelNew(start, 'setup');
  await click('#resume'); await page.waitForSelector('#br');
  const resumed = await snapshot();
  assert.equal(resumed.i, 1);
  assert.equal(resumed.queue[1].end, end, '취소 후 쉬는 시간이 처음부터 다시 시작됨');
  assert.deepEqual(resumed.done[0].marks[1], [2], '쉬는 시간에 이전 교시 마킹 유실');
  await click('#stop'); await confirm(); await view('score');

  // 갱신 전의 홈 탭이 나중에 닫혀도 채점 중인 탭의 최신 입력이 유지되어야 합니다.
  const closeHome = await openHome();
  await page.fill('#ttl', '한국사 이어보기');
  await click('#kt [data-k="1"][data-v="2"]');
  await closeHome();
  const draft = (await snapshot()).done[0].gradeDraft;
  assert.equal(draft?.fields.ttl, '한국사 이어보기', '나중에 닫은 홈 탭이 새 채점 입력을 덮어씀');
  assert.equal(draft.key[1], '2');
  await visit('setup'); await click('#f [data-go="omrscan"]');
  assert.equal(await page.locator('#resume').count(), 1, '직접 만든 OMR 화면에 보던 시험으로 돌아갈 길이 없음');
  // 시험지 연결은 숨긴 파일 칸이라 버튼 모양 label에서 Enter로 열립니다.
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.cetools label[role="button"]').focus(); await page.keyboard.press('Enter'); await chooser;
  await cancelNew('[data-cstart="practice"]', 'omrscan');
  await visit('setup'); await click('#resume'); await view('score');
  assert.equal(await page.inputValue('#ttl'), '한국사 이어보기', '맞춤 OMR 시작 취소 후 채점 내용 유실');
  assert.equal((await snapshot()).done.length, 1, '건너뛴 교시까지 채점 대상으로 복원됨');
  await page.fill('#paste', '2'.repeat(20));
  await click('#grade-btn'); await click('#next'); await view('records');
  const before = await read('records');
  assert.equal(before.length, 1);
  assert.equal(before[0].right, 1);

  // 종이 답안지에서는 정답과 내 답을 각각 붙여넣은 직후 다른 칸을 누르지 않고 복원합니다.
  await visit('setup'); await click('#f [data-m="naesin"]');
  await page.fill('[name="nsub"]', '과학'); await page.fill('[name="nq"]', '5');
  await page.selectOption('[name="omr"]', 'paper');
  await click(start); await fillCandidate(page); await click('#submit'); await confirm(); await view('score');
  const pasteAndReload = async (id, value) => {
    const focused = await page.evaluate(({ id, value }) => {
      const input = document.getElementById(id);
      input.focus();
      input.setRangeText(value, 0, input.value.length, 'end');
      input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data: value, bubbles: true }));
      return document.activeElement === input;
    }, { id, value });
    assert.ok(focused, id + ' 입력 직후 포커스가 이동함');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#grade-btn');
  };
  const keys = () => page.locator('#kt [data-k].on').evaluateAll(bs => bs.map(b => b.dataset.v).join(''));
  await pasteAndReload('paste', '12345');
  assert.equal(await keys(), '12345', '복원 후 정답란과 채점표 불일치');
  await click('#kt [data-k="2"][data-v="4"]');
  await pasteAndReload('mine', '14344');
  assert.equal(await keys(), '14345', '직접 수정한 정답을 예전 일괄 입력이 덮어씀');
  assert.equal(await page.locator('#kt [data-m]').evaluateAll(xs => xs.map(x => x.value).join('')), '14344', '종이 답안 누락');

  // 성적 기록만 저장할 수 없을 때도 임시 답안은 보존합니다. 같은 화면에서 다시 저장해도 한 번만 적습니다.
  const closeOldHome = await openHome();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    const probe = window.recordWrites = { fail: true, blocked: 0, saved: 0 };
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'md.records') {
        if (probe.fail) { probe.blocked++; throw new DOMException('저장 공간 부족', 'QuotaExceededError'); }
        probe.saved++;
      }
      return write.call(this, key, value);
    };
  });
  await click('#grade-btn');
  assert.ok(await page.evaluate(() => window.recordWrites.blocked > 0), '저장 실패 조건이 실행되지 않음');
  assert.deepEqual(await read('records'), before, '실패 후 기존 성적 기록 변경');
  const unsaved = (await snapshot())?.done[0];
  assert.ok(unsaved?.gradeDraft && !unsaved.saved, '저장 실패 후 채점할 답안이 삭제됨');
  assert.ok(await page.locator('#grade-btn').isEnabled(), '저장 실패 후 재시도 불가');
  await page.evaluate(() => { window.recordWrites.fail = false; });
  await click('#grade-btn'); await page.waitForSelector('.scorebig');
  assert.equal(await page.evaluate(() => window.recordWrites.saved), 1, '재시도 시 성적을 여러 번 저장함');
  await closeOldHome();
  assert.equal(await read('examRun'), null, '채점 완료 후 홈 탭이 이전 답안을 되살림');
  // 결과 화면을 남기고 다른 탭에서 새로 시작해도 결과 탭에 저장 권한이 넘어오지 않습니다.
  await page.evaluate(() => {
    window.otherStart = false;
    window.addEventListener('storage', e => { if (e.key === 'md.examRun' && e.newValue !== 'null') window.otherStart = true; });
  });
  const active = await ctx.newPage();
  await active.goto(base + '/#setup');
  await active.fill('[name="nsub"]', '역사');
  await active.click(start); await active.waitForSelector('#remain',{state:'attached'});
  await page.waitForFunction(() => window.otherStart);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await click('#again'); await view('setup');
  await page.waitForSelector('#resume');
  assert.equal((await snapshot()).queue[0].title, '역사', '이전 결과 화면이 새 시험을 덮어씀');
  assert.equal(await active.getAttribute('body', 'data-view'), 'exam', '이전 결과 탭 때문에 시험 중단');
  await active.close();
  await page.reload({ waitUntil: 'domcontentloaded' });
  const after = await read('records');
  assert.equal(after.length, 2, '새로고침 후 기록 중복 또는 누락');
  assert.ok(after.some(rec => rec.id === before[0].id), '재시도 후 앞선 시험 기록 유실');
  const rec = after.find(x => x.id !== before[0].id);
  assert.deepEqual([rec.subject, rec.right, rec.score], ['과학', 4, 80], '복원한 답안의 실제 점수 불일치');
  // 성적 기록은 성공했지만 직후 임시 답안 정리에서 저장 오류가 나는 경우입니다.
  // 다시 열면 이미 저장한 시험을 재채점해 중복 기록을 만들지 않아야 합니다.
  await visit('setup'); await click('#resume'); await page.waitForSelector('#remain',{state:'attached'});
  await click('#submit'); await confirm(); await view('score');
  await page.fill('#paste', '12345');
  await page.fill('#mine', '12345');
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    window.commitGap = { saved: false, blocked: 0 };
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === 'md.examRun' && window.commitGap.saved) {
        window.commitGap.blocked++; throw new DOMException('저장 공간 부족', 'QuotaExceededError');
      }
      const result = write.call(this, key, value);
      if (this === localStorage && key === 'md.records') window.commitGap.saved = true;
      return result;
    };
  });
  await click('#grade-btn'); await page.waitForSelector('.scorebig');
  assert.ok(await page.evaluate(() => window.commitGap.blocked > 0), '성적 저장 직후 임시 답안 정리 오류 미재현');
  const committed = await read('records');
  assert.equal(committed.length, 3);
  assert.ok(committed.at(-1).id.length<=40, '새 성적 ID가 옛 백업의 길이 제한을 초과함');
  assert.ok((await snapshot())?.done.some(s=>!s.saved), '이전 임시 답안이 실제로 남아 있지 않음');
  await page.reload({ waitUntil: 'domcontentloaded' }); await view('records');
  await visit('setup');
  assert.equal(await page.locator('#resume').count(), 0, '이미 저장한 시험의 채점 임시 답안이 다시 나타남');
  assert.deepEqual(await read('records'), committed, '복구 뒤 성적이 중복 또는 변경됨');
  // 이전 버전의 임시 답안에는 공통 저장 ID가 없습니다. 새 기록을 만들기 전에 ID를
  // 먼저 저장해야 성적만 저장된 상태에서도 같은 답안을 다시 채점하지 않습니다.
  await visit('setup'); await page.fill('[name="nsub"]','옛 시험'); await click(start);
  await page.waitForSelector('#remain',{state:'attached'});
  await click('#submit'); await confirm(); await view('score');
  await page.evaluate(() => {
    const d=JSON.parse(localStorage.getItem('md.examRun'));
    for(const s of [...d.run.queue,...d.run.done]) delete s.recordId;
    localStorage.setItem('md.examRun',JSON.stringify(d));
  });
  await page.reload({ waitUntil:'domcontentloaded' }); await view('score');
  await page.fill('#paste','12345'); await page.fill('#mine','12345');
  await page.evaluate(() => {
    const write=Storage.prototype.setItem;
    window.legacy={ blocked:0, saved:false };
    Storage.prototype.setItem=function(k,v) {
      if(this===localStorage && k==='md.examRun' && window.legacy.saved) { window.legacy.blocked++; throw new DOMException('full','QuotaExceededError'); }
      const result=write.call(this,k,v);
      if(this===localStorage && k==='md.records') window.legacy.saved=true;
      return result;
    };
  });
  await click('#grade-btn'); await page.waitForSelector('.scorebig');
  const legacySaved=await read('records'), legacyDraft=await snapshot();
  assert.equal(legacySaved.length,4);
  assert.equal(legacyDraft.done[0].recordId,legacySaved.at(-1).id,'옛 임시 답안에 저장 ID 없음');
  assert.ok(await page.evaluate(()=>window.legacy.blocked>0));
  await page.reload({waitUntil:'domcontentloaded'}); await view('records');
  await visit('setup'); assert.equal(await page.locator('#resume').count(),0);
  assert.deepEqual(await read('records'),legacySaved);
  // 배포 중 구버전은 이름을 md.name에만 저장했습니다. 진행 답안에만 이어 주되,
  // 사용자가 지운 값이나 새 시험에는 예전 성명을 다시 넣지 않습니다.
  await click('#f [data-m="suneung"]'); await page.selectOption('[name="scope"]','one');
  await page.selectOption('[name="subject"]','hist'); await page.selectOption('[name="omr"]','digital');
  await click(start); await page.waitForSelector('#nm');
  await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun'));const s=d.run.queue[0];delete s.recordId;delete s.name;localStorage.setItem('md.name',JSON.stringify('가상 옛 성명'));localStorage.setItem('md.examRun',JSON.stringify(d));});
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForSelector('#nm');
  assert.equal(await page.inputValue('#nm'),'가상 옛 성명','구버전 진행 답안의 성명 유실');
  await page.fill('#nm','');
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForSelector('#nm');
  assert.equal(await page.inputValue('#nm'),'','직접 지운 성명을 저장된 옛 이름으로 되살림');
  await click('#stop'); await confirm(); await view('home');
  await visit('setup'); await click(start); await page.waitForSelector('#nm');
  assert.equal(await page.inputValue('#nm'),'','새 시험에 이전 수험생 성명을 미리 채움');


  assert.deepEqual(errors, []);
  console.log('EXAM RECOVERY OK');
} finally {
  await browser.close();
}
