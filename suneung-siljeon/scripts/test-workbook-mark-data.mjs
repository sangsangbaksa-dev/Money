// 합성 문제집에서 재시험을 한 번만 저장하고, 충돌과 저장 실패 때 이전 자료를 지키는지 검사합니다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { newQuestion, recordTry, validBook } from '../public/js/lib/workbook.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers:'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== origin || req.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push(req.method() + ' ' + u.pathname);
      return route.abort();
    }
    if (u.pathname === '/') return route.fulfill({ contentType:'text/html',body:'<main id="app"></main>' });
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType:'text/javascript',body:'export const CONFIG={}' });
    const file = path.resolve(root,'.'+u.pathname);
    return file.startsWith(root) ? route.fulfill({ path:file }) : route.abort();
  });
  await page.goto(origin);
  await page.clock.setFixedTime(new Date('2028-03-01T09:00:00Z'));
  const q = id => newQuestion({ prompt:id + '번. 5 + 7의 값은?', answer:'12' },{ day:'2028-02-28',subject:'수학',id });
  const choice = { ...q('one'), choices:['11','12','13'], answer:'2', memo:'내 메모' };
  const previous = recordTry(choice, '1', '2028-02-29');
  const rows = [previous,q('two'),q('three'),q('four')];
  assert.ok(validBook(rows));
  await page.evaluate(async items => {
    window.api = await import('/js/domain/workbook.js');
    window.rows = items;
    localStorage.setItem('md.workbook',JSON.stringify(items));
    localStorage.setItem('md.records','[{"id":"preserve"}]');
    const put = Storage.prototype.setItem;
    window.writes = 0;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'md.workbook') {
        if (window.full) throw new DOMException('full','QuotaExceededError');
        window.writes++;
      }
      return put.call(this,key,value);
    };
  }, rows);
  const book = () => page.evaluate(() => JSON.parse(localStorage.getItem('md.workbook')));
  const rejects = await page.evaluate(async () => {
    const [a,b] = rows;
    const invalid = [
      [[],[]],[[a],[]],[[a],[' ']],[[a,b],['','']],[[a,a],['2','1']],[[a,b],['2',5]],
      [[a,b],['9','12']],[[b,a],['12','4']],[[a,b],['2','x'.repeat(81)]],
      [[a,{...b,id:'missing'}],['2','12']],[[a,b],new Array(2)]
    ];
    return Promise.all(invalid.map(args => api.gradeRetest(...args)));
  });
  assert.ok(rejects.every(x => x.error && !x.results));
  assert.deepEqual(await book(), rows);
  const quota = await page.evaluate(async () => {
    window.full = true;
    const r = await api.gradeRetest(rows, ['2','12','11','']);
    window.full = false;
    return r;
  });
  assert.match(quota.error,/저장 공간/);
  assert.deepEqual(await book(), rows);
  const paused = await page.evaluate(async () => {
    Object.defineProperty(navigator, 'locks', { configurable:true, value:{ request(name, fn) {
      return new Promise(resolve => { window.finishWrite = () => resolve(fn()); });
    } } });
    const task = api.gradeRetest(rows, ['2','12','11','']);
    window.dispatchEvent(new Event('md-user'));
    window.finishWrite();
    delete navigator.locks;
    return task;
  });
  assert.match(paused.error,/계정/);
  assert.deepEqual(await book(),rows);
  assert.equal(await page.evaluate(() => window.writes),0);
  const results = await page.evaluate(() => Promise.all([0,1].map(() =>
    api.gradeRetest([rows[2],rows[0],rows[1]],['11','②','  '])
  )));
  const good = results.filter(r => !r.error);
  assert.equal(good.length,1);
  assert.match(results.find(r => r.error).error,/다른 창/);
  const saved = await book();
  assert.ok(validBook(saved));
  assert.deepEqual(good[0].results,[saved[2],saved[0],null]);
  assert.equal(saved[2].history.at(-1).ok,false);
  assert.equal(saved[0].history.at(-1).ok,true);
  assert.deepEqual(saved[0].history[0],previous.history[0]);
  assert.equal(saved[0].version,previous.version+1);
  assert.equal(saved[0].memo,'내 메모');
  assert.deepEqual(saved[1],rows[1]);
  assert.deepEqual(saved[3],rows[3]);
  assert.equal(await page.evaluate(() => window.writes),1);
  assert.equal(await page.evaluate(() => localStorage.getItem('md.records')),'[{"id":"preserve"}]');
  const corrupt = await page.evaluate(async () => {
    localStorage.setItem('md.workbook','[');
    const r = await api.gradeRetest([rows[3]],['12']);
    return [r.error,localStorage.getItem('md.workbook')];
  });
  assert.match(corrupt[0],/보존/);
  assert.equal(corrupt[1],'[');
  assert.deepEqual(errors,[]);
  console.log('OK 재시험 한 번 저장 · 문항 순서, 미채점, 기존 기록 보존, 계정 변경, 동시 제출, 공간 부족, 손상된 자료');
} finally { await browser.close(); }
