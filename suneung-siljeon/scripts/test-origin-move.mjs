// 이전 주소에서 진행 중인 작업·동기화·계정 변경을 가짜 데이터로 확인합니다.
import assert from 'node:assert/strict';
import { createOriginMover, originDestination } from '../public/js/core/origin-move.js';
const old = new URL('https://markingday.vercel.app/?practice=math&omr=transfer&start=08%3A40&code=private#setup');
assert.equal(originDestination(old), 'https://suneungsiljeon.vercel.app/?practice=math&omr=transfer&start=08%3A40#setup');
assert.equal(originDestination(new URL('https://markingday.vercel.app/#access_token=private&refresh_token=private')), 'https://suneungsiljeon.vercel.app/');
assert.equal(originDestination(new URL('https://markingday.vercel.app/?room=K7MP2QXA#room')), 'https://suneungsiljeon.vercel.app/?room=K7MP2QXA#room');
function fixture(options = {}) {
  let state = { busy: false, actor: 'u', epoch: 0, ok: true, synced: true, ...options }, events = [];
  const move = createOriginMover({ location: state.location || old, busy: () => state.busy, actor: () => state.actor,
    stable: () => { const e = state.epoch; return () => state.epoch === e; },
    confirm: async () => { events.push('confirm'); state.afterConfirm?.(state); return state.ok; },
    sync: async () => { events.push('sync'); state.afterSync?.(state); return state.synced; },
    notify: () => events.push('notice'), migrate: url => events.push(url), retry: () => events.push('retry'),
  });
  return { move, state, events };
}
{
  const { move, events, state } = fixture({ busy: true }); await move(); assert.deepEqual(events, ['retry']); state.busy = false;
  await move(); assert.deepEqual(events, ['retry','confirm','sync',originDestination(old)]);
  await move(); assert.equal(events.length, 4);
}
for (const [opts, expected] of [
  [{ ok: false }, ['confirm']],
  [{ actor: null }, ['confirm',originDestination(old)]],
  [{ synced: false }, ['confirm','sync','notice']],
  [{ afterConfirm: s => { s.actor = 'other'; } }, ['confirm','notice']],
  [{ afterConfirm: s => { s.epoch++; } }, ['confirm','notice']],
  [{ afterSync: s => { s.busy = true; } }, ['confirm','sync','notice']],
  [{ afterSync: s => { s.actor = null; } }, ['confirm','sync','notice']],
  [{ location: new URL('https://suneungsiljeon.vercel.app/') }, []],
]) { const { move, events } = fixture(opts); await move(); await move(); assert.deepEqual(events, expected); }
console.log('ORIGIN MOVE OK · consent, sync, account/active-work guard and auth-token isolation');

// 실제 앱의 기존 출처에서 안내가 나오고, 사용자가 결정할 때까지 이동하지 않습니다.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [], newRequests = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { if (location.hostname === 'markingday.vercel.app') localStorage.setItem('md.notes', JSON.stringify({ old: { memo: '가상 기기 자료' } })); });
  const origin = 'https://markingday.vercel.app';
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname === 'suneungsiljeon.vercel.app') { newRequests.push(u.href); return r.fulfill({ contentType: 'text/html', body: '<h1>이동 확인</h1>' }); }
    if (u.hostname === 'esm.sh') return r.fulfill({ contentType: 'application/javascript', headers: { 'access-control-allow-origin': origin }, body: `export const createClient = () => ({ auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: null } }) } });` });
    if (u.origin !== origin) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'application/javascript', body: "export const CONFIG={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fake'};" });
    const p = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (!p.startsWith(root + path.sep) && !p.startsWith(root)) return r.abort();
    return r.fulfill({ path: p }).catch(() => r.fulfill({ status: 404, body: '' }));
  });
  await page.goto(origin + '/#home');
  await page.getByRole('button', { name: '새 주소로 이동' }).waitFor({ timeout: 10000 });
  assert.equal(newRequests.length, 0);
  await page.getByRole('button', { name: '이 주소 유지' }).click();
  assert.equal(newRequests.length, 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md.notes')).old.memo), '가상 기기 자료');
  await page.reload();
  await page.getByRole('button', { name: '새 주소로 이동' }).click();
  await page.waitForURL('https://suneungsiljeon.vercel.app/**');
  assert.equal(newRequests.length, 1);
  assert.deepEqual(errors, []);
  console.log('ORIGIN MOVE BROWSER OK · old-site data kept until explicit agreement');
} finally { await browser.close(); }
