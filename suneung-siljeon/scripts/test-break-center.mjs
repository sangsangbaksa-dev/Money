// 실제 쉬는 시간 화면을 그려 전체 뷰포트 가운데에 맞는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType:'application/javascript', body:'export const CONFIG={};' });
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (!f.startsWith(root)) return r.abort();
    return r.fulfill({ path:f }).catch(() => r.fulfill({ status:404, body:'' }));
  });
  await page.goto('http://localhost/#setup');
  await page.evaluate(async () => {
    const { startRun } = await import('/js/exam/session.js');
    const { finishSession } = await import('/js/exam/guard.js');
    startRun('suneung', { sys:'y28',scope:'day',subject:'kor',prep:'0',omr:'digital',noise:'off',voice:'off' });
    finishSession();
  });
  await page.locator('.breakv').waitFor();
  assert.equal(await page.locator('.breakv .lab').innerText(),'휴식·다음 교시 준비');
  for (const [width,height] of [[1920,1080],[1440,900],[1280,720],[768,1024],[390,844],[320,480]]) {
    await page.setViewportSize({width,height});
    for (const colorScheme of ['light','dark']) {
      await page.emulateMedia({colorScheme});
      const box=await page.locator('.breakv').boundingBox();
      assert.ok(Math.abs(box.x+box.width/2-width/2)<2, `${width}×${height}/${colorScheme}: 가로 중앙 아님 ${JSON.stringify(box)}`);
      if(box.height+60<height)assert.ok(Math.abs(box.y+box.height/2-height/2)<2, `${width}×${height}/${colorScheme}: 세로 중앙 아님 ${JSON.stringify(box)}`);
      assert.ok(box.x>=0&&box.x+box.width<=width+1&&box.y>=0, '카드 잘림');
      const inside=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
      assert.ok(inside, `${width}×${height}: 가로 넘침`);
    }
  }
  await page.setViewportSize({width:1920,height:1080});await page.emulateMedia({colorScheme:'light'});
  if(process.env.BREAK_SCREENSHOT)await page.screenshot({path:process.env.BREAK_SCREENSHOT});
  assert.deepEqual(errors,[]);
  console.log('BREAK CENTER OK · desktop/tablet/mobile, light/dark, short-screen scroll');
} finally { await browser.close(); }
