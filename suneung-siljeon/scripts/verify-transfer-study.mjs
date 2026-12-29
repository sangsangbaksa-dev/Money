// node suneung-siljeon/scripts/verify-transfer-study.mjs <기존 public> <새 public>
// 두 빌드를 별도 출처로 열어 파일 이동을 검증합니다. 실제 로그인과 네트워크 연결은 사용하지 않습니다.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const roots = process.argv.slice(2);
assert.equal(roots.length, 2, '기존 public과 새 public 경로를 순서대로 지정하세요.');
const bundles = new Map();
for (const arg of roots) {
  const root = realpathSync(arg);
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const link = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["']/i);
  assert.ok(link, '앱 index.html의 대표 주소 누락');
  const { origin, protocol } = new URL(link[1]);
  assert.equal(protocol, 'https:');
  bundles.set(origin, root);
}
assert.equal(bundles.size, 2, '기존 주소와 새 주소가 같아 저장소 구분을 검증할 수 없습니다.');
const [oldSite, newSite] = bundles.keys();
const errors = [];
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
async function profile() {
  const ctx = await browser.newContext({ serviceWorkers: 'block', offline: true, acceptDownloads: true,
    timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(8000);
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  ctx.on('response', res => {
    const url = new URL(res.url());
    if (/^https?:$/.test(url.protocol) && !bundles.has(url.origin)) errors.push('외부 응답이 수신됨');
  });
  await ctx.routeWebSocket('**/*', socket => socket.close());
  await ctx.route('**/*', route => {
    const request = route.request();
    const { origin, pathname } = new URL(request.url());
    const root = bundles.get(origin);
    if (!root || request.method() !== 'GET') return route.abort();
    if (pathname === '/js/config.js') return route.fulfill({
      contentType: 'application/javascript', body: 'export const CONFIG = {};'
    });
    if (pathname === '/seed.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + path.sep) || !/\.(?:html|css|js|svg|png|webp|woff2)$/.test(file)
      || !existsSync(file) || !realpathSync(file).startsWith(root + path.sep)) return route.abort();
    return route.fulfill({ path: file });
  });
  return ctx;
}

const record = (id, score) => ({ id, date: '2026-12-25', subject: '수학', title: '합성 ' + id, score,
  max: 100, total: 30, wrong: [{ q: 1, a: '2', k: '3', s: false }], memo: '첫 줄\n복습할 문항' });
const initial = {
  mig: 1, seenWelcome: true, naesinPreview: true,
  cfg: { sys: 'y28', scope: 'fourth', subject: 'hist', omr: 'digital', real: '0', prep: '0', noise: 'off', voice: 'off' }
};
async function setLocal(page, data) {
  await page.evaluate(obj => {
    for (const [k, v] of Object.entries(obj)) localStorage.setItem('md.' + k, JSON.stringify(v));
  }, data);
}
async function seeded(ctx, site, data) {
  const page = await ctx.newPage();
  await page.goto(site + '/seed.html');
  assert.equal(await page.evaluate(() => localStorage.length), 0, '별도 저장소가 비어 있지 않음');
  await setLocal(page, { ...initial, ...data });
  return page;
}
const read = (page, ...keys) => page.evaluate(names =>
  Object.fromEntries(names.map(k => [k, JSON.parse(localStorage.getItem('md.' + k))])), keys);
const mark = answer => `#omr .b[data-q="1"][data-v="${answer}"]`;
async function leaveExam(page, site, answer) {
  await page.goto(site + '/#setup');
  await page.locator('#f button[type="submit"]').click();
  await page.locator(mark(answer)).click();
  await page.locator(mark(answer) + '.on').waitFor();
  await page.evaluate(() => { location.hash = 'lf-backup'; });
  await page.locator('#lfbExport').waitFor();
  const { examRun } = await read(page, 'examRun');
  assert.deepEqual(examRun.run.queue[0].marks[1], [answer]);
  return examRun;
}

const study = seconds => [{ date: '2026-12-25', subject: '수학', sec: seconds }];
const source = {
  records: [record('source', 87.5)], study: study(1700), goals: { dday: { date: '2027-11-18' } },
  notes: { source: '풀이를 다시 보기' }, 'key.수학 연습': { 1: '3' }
};
const target = {
  records: [record('target', 91)], study: study(800),
  exams: [{ date: '2027-03-25', name: '새 주소에만 있는 일정' }]
};
const device = tag => ({
  owner: 'local-person', uid: 'private-device-' + tag, name: 'private-name-' + tag,
  studyRun: { label: 'private-timer-' + tag }, reviewDraft: { label: 'private-draft-' + tag },
  'ai2.mental': { memo: 'private-memo-' + tag }
});
const same = async (page, wanted) => assert.deepEqual(await read(page, ...Object.keys(wanted)), wanted);
const rows = obj => Object.fromEntries(Object.entries(obj).map(([key, val]) => ['md.' + key, JSON.stringify(val)]));

function checkBackup(file, expected) {
  const json = JSON.parse(file.buffer);
  assert.equal(json.app, 'suneungsiljeon');
  assert.equal(json.version, 1);
  assert.equal(json.count, Object.keys(json.data).length);
  for (const [k, v] of Object.entries(rows(expected))) assert.equal(json.data[k], v, k);
  for (const k of [...Object.keys(device('')), 'examRun']) assert.ok(!Object.hasOwn(json.data, 'md.' + k), k);
  assert.doesNotMatch(file.buffer.toString(), /private-|local-person/);
  return json;
}

async function downloaded(page, action, before = false) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  const name = download.suggestedFilename();
  assert.match(name, before ? /-before-restore\.json$/ : /-backup-\d{4}-\d\d-\d\d\.json$/);
  const buffer = readFileSync(await download.path());
  return { name, buffer, mimeType: 'application/json' };
}
async function choose(page, file) {
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#lfbPick').click()]);
  await picker.setFiles(file);
}
const accept = page => page.locator('.dlg [data-a="1"]').click();
async function preview(page, file) {
  await choose(page, file);
  const dialog = page.locator('.dlg');
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /시험 기록 1개.*항목이 파일 내용으로 바뀌/);
}
async function restore(page, file, previous) {
  assert.ok(await page.locator('#lfbSafe').isChecked(), '복원 전 자동 백업 기본 선택 누락');
  await preview(page, file);
  await same(page, previous);
  const [backup] = await Promise.all([
    downloaded(page, () => accept(page), true),
    page.waitForEvent('load')
  ]);
  await page.locator('#lfbExport').waitFor();
  checkBackup(backup, previous);
  return backup;
}

async function resume(page, answer, run) {
  await page.evaluate(() => { location.hash = 'setup'; });
  await page.locator('#resume').click();
  await page.locator(mark(answer) + '.on').waitFor();
  const { examRun } = await read(page, 'examRun');
  const before = run.run.queue[0], after = examRun.run.queue[0];
  assert.ok(Number.isFinite(before.t0));
  assert.equal(after.t0, before.t0);
  assert.deepEqual(after.marks, before.marks);
}

async function showRecord(page, expected) {
  await page.evaluate(() => { location.hash = 'records'; });
  const summary = page.locator('details.rec > summary');
  await summary.first().waitFor();
  assert.equal(await summary.count(), 1);
  const text = await summary.innerText();
  assert.ok(text.includes(expected.title) && text.includes(expected.score + '/' + expected.max));
  await page.evaluate(() => { location.hash = 'lf-backup'; });
  await page.locator('#lfbExport').waitFor();
}

async function transfer(ctx) {
  const a = await seeded(ctx, oldSite, { ...source, ...device('old') });
  const original = { ...device('old'), examRun: await leaveExam(a, oldSite, 2) };
  await same(a, { ...source, ...original });
  const file = await downloaded(a, () => a.locator('#lfbExport').click());
  const json = checkBackup(file, source);
  assert.ok(!Object.hasOwn(json.data, 'md.exams'));
  const b = await seeded(ctx, newSite, { ...target, ...device('new') });
  const pending = { ...device('new'), examRun: await leaveExam(b, newSite, 4) };
  await same(b, { ...target, ...pending, notes: null });
  await preview(b, file);
  await b.locator('.dlg [data-a="0"]').click();
  await same(b, { ...target, ...pending, notes: null });

  const safety = await restore(b, file, target);
  const merged = { ...source, exams: target.exams };
  await same(b, { ...merged, ...pending });
  await showRecord(b, source.records[0]);
  await same(a, { ...source, ...original });
  // 복원 시 항목별로 덮어씁니다. 안전 사본에 없는 항목은 되돌릴 때도 남습니다.
  await restore(b, safety, merged);
  await same(b, { ...source, ...target, ...pending });
  await showRecord(b, target.records[0]);
  await resume(b, 4, pending.examRun);
  await resume(a, 2, original.examRun);
  console.log('  OK  기존 주소 원본 · 실제 파일 전송 · 취소 · 복원 전 사본 재사용 · 양쪽 OMR 이어 풀기');
  return file;
}

// 본인 확인 정보가 파일에 실리지 않으므로 계정 전환 중 늦은 가져오기와 기기 필드 보호를 시험합니다.
async function guards(ctx, file) {
  const local = { ...target, ...device('second'), examRun: { run: { queue: [{ marks: { 1: [5] } }] } } };
  const p = await seeded(ctx, newSite, local);
  await p.goto(newSite + '/#lf-backup');
  await p.locator('#lfbExport').waitFor();
  const peer = await ctx.newPage();
  await peer.goto(newSite + '/seed.html');

  const bytes = JSON.parse(file.buffer);
  const withData = obj => {
    const data = { ...bytes.data, ...rows(obj) };
    const buffer = Buffer.from(JSON.stringify({ ...bytes, count: Object.keys(data).length, data }));
    return { ...file, buffer };
  };
  await choose(p, withData({ study: [{ date: '잘못된 날짜', sec: 600 }] }));
  await p.locator('#lfbMsg').filter({ hasText: '깨져' }).waitFor();
  await same(p, { ...local, notes: null });

  await preview(p, file);
  const synced = { records: [record('recent', 92)] };
  await setLocal(peer, synced);
  await accept(p);
  await p.locator('#lfbMsg').filter({ hasText: '바뀌' }).waitFor();
  await same(p, { ...local, ...synced, notes: null });

  await preview(p, file);
  const other = { owner: 'other-person', records: [record('other', 79)] };
  await setLocal(peer, other);
  await accept(p);
  await p.locator('.toast').filter({ hasText: '복원을 중단' }).waitFor();
  await same(p, { ...local, ...other, notes: null });
  await peer.close();
  console.log('  OK  손상 항목 · 다른 탭의 새 기록 · 확인 중 사용자 변경 시 복원 중단');

  // 오래된 사본에 진행 중인 시험이나 기기 전용 값이 들어 있더라도 가져오지 않습니다.
  await setLocal(p, local);
  await p.reload();
  await p.locator('#lfbExport').waitFor();
  await restore(p, withData({ ...device('foreign'), owner: 'foreign-user', examRun: 'foreign-run' }), target);
  await same(p, { ...local, ...source });
  console.log('  OK  이전 파일의 타인 식별값 · 상담 글 · 진행 중 시험 및 타이머 제외');
}

// 처음 접속한 새 주소에도 원래 점수가 보이고 진행 중인 시험은 넘어오지 않아야 합니다.
async function cleanStart(ctx, file) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(newSite + '/#lf-backup');
  await p.locator('#lfbExport').waitFor();
  await same(p, { records: null, study: null, examRun: null, owner: null });
  const safety = await restore(p, file, {});
  const original = JSON.parse(safety.buffer).data;
  assert.ok(!Object.hasOwn(original, 'md.records'));
  await same(p, { ...source, examRun: null, owner: null, name: null, 'ai2.mental': null });
  await showRecord(p, source.records[0]);
  console.log('  OK  새 주소 첫 방문 · 390px 분석 화면에서 기록 이름과 점수 확인');
}

try {
  const first = await profile();
  const file = await transfer(first);
  await first.close();
  const second = await profile();
  await guards(second, file);
  await second.close();
  const mobile = await profile();
  await cleanStart(mobile, file);
  await mobile.close();
  assert.deepEqual(errors, [], '앱 실행 오류');
  console.log('TRANSFER STUDY OK · 격리 프로필 3개 · 외부 통신 차단 · 실제 로그인과 서버 동기화 제외');
} finally {
  await browser.close();
}
