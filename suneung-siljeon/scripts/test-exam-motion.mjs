// 실제 시험 기록과 분리한 브라우저에서 소개 장면, 시험 시계와 감독관을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url()), f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (u.origin !== 'http://localhost' || !f.startsWith(root)) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    return r.fulfill({ path: f });
  });
  await p.goto('http://localhost/intro.html');
  await p.waitForSelector('#stage #paper-note');
  const hold = p.locator('#stage-hold');
  assert.equal(await hold.getAttribute('data-action'), 'play');
  assert.equal(await p.locator('#stage video, #stage image, [data-scene], #stage-sound').count(),0);
  assert.equal(await p.locator('#paper-note').getAttribute('opacity'),'1.000');
  await hold.click();
  assert.equal(await hold.getAttribute('data-action'), 'pause');
  await hold.click();
  assert.equal(await hold.getAttribute('data-action'), 'play');
  const phases = await p.evaluate(async()=>{
    const {drawSheet,STILL,PERIOD} = await import('/intro/stage.js');
    const host=document.createElement('div'),draw=drawSheet(host);
    return [0,4.9,STILL,PERIOD].map(t=>{
      draw(t);
      return {
        pen: +host.querySelector('#sheet-pen').getAttribute('opacity'),
        marks: host.querySelectorAll('.answer-stroke[stroke-dashoffset="0.000"]').length,
        grades: host.querySelectorAll('.grade-stroke[stroke-dashoffset="0.000"]').length,
        note: +host.querySelector('#paper-note').getAttribute('opacity')
      };
    });
  });
  assert.equal(phases[1].pen,1);
  assert.ok(phases[1].marks>phases[0].marks);
  assert.deepEqual(phases[2],{pen:0,marks:6,grades:6,note:1});
  assert.deepEqual(phases[3],phases[0]);

  await p.goto('http://localhost/#setup');
  await p.waitForSelector('#f');
  await p.evaluate(async () => {
    const { startRun } = await import('/js/exam/session.js');
    const { S } = await import('/js/core/state.js');
    startRun('suneung', { sys:'y28', scope:'one', subject:'kor', omr:'digital', prep:'300', voice:'off', noise:'off', events:'on' });
    window.session = S.run.queue[0];
  });
  await p.waitForSelector('#nowstart');
  assert.equal(await p.locator('#phase').textContent(), '본령까지');
  await p.click('#nowstart');
  await p.evaluate(() => {
    session.t0 = Date.now() - 2400000;
    session.evAt = [2400];
    document.querySelector('#banner').hidden = true;
  });
  await p.waitForSelector('#banner .proctor-sign');
  assert.equal(await p.locator('#phase').textContent(), '남은 시간');
  const fraction = await p.locator('#pbar').evaluate(el => el.offsetWidth / el.parentElement.offsetWidth);
  assert.ok(Math.abs(fraction - .5) < .02);
  assert.equal(await p.locator('#omr .sign .proctor-sign path').getAttribute('stroke-dashoffset'), '0');
  assert.equal(await p.evaluate(() => Object.keys(session.marks).length), 0);
  await p.evaluate(async () => { (await import('/js/exam/guard.js')).suddenEvent(session, false); });
  assert.equal(await p.locator('#banner .proctor-sign').count(), 0);
  assert.deepEqual(errors, []);
  console.log('EXAM MOTION OK');
} finally { await browser.close(); }
