// node scripts/test-ambience.mjs [--browser]
// --browser는 smoke와 같은 Playwright를 사용하며, 실제 스피커로 재생하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { openBooklets } from '../public/js/lib/noise-effects.js';
import { loopPoints } from '../public/js/lib/noise-synth.js';

for (const sampleRate of [24000, 44100, 48000]) {
  for (const clock of [true, false]) {
    const length = sampleRate * 3;
    const data = Float32Array.from({ length }, (_, i) => Math.sin(i / 18));
    const b = { sampleRate, length, numberOfChannels: 1, getChannelData: () => data };
    const loop = loopPoints(b, clock);
    if (clock) assert.equal(loop.end - loop.start, 2);
    assert.equal(data[Math.round(loop.start * sampleRate)], data[Math.round(loop.end * sampleRate)]);
    assert.equal(loopPoints(b, clock), loop);
  }
}
const seats = Array.from({ length: 22 }, (_, i) => ({ dist: 1 + i % 3 }));
const short = { page4: { duration: .31 } };
const skip = () => assert.fail('취소하거나 비어 있는 시험실에서 첫 장이 울렸습니다.');
openBooklets([], short, 1, skip);
openBooklets(seats, short, 1, skip, 3);
openBooklets(seats, short, 0, skip);
const guests = new Set();
openBooklets(seats, short, .35, (b, cue) => {
  assert.ok(cue.at >= 0 && cue.offset < b.duration);
  guests.add(cue.seat);
}, .16);
assert.equal(guests.size, 6); // 원본 한 종류만 있을 때 수십 개를 겹치지 않음

if (process.argv.includes('--browser')) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.route('**/*', r => {
      const url = new URL(r.request().url());
      if (url.origin !== 'http://localhost') return r.abort();
      const file = url.pathname;
      if (file === '/') return r.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      if (!/^\/(?:js\/lib\/noise(?:-effects|-synth)?\.js|sounds\/page[1-4]\.mp3)$/.test(file)) return r.abort();
      return r.fulfill({ path: fileURLToPath(new URL('../public' + file, import.meta.url)) });
    });

    for (const offline of [false, true]) {
      await page.goto('http://localhost/');
      const result = await page.evaluate(async offline => {
        const sr = 24000;
        let ctx, started = 0, ready, seed = 149;
        Math.random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
        const first = new Promise(resolve => { ready = resolve; });
        window.AudioContext = class extends OfflineAudioContext {
          constructor() { super(2, sr * 5, sr); ctx = this; }
          resume() { return Promise.resolve(); }
          createBufferSource() {
            const src = super.createBufferSource(), start = src.start.bind(src);
            src.start = (...args) => { started++; ready(); start(...args); };
            return src;
          }
        };
        if (offline) window.fetch = async () => ({ ok: false });
        const m = await import('/js/lib/noise.js');
        await m.previewSound('clock', 0);
        if (started || ctx) throw Error('0% 미리듣기');
        m.setMaster(.24);
        await m.warmPages();
        const cancelled = m.openingPages(.35);
        m.stopOpening(); await cancelled;
        if (started) throw Error('취소한 첫 장이 재생되었습니다.');
        const job = m.openingPages(.35);
        if (offline) await job;
        else await Promise.race([first, new Promise((_, reject) => setTimeout(() => reject(Error('첫 장 지연')), 3000))]);
        const audio = await ctx.startRendering();
        await job;
        const l = audio.getChannelData(0), r = audio.getChannelData(1);
        let mono = 0, side = 0, peak = 0, tail = 0;
        for (let i = 0; i < l.length; i++) {
          mono += ((l[i] + r[i]) / 2) ** 2; side += ((l[i] - r[i]) / 2) ** 2;
          peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
          if (i > 4.6 * sr) tail = Math.max(tail, Math.abs(l[i]), Math.abs(r[i]));
        }
        return { started, peak, mono, side, tail };
      }, offline);
      if (offline) { assert.equal(result.started,0); assert.equal(result.peak,0); }
      else { assert.ok(result.started > 22); assert.ok(result.peak > .01 && result.peak < .98); assert.ok(result.side > 0 && result.mono > result.side); }
      assert.ok(result.tail < 1e-4);
    }

    // 같은 음원에 재생 중 음량 변경, 아직 시작하지 않은 예약의 취소를 함께 적용합니다.
    const [full, quiet, stopped] = await page.evaluate(async () => {
      const { soundStage } = await import('/js/lib/noise-effects.js');
      const sr = 24000, ctx = new OfflineAudioContext(2, sr * 2, sr);
      const b = ctx.createBuffer(1, sr, sr), d = b.getChannelData(0);
      for (let i = 0; i < sr; i++) d[i] = .2 * Math.sin(i / sr * Math.PI * 880);
      let level = 1;
      const stage = soundStage(ctx, ctx.destination, ctx.createGain(), () => level);
      const opts = { seat: { pan: 0, dist: 1 }, kind: 'steps' };
      stage.play(b, { ...opts, at: -.01, loop: { start: 0, end: 1 } });
      stage.play(b, { ...opts, at: 1.6 });
      const duck = ctx.suspend(.5), stop = ctx.suspend(1.3), render = ctx.startRendering();
      await duck; level = .42; stage.adjust(null, .07); await ctx.resume();
      await stop; stage.stopAll(); await ctx.resume();
      const data = (await render).getChannelData(0);
      const rms = t => Math.sqrt(data.slice(t * sr, (t + .2) * sr).reduce((s, v) => s + v * v, 0) / (sr * .2));
      return [.22, 1, 1.7].map(rms);
    });
    assert.ok(full > .01 && Math.abs(quiet / full - .42) < .02 && stopped === 0);
  } finally { await browser.close(); }
}
console.log('AMBIENCE OK');
