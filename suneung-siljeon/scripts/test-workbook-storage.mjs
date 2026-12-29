// 문제집의 날짜 계산과 저장 안전성을 합성 자료로 확인합니다. 서버·AI·실제 사용자 저장소는 사용하지 않습니다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { answerMatches, dueToday, MAX_QUESTIONS, needsRetry, newQuestion, orderDue, recordTry,
  rotateQueue, validBook } from '../public/js/lib/workbook.js';
import { validBackupEntry } from '../public/js/lib/backup-data.js';
import { merge3, shape, SPEC } from '../public/js/lib/merge-kv.js';

const day = '2026-12-29';
const reviewDates = ['2026-12-30','2027-01-02','2027-01-09','2027-01-23',''];
const question = { prompt:'2 × 4의 값은?', choices:['4','8','10'], answer:'2', concept:'곱셈' };
const variant = { prompt:'2 × 6의 값은?', choices:[], answer:'12', concept:'곱셈' };
const make = (id, raw = question) => newQuestion(raw, { id, subject:'수학', day });
const original = make('original');
const second = make('second', variant);
const failed = recordTry(original, '1', day);

await test('반복 오답을 뒤로 보내고 마지막 정답 전까지 미해결로 유지', () => {
  let q = original;
  for (let i = 0; i < 15; i++) {
    q = recordTry(q, '1', day);
    assert.ok(needsRetry(q) && dueToday(q, day));
    assert.deepEqual(rotateQueue([q.id,second.id,q.id], q, true), [second.id,q.id]);
  }
  assert.deepEqual([q.tries,q.misses,q.history.length,q.stage], [15,15,12,0]);
  assert.deepEqual(orderDue([second,q], day), [q,second]);
  assert.deepEqual(rotateQueue([q.id], q, false), []);
  assert.deepEqual(rotateQueue([q.id], recordTry(q, '②', day), true), []);
  assert.equal(recordTry(q, '4', day), null);
  assert.equal(recordTry(q, ' ', day), null);
  assert.equal(original.tries, 0);
});

await test('날짜가 바뀐 뒤에만 1·3·7·14일 간격으로 진급하고 다시 틀리면 초기화', () => {
  let q = failed, today = day;
  for (const [i, next] of reviewDates.entries()) {
    assert.ok(dueToday(q, today));
    q = recordTry(q, '2번', today);
    assert.deepEqual([q.stage,q.due,needsRetry(q)], [i + 1,next,false]);
    const again = recordTry(q, '2', today);
    assert.deepEqual([again.stage,again.due], [q.stage,next]);
    assert.equal(dueToday(again, today), false);
    if (next) today = next;
  }
  const missed = recordTry(q, '1', today);
  assert.deepEqual([missed.stage,missed.due,missed.misses], [0,today,2]);
  assert.equal(recordTry(original, '2', '2028-02-28').due, '2028-02-29');
});

await test('단답형 부호와 지수·단위 대소문자를 보존하고 선택형 번호만 정규화', () => {
  const item = make('units',{ prompt:'단위까지 쓰세요.', answer:'−4 m²', choices:[] });
  assert.ok(answerMatches(item, '-4 m²'));
  for (const answer of ['4 m²','-4 m2','-4 M²','-4']) assert.equal(answerMatches(item, answer), false);
  assert.ok(answerMatches(original,'２번'));
  assert.equal(recordTry(original, '2', '2026-02-29'),null);
});

await test('문제집과 반복 설정 백업은 읽을 수 있는 값만 허용', () => {
  const valid = v => validBackupEntry('md.workbook', v);
  assert.ok(valid(JSON.parse(JSON.stringify([failed,second]))));
  for (const value of [null, {}, [null], [original,original], [{ ...original, answer:'4' }],
    [{ ...failed, due:'2027-02-29' }], [{ ...failed, misses:2 }], [{ ...failed, parentId:original.id }]])
    assert.equal(valid(value), false);
  assert.ok(validBackupEntry('md.bookRepeat', false));
  assert.equal(validBackupEntry('md.bookRepeat', 'false'), false);
});
await test('복원 가능한 선택형 정답은 표시된 번호와 일치하게 채점', () => {
  const imported = { ...original, answer:'２번' };
  assert.ok(!validBackupEntry('md.workbook', [imported]) || answerMatches(imported, '2'));
});
await test('개념 칸의 잘못된 자료형 거부', () => {
  assert.equal(validBackupEntry('md.workbook', [{ ...original, concept:{} }]), false);
});
await test('백업 풀이 이력보다 적은 시도나 오답 수 거부', () => {
  for (const counts of [{ tries:0, misses:0 }, { tries:1, misses:0 }])
    assert.equal(validBackupEntry('md.workbook', [{ ...failed, ...counts }]), false);
});

