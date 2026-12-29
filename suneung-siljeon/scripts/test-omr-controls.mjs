// 인쇄용 답안지를 고를 때 브라우저의 최소 글자 크기를 키워도 표기가 옆 항목을 가리지 않아야 합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
for (const font of [0, 28]) {
  const b = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + font] });
  try {
    const p = await b.newPage({ locale:'ko-KR', isMobile:true, serviceWorkers:'block' });
    const issues = [];
    p.on('pageerror',e=>issues.push(e.name));
    await p.route('**/*',r=>{
      const u = new URL(r.request().url());
      const path = resolve(root, '.' + u.pathname);
      if (u.origin !== 'http://localhost' || !path.startsWith(resolve(root) + sep)) return r.abort();
      return r.fulfill({path}).catch(()=>r.fulfill({status:404,body:''}));
    });
    await p.goto('http://localhost/omr.html');
    for (const width of [320,360,390,430,768,1280]) {
      await p.setViewportSize({width,height:820});
      for (const option of ['y27','y28']) {
        const choice = p.locator('input[name="year"][value="'+option+'"]');
        await choice.check();
        assert.ok(await choice.isChecked());
        const overflow = await p.evaluate(()=>{
          const failures = [];
          if (document.documentElement.scrollWidth > innerWidth+1) failures.push('문서');
          for (const e of document.querySelectorAll('.pick')) {
            if (!e.clientWidth) continue;
            const {left,right} = e.getBoundingClientRect();
            const text=e.querySelector('span'), box=text.getBoundingClientRect();
            const title = e.querySelector('b');
            if (title.offsetHeight > parseFloat(getComputedStyle(title).lineHeight) + 1) failures.push(title.innerText+' 줄바꿈');
            if (box.left<left-1 || box.right>right+1 || e.scrollWidth>e.clientWidth+1 ||
                text.scrollWidth>text.clientWidth+1) failures.push(e.textContent.trim());
          }
          return failures;
        });
        assert.deepEqual(overflow,[],`${font}px · ${width}px · ${option}`);
      }
    }
    assert.deepEqual(issues,[]);
  } finally { await b.close(); }
}
console.log('OMR 인쇄 학년도·과목 선택 · 6개 화면 폭 × 글자 2종 × 학년도 2종 통과');
