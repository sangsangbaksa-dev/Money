// 실제 데이터 관리 화면을 빈 브라우저에서 검사합니다. 계정·외부 요청·실제 기록은 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buffer } from 'node:stream/consumers';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await ctx.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin !== base) return r.abort();
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>' });
    if (pathname === '/config.js') return r.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG = {};' });
    const file = path.resolve(root, '.' + pathname);
    return file.startsWith(root) && file.endsWith('.js') ? r.fulfill({ path: file, contentType: 'application/javascript' }) : r.abort();
  });
  await page.goto(base + '/#lf-backup');
  await page.waitForSelector('#lfbExport');
  await page.evaluate(async () => {
    const { store } = await import('./core/store.js');
    const { render } = await import('./core/router.js');
    localStorage.setItem('md.owner', '"private-id"');
    localStorage.setItem('md.name',JSON.stringify('가상 이전 성명'));
    store.set('cards', [{ id: 'old', front: '이전' }]);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (window.blockDiary && key === 'md.lf.diary') throw new DOMException('full', 'QuotaExceededError');
      if (window.blockCards && key === 'md.cards') throw new DOMException('full', 'QuotaExceededError');
      if (window.failRestore && key === 'md.todos' && value.includes('new')) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
    window.blockCards = true;
    store.set('cards', [{ id: 'old', front: '이전' }, { id: 'new', front: '최신' }]);
    store.set('lf.diary', { '2026-12-23': { p: '원본' } });
    localStorage.setItem('md.examRun', '"unfinished"');
    localStorage.setItem('md.focus', '{"start":1,"end":4102444800000}');
    localStorage.setItem('md.ai2.mental', '{"memo":"private"}');
    localStorage.setItem('md.aiCache', '{"cached":"private"}');
    localStorage.setItem('md.plusTrial', '100');
    render('lf-backup');
  });
  // 백업 화면에 들어온 뒤 새 답변이 도착해도 저장 전에 포함 사실을 알립니다.
  await page.evaluate(() => localStorage.setItem('md.lastAsk', JSON.stringify('가상 마지막 답변')));
  assert.match(await page.innerText('#app'), /실전쌤 마지막 답변/);
  const [out] = await Promise.all([page.waitForEvent('download'), page.click('#lfbExport')]);
  const file = JSON.parse((await buffer(await out.createReadStream())).toString());
  assert.deepEqual(JSON.parse(file.data['md.cards']).map(x => x.id), ['old', 'new']);
  assert.equal(file.count, Object.keys(file.data).length);
  assert.equal(JSON.parse(file.data['md.lastAsk']), '가상 마지막 답변');
  assert.ok(['md.owner','md.examRun','md.focus','md.ai2.mental','md.aiCache','md.plusTrial','md.name'].every(k => !Object.hasOwn(file.data,k)));
  assert.equal(await page.evaluate(async()=>(await import('/lib/account.js')).isSyncKey('name')),false);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('md.cards')).map(x => x.id)), ['old']);

  const upload = async data => {
    await page.locator('#lfbFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'markingday', version: 1, data })) });
    await page.locator('.dlg [data-a="1"]').waitFor();
  };
  await upload({ 'md.lastAsk': JSON.stringify('백업 안의 가상 답변') });
  const question = await page.innerText('.dlg');
  assert.match(question, /실전쌤 마지막 답변/);
  assert.doesNotMatch(question, /가상 마지막 답변|백업 안의 가상 답변/);
  await page.click('.dlg [data-a="0"]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md.lastAsk'))), '가상 마지막 답변');
  await page.uncheck('#lfbSafe');
  await page.evaluate(() => { window.blockCards = false; window.failRestore = true; });
  await upload({ 'md.cards': '[{"id":"replacement"}]', 'md.todos': '{"new":[]}', 'md.owner': '"different-user"', 'md.examRun': '"other-run"' });
  assert.doesNotMatch(await page.innerText('.dlg'), /실전쌤 마지막 답변/);
  await page.click('.dlg [data-a="1"]');
  await page.locator('#lfbMsg .lf-err').waitFor();
  assert.match(await page.textContent('#lfbMsg'), /기존 데이터는 유지/);
  const rolledBack = await page.evaluate(async () => {
    const { store } = await import('./core/store.js');
    return { visible: store.get('cards', []).map(x => x.id), saved: JSON.parse(localStorage.getItem('md.cards')).map(x => x.id), owner: localStorage.getItem('md.owner'), run: localStorage.getItem('md.examRun') };
  });
  assert.deepEqual(rolledBack, { visible: ['old', 'new'], saved: ['old'], owner: '"private-id"', run: '"unfinished"' });
  // 형식이 맞지 않는 전체 백업은 기존 시험 기록을 빈 목록으로 바꾸지 않습니다.
  await page.locator('#lfbFile').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'markingday', version: 1, data: { 'md.records': '{}', 'md.cards': '[{"id":"bad"}]' } })) });
  await page.locator('#lfbMsg .lf-err').waitFor(); assert.match(await page.textContent('#lfbMsg'), /깨져 있습니다/);
  assert.equal(await page.locator('.dlg').count(), 0);
  // 다른 계정으로 바뀐 뒤 이전 화면의 복원 확인을 누르면 데이터가 넘어가지 않습니다.
  await upload({ 'md.cards': '[{"id":"not-other-account"}]' });
  await page.evaluate(() => localStorage.setItem('md.owner', '"new-account"'));
  await page.click('.dlg [data-a="1"]');
  await page.locator('.toast').filter({hasText:'복원을 중단'}).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('md.cards')), '[{"id":"old","front":"이전"}]');
  await page.evaluate(() => localStorage.setItem('md.owner', '"private-id"'));
  // 파일을 읽는 동안 다른 계정으로 바뀌어도 간단 백업을 그 계정에 넣지 않아요.
  await page.evaluate(() => { location.hash = 'records'; });
  await page.locator('#imp').waitFor({state:'attached'});
  await page.evaluate(() => { const read = File.prototype.text; File.prototype.text = function() {
    const f = this; return new Promise(resolve => { window.releaseBackup = () => { File.prototype.text = read; read.call(f).then(resolve); }; });
  }; });
  await page.setInputFiles('#imp', { name:'records.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify([{id:'wrong-account',date:'2026-12-23',subject:'수학',score:100,max:100,total:30,wrong:[]}])) });
  await page.waitForFunction(() => !!window.releaseBackup);
  await page.evaluate(() => { localStorage.setItem('md.owner', '"new-account"'); window.releaseBackup(); });
  await page.locator('.toast').filter({hasText:'불러오기를 중단'}).waitFor();
  assert.ok(!(await page.evaluate(() => localStorage.getItem('md.records') || '')).includes('wrong-account'));
  await page.evaluate(() => { localStorage.setItem('md.owner', '"private-id"'); location.hash = 'lf-backup'; });
  await page.locator('#lfbExport').waitFor(); await page.uncheck('#lfbSafe');
  // 저장 공간을 확보한 뒤 같은 복원을 성공시키면 메모리 값도 새 값으로 바뀝니다.
  await page.evaluate(() => { window.failRestore = false; });
  await upload({ 'md.cards': '[{"id":"replacement"}]', 'md.todos': '{"new":[]}', 'md.owner': '"different-user"', 'md.examRun': '"other-run"', 'md.focus': '{"start":9}', 'md.ai2.mental': '{"memo":"other"}', 'md.name': JSON.stringify('다른 이름') });
  await page.click('.dlg [data-a="1"]');
  const result = await page.evaluate(async () => {
    const { store } = await import('./core/store.js');
    return { visible: store.get('cards', []).map(x => x.id), saved: JSON.parse(localStorage.getItem('md.cards')).map(x => x.id), owner: localStorage.getItem('md.owner'), run: localStorage.getItem('md.examRun') };
  });
  assert.deepEqual(result, { visible: ['replacement'], saved: ['replacement'], owner: '"private-id"', run: '"unfinished"' });
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.name'))),'가상 이전 성명');
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('md.focus'), localStorage.getItem('md.ai2.mental')]), ['{"start":1,"end":4102444800000}', '{"memo":"private"}']);
  const kept = await page.evaluate(async () => {
    const { store, runSync } = await import('./core/store.js');
    window.blockDiary = true;
    store.set('lf.diary', { memo: '최신 편집' });
    const failed = store.restore([['md.todos', '{"next":[]}']]);
    const failureState = [store.get('lf.diary', {}).memo, localStorage.getItem('md.todos')];
    const sync = await runSync();
    window.blockDiary = false;
    const success = store.restore([['md.todos', '{"next":[]}']]);
    return { failed, failureState, sync, success, diary: JSON.parse(localStorage.getItem('md.lf.diary')), todos: JSON.parse(localStorage.getItem('md.todos')) };
  });
  assert.deepEqual(kept, { failed: { ok: false, rollback: true }, failureState: ['최신 편집', '{"new":[]}'], sync: false, success: { ok: true }, diary: { memo: '최신 편집' }, todos: { next: [] } });
  const wiped = await page.evaluate(async () => {
    const { store } = await import('./core/store.js');
    const { wipeLocal } = await import('./lib/account.js');
    window.blockCards = true;
    store.set('cards', [{ id: 'private-card' }]);
    store.set('theme', 'dark');
    wipeLocal();
    return { cards: store.get('cards', []), theme: store.get('theme', ''), name: localStorage.getItem('md.name') };
  });
  assert.deepEqual(wiped, { cards: [], theme: 'dark', name: null }, '계정이 바뀌면 메모리 카드도 제거합니다.');
  assert.deepEqual(errors, []);
  console.log('BACKUP STORAGE OK · 메모리 백업, 계정·임시 시험 제외, 실패 시 원상 복구, 성공 시 최신 값');
} finally { await browser.close(); }
