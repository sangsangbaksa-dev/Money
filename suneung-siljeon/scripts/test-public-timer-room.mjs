// 비회원 시계의 시험장 소리는 선택할 때만 불러오며 개인 녹음·저장소를 열지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost', url = origin + '/timer.html?subject=tam1';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  for (const width of [320, 768, 1280]) {
    const p = await browser.newPage({
      locale:'ko-KR', viewport:{ width, height:width === 320 ? 680 : 850 },
      colorScheme:width === 768 ? 'dark' : 'light', offline:true, serviceWorkers:'block'
    });
    p.on('pageerror', err => errors.push(err.message));
    const sounds = [];
    let missing = false;
    await p.route('**/*', r => {
      const req = r.request(), u = new URL(req.url());
      const file = path.resolve(root, '.' + u.pathname);
      if (u.origin !== origin || req.method() !== 'GET' || !file.startsWith(root) ||
          /\/(?:config|store|account|exam-recordings)\.js$/.test(u.pathname)) {
        errors.push('요청 ' + req.resourceType());
        return r.abort();
      }
      if (/^\/sounds\/[a-z]+[\d-]*[a-z]*\.mp3$/.test(u.pathname)) {
        sounds.push(u.pathname);
        if (missing) return r.abort();
      } else if (!['script','image','document','font','stylesheet'].includes(req.resourceType())) {
        errors.push('예상 밖 요청 ' + u.pathname);
        return r.abort();
      }
      return r.fulfill({path:file});
    });
    await p.addInitScript(() => {
      window.access = [];
      for (const key of ['localStorage','sessionStorage','indexedDB'])
        Object.defineProperty(window, key, { get() { window.access.push(key); throw Error(key); } });
      window.beds = new Set();
      const proto = AudioBufferSourceNode.prototype, play = proto.start, stop = proto.stop;
      proto.start = function(...args) {
        if (this.loop) window.beds.add(this);
        return play.apply(this, args);
      };
      proto.stop = function(...args) {
        window.beds.delete(this);
        return stop.apply(this, args);
      };
    });
    const fit = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const active = on => p.waitForFunction(value => !!window.beds.size === value, on, {timeout:6000});
    const visible = on => p.evaluate(on => {
      Object.defineProperties(document, {
        hidden:{ value:!on, configurable:true }, visibilityState:{ value:on ? 'visible' : 'hidden', configurable:true }
      });
      document.dispatchEvent(new Event('visibilitychange'));
    },on);
    const shot = name => process.env.SS_SHOT_PATH ? p.screenshot({
      path:path.join(process.env.SS_SHOT_PATH,'clock-' + name + '-' + width + '.png'),fullPage:true
    }) : undefined;
    await p.goto(url);
    await p.waitForSelector('#start:enabled');
    assert.equal(await p.isChecked('#room'),false);
    await fit();
    await shot('room');
    await p.click('#preview');
    assert.equal(sounds.length,0);
    await p.click('#room-preview');
    assert.equal(await p.getAttribute('#preview','aria-pressed'),'false');
    assert.equal(await p.getAttribute('#room-preview','aria-pressed'),'true');
    await active(true);
    assert.ok(sounds.includes('/sounds/room1.mp3'));
    await visible(false);
    await active(false);
    await visible(true);
    assert.equal(await p.getAttribute('#room-preview','aria-pressed'),'false');
    await p.check('#room');
    await p.uncheck('#sound');
    await p.click('#start');
    await active(true);
    await fit();
    await shot('room-run');
    assert.equal(await p.innerText('#mute'),'종소리 켜기');
    assert.ok(await p.isChecked('#room-toggle'));
    await visible(false);
    await active(false);
    await visible(true);
    await active(true);
    await p.click('#mute');
    await p.uncheck('#room-toggle');
    await active(false);
    assert.equal(await p.innerText('#mute'),'종소리 끄기');
    await p.check('#room-toggle');
    await active(true);
    assert.deepEqual(await p.evaluate(() => window.access),[]);
    sounds.length = 0;
    await p.reload();
    await p.waitForSelector('#running:visible');
    await active(false);
    assert.equal(await p.isChecked('#room-toggle'),false);
    assert.equal(sounds.length,0);
    await p.check('#room-toggle');
    await active(true);
    await p.click('#stop');
    await p.click('#confirm-stop');
    await p.waitForSelector('#done:visible');
    await active(false);
    await fit();
    assert.deepEqual(await p.evaluate(() => window.access),[]);
    if (width === 320) {
      missing = true;
      await p.goto(url);
      await p.check('#room');
      await p.click('#start');
      await p.waitForSelector('#room-status:not(:empty)');
      assert.equal(await p.isChecked('#room-toggle'), false);
      assert.equal(await p.innerText('#mute'),'종소리 끄기');
      assert.equal(await p.innerText('#notice'),'시험 중');
      await active(false);
      await fit();
      const previous = (await readFile(path.join(root,'timer.html'),'utf8'))
        .replace(/id="room(?:-preview|-toggle|-status)?"/g,'');
      await p.route(url, r => r.fulfill({contentType:'text/html; charset=utf-8',body:previous}));
      await p.reload();
      await p.waitForSelector('#running:visible');
      assert.equal(await p.locator('#room').count(),0);
      assert.equal(await p.innerText('#mute'),'종소리 켜기');
      await p.click('#stop');
      await p.click('#confirm-stop');
      await p.click('#again');
      await p.click('#start');
      assert.equal(await p.innerText('#notice'),'시험 중');
      assert.equal(await p.innerText('#mute'),'종소리 끄기');
    }
    await p.context().close();
  }
  assert.deepEqual(errors,[]);
  console.log('OK 비회원 시험장 소리 선택·종소리 독립·숨김·복원·종료·연결 실패');
} finally {
  await browser.close();
}