await test('서로 다른 기기에서 고친 문항과 새 변형을 ID별로 병합', () => {
  const baseline = [original,second], base = shape(SPEC.workbook, baseline);
  const extra = { ...make('child', { ...variant, prompt:'6 + 6의 값은?' }), parentId:original.id };
  const solved = recordTry(second,'12',day);
  for (const newer of [false,true]) {
    const merged = merge3(SPEC.workbook, [failed,second], [original,solved,extra], base, newer);
    assert.ok(validBook(merged));
    assert.deepEqual(merged, [failed,solved,extra]);
    const deleted = merge3(SPEC.workbook, [original], [failed,second], base, newer);
    assert.deepEqual(deleted, [failed]);
  }
});

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
const origin = 'http://localhost';
const call = (page, name, ...args) => page.evaluate(([name,args]) => window.book[name](...args), [name,args]);
const read = page => call(page, 'workbookData');
const add = (page, values, parent) => call(page, 'saveQuestions', values, '수학', parent);
const update = (page, before, next) => call(page, 'updateQuestion', before, next);
const raw = page => page.evaluate(() => localStorage.getItem('md.workbook'));
const replace = (page, value) => page.evaluate(v => localStorage.setItem('md.workbook', v), value);

async function profile(name, run) {
  await test(name, async () => {
    const ctx = await browser.newContext({ serviceWorkers:'block', timezoneId:'Asia/Seoul' });
    const errors = [];
    try {
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) { errors.push('외부 요청'); return route.abort(); }
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:'<!doctype html><main id="app"></main>' });
        if (url.pathname === '/js/config.js') return route.fulfill({ contentType:'text/javascript', body:'export const CONFIG={};' });
        const file = path.resolve(root, '.' + url.pathname);
        return file.startsWith(root) ? route.fulfill({ path:file }) : route.abort();
      });
      const tab = async () => {
        const p = await ctx.newPage();
        p.on('pageerror', e => errors.push(e.message));
        await p.clock.setFixedTime(new Date(day + 'T12:00:00+09:00'));
        await p.goto(origin);
        await p.evaluate(async () => { window.book = await import('/js/domain/workbook.js'); });
        return p;
      };
      await run(await tab(), tab);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

