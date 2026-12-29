// 실제 기록을 사용하지 않고 소개 예시의 답안지 모션과 방송의 독립 동작을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  p.setDefaultTimeout(7000);
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()), f = path.resolve(root, '.' + u.pathname);
    if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    return r.fulfill({ path: f });
  });
  await p.addInitScript(() => {
    const proto = AudioBufferSourceNode.prototype, { start, stop } = proto;
    window.soundLog = { starts: 0, stops: 0 };
    proto.start = function (...args) { soundLog.starts++; return start.apply(this, args); };
    proto.stop = function (...args) { soundLog.stops++; return stop.apply(this, args); };
  });
  const media = [];
  p.on('request', r => { if (/exam-(watch|hand|proctor|paper)\.webp|\.mp4/.test(r.url())) media.push(r.url()); });
  await p.goto('http://localhost/intro.html');
  const hold = p.locator('#stage-hold');
  await hold.waitFor();
  assert.equal(await p.locator('#stage img, #stage image, video, #stage-time, [data-scene], #stage-sound').count(),0);
  assert.match(await p.locator('h1').textContent(),/^실제 수험장처럼/);
  assert.equal(await hold.getAttribute('data-action'),'play');
  const position = () => p.locator('#sheet-pen').getAttribute('transform');
  const stationary = await position();
  await p.waitForTimeout(190);
  assert.equal(await position(),stationary);
  assert.equal(await p.locator('#paper-note').getAttribute('opacity'),'1.000');
  await p.emulateMedia({ reducedMotion:'no-preference' });
  await hold.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => document.querySelector('#stage-hold').dataset.action === 'pause');
  await hold.press('Space');
  assert.equal(await hold.getAttribute('data-action'),'play');
  assert.equal(await p.evaluate(() => soundLog.starts),0);
  // 동작을 직접 재생한 뒤 키보드로 잠시 멈춰도 위치가 바뀌지 않습니다.
  await p.reload();
  await hold.scrollIntoViewIfNeeded();
  await p.waitForFunction(v=>document.querySelector('#sheet-pen')?.getAttribute('transform') !== v,await position());
  await hold.press('Enter');
  const stopped = await position();
  await p.waitForTimeout(180);
  assert.equal(await position(), stopped);
  await hold.press('Space');
  await p.waitForFunction(v=>document.querySelector('#sheet-pen').getAttribute('transform') !== v,stopped);
  await p.evaluate(()=>dispatchEvent(new Event('pagehide')));
  const left = await position();
  await p.waitForTimeout(150);
  assert.equal(await position(),left);
  await p.evaluate(()=>dispatchEvent(new Event('pageshow')));
  await p.waitForFunction(v=>document.querySelector('#sheet-pen').getAttribute('transform') !== v,left);
  await p.emulateMedia({ reducedMotion:'reduce' });
  await p.waitForFunction(()=>document.querySelector('#paper-note').getAttribute('opacity')==='1.000');
  assert.equal(await p.evaluate(()=>soundLog.starts),0);
  await p.locator('#quick-listen').click();
  await p.waitForFunction(()=>document.querySelector('#quick-listen').getAttribute('aria-pressed')==='true');
  await p.locator('#quick-listen').click();
  await p.waitForFunction(()=>document.querySelector('#quick-listen').getAttribute('aria-pressed')==='false');
  assert.equal(await hold.getAttribute('data-action'),'play');
  assert.deepEqual(media,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS 첫 화면 정지·재생·키보드·생명주기·방송');
} finally { await browser.close(); }