try {
  await profile('원문 재시도·변형 정답·반복 설정을 새 탭에서도 서로 독립적으로 보존', async (a, tab) => {
    const keep = { 'md.examRun':'{"marks":{"1":"4"}}', 'md.records':'[{"id":"mock"}]', 'md.notes':'{"mock:1":{"tries":3}}' };
    await a.evaluate(rows => { for (const [k,v] of Object.entries(rows)) localStorage.setItem(k,v); }, keep);
    assert.equal(await call(a,'repeatMisses'), true);
    assert.equal(await call(a,'setRepeat',false), true);
    const first = (await add(a,[{ ...question, files:[{ data:'synthetic' }], imageData:'synthetic' }])).saved[0];
    assert.equal('files' in first || 'imageData' in first, false);
    let q = first;
    for (const answer of ['1','3']) q = (await update(a,q,recordTry(q,answer,day))).updated;
    assert.ok((await add(a,[variant],first)).error);
    const child = (await add(a,[variant],q)).saved[0];
    assert.equal(child.parentId,q.id);
    await update(a,child,recordTry(child,'12',day));
    const b = await tab();
    assert.equal(await call(b,'repeatMisses'), false);
    const saved = await read(b);
    assert.deepEqual(saved.wrong, [q]);
    assert.deepEqual(saved.due, [q]);
    assert.equal(saved.items.find(item => item.id === child.id).due, '2026-12-30');
    assert.equal(q.misses,2);
    assert.ok((await update(b,q,recordTry(q,'2',day))).updated);
    assert.deepEqual((await read(a)).wrong, []);
    assert.equal((await read(a)).items.length, 2);
    const after = await b.evaluate(keys => Object.fromEntries(keys.map(k => [k,localStorage.getItem(k)])), Object.keys(keep));
    assert.deepEqual(after,keep);
  });

  await profile('저장한 복습일의 한국 시각 자정부터 노출하고 마지막 정답 후에는 종료', async a => {
    await add(a,[question]);
    for (const next of reviewDates) {
      const q = (await read(a)).due[0];
      const { updated } = await update(a,q,recordTry(q,'2',q.due));
      assert.equal(updated.due,next);
      const midnight = Date.parse((next || '2030-01-01') + 'T00:00:00+09:00');
      await a.clock.setFixedTime(new Date(midnight - 1));
      assert.deepEqual((await read(a)).due, []);
      await a.clock.setFixedTime(new Date(midnight));
      assert.deepEqual((await read(a)).due, next ? [updated] : []);
    }
  });

  await profile('실패한 묶음과 중복·한도 초과 저장은 기존 데이터에 영향을 주지 않음', async a => {
    await add(a,[question]);
    const before = await raw(a);
    const group = Array.from({ length:9 }, (_,i) => ({ ...variant, prompt:'수학 문제 '+i }));
    for (const batch of [[], [question], [variant,variant], [variant,{ ...question, answer:'' }], group]) {
      assert.ok((await add(a,batch)).error);
      assert.equal(await raw(a),before);
    }
    assert.equal((await add(a,group.slice(0,8))).saved.length,8);
    const full = Array.from({ length:MAX_QUESTIONS }, (_,i) => ({ ...original, id:'p'+i, prompt:'합성 문항 '+i }));
    await replace(a,JSON.stringify(full));
    assert.ok((await add(a,[variant])).error);
    assert.equal(await raw(a),JSON.stringify(full));
  });

  await profile('같은 문제를 두 탭에서 동시에 풀면 늦은 저장을 거절하고 별도 추가는 둘 다 보존', async (a,tab) => {
    const b = await tab();
    await Promise.all([add(a,[question]),add(b,[variant])]);
    const rows = (await read(a)).items;
    assert.equal(rows.length,2);
    const q = rows.find(item => item.prompt === question.prompt);
    const results = await Promise.all([update(a,q,recordTry(q,'1',day)), update(b,q,recordTry(q,'2',day))]);
    assert.equal(results.filter(r => r.error).length,1);
    assert.deepEqual((await read(a)).items.find(item => item.id === q.id),results.find(r => r.updated).updated);
    assert.equal(await raw(a),await raw(b));
  });

  await profile('동일 ID·버전의 정답을 다른 탭에서 교체한 뒤 늦은 채점·변형을 차단', async (a,tab) => {
    const b = await tab();
    const q = (await add(a,[question])).saved[0];
    for (const edited of [{ ...q, answer:'3' }, { ...q, prompt:'2 × 5의 값은?', answer:'3' }]) {
      const replaced = JSON.stringify([edited]);
      await replace(b,replaced);
      assert.ok((await update(a,q,recordTry(q,'2',day))).error);
      assert.ok((await add(a,[variant],q)).error);
      assert.equal(await raw(b),replaced);
    }
  });

  await profile('원문을 직접 삭제해도 변형의 답안과 복습일은 유지', async a => {
    const q = (await add(a,[question])).saved[0];
    const child = (await add(a,[variant],q)).saved[0];
    const { updated } = await update(a,child,recordTry(child,'12',day));
    assert.ok((await update(a,q,null)).items);
    const all = (await read(a)).items;
    assert.equal(all.length,1);
    assert.deepEqual(all[0],{ ...updated, parentId:'', version:updated.version + 1 });
    assert.ok((await update(a,updated,recordTry(updated,'10',day))).error);
  });

  await profile('저장소 읽기 실패를 빈 문제집으로 오인하지 않음', async a => {
    await add(a,[question]);
    const before = await raw(a);
    const blocked = await a.evaluate(async q => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'md.workbook') throw new DOMException('합성 읽기 실패','SecurityError');
        return get.call(this,key);
      };
      try {
        const invalid = window.book.workbookData().invalid;
        return !!invalid && !!(await window.book.saveQuestions([q],'수학')).error;
      } finally { Storage.prototype.getItem = get; }
    }, variant);
    assert.ok(blocked);
    assert.equal(await raw(a),before);
  });

  await profile('저장 공간 부족 시 신규 문제·풀이·반복 설정 모두 실패를 알리고 원본 보존', async a => {
    const q = (await add(a,[question])).saved[0], before = await raw(a);
    await a.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'md.workbook' || key === 'md.bookRepeat') throw new DOMException('합성 한도','QuotaExceededError');
        return set.call(this,key,value);
      };
    });
    assert.ok((await add(a,[variant])).error);
    assert.ok((await update(a,q,recordTry(q,'1',day))).error);
    assert.equal(await call(a,'setRepeat',false), false);
    assert.equal(await call(a,'repeatMisses'), true);
    assert.equal(await raw(a),before);
    assert.deepEqual((await read(a)).items,[q]);
  });

  await profile('저장 대기 중 계정 교체와 같은 계정 재로그인 모두 차단', async a => {
    for (const changeOwner of [true,false]) {
      const rejected = await a.evaluate(async ([q,changeOwner]) => {
        localStorage.setItem('md.owner','profile-a');
        let pending;
        await navigator.locks.request('md-workbook', () => {
          pending = window.book.saveQuestions([q],'수학');
          if (changeOwner) localStorage.setItem('md.owner','profile-b');
          else window.dispatchEvent(new Event('md-user'));
        });
        return !!(await pending).error;
      },[question,changeOwner]);
      assert.ok(rejected);
      assert.equal(await raw(a),null);
    }
  });

  for (const [name, value] of [['잘린 JSON','[{"id":'], ['null 값','null'], ['객체','{}'], ['비정상 항목','[{}]']]) {
    await profile('읽지 못한 문제집 보존 · ' + name, async a => {
      await replace(a, value);
      const data = await read(a), result = await add(a,[question]);
      assert.deepEqual([!!data.invalid,!!result.error,(await raw(a)) === value], [true,true,true]);
    });
  }
} finally { await browser.close(); }
