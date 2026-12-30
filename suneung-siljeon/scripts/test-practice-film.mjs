// 영상 대신 화면에서 직접 그리는 연습 예시를 모든 프레임에서 검사합니다.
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
  await p.goto('http://localhost/intro.html');
  const layout = [];
  for (const width of [320,360,390,768,1280]) for (const colorScheme of ['light','dark']) {
    await p.setViewportSize({width,height:850});
    await p.emulateMedia({ colorScheme });
    const result=await p.evaluate(() => {
      const stage=document.querySelector('#stage'), paper=stage.querySelector('svg'), hold=document.querySelector('#stage-hold');
      const { x, right, width: w }=paper.getBoundingClientRect();
      // 휴대폰에서는 제목 옆에 작게(폭의 28%) 놓습니다.
      return w>(innerWidth<740 ? 70 : 150) && x>=0 && right<=innerWidth+1 && hold.offsetWidth>=44 && hold.offsetHeight>=44 &&
        !document.querySelector('video,#film-open,#film-dialog,input[type=range]#stage-time') &&
        document.documentElement.scrollWidth<=innerWidth;
    });
    if (!result) layout.push([width,colorScheme]);
  }
  assert.deepEqual(layout,[]);
  const report=await p.evaluate(async()=>{
    const {drawSheet,PERIOD}=await import('/intro/stage.js');
    const stage=document.querySelector('#stage'), draw=drawSheet(stage);
    const svg=stage.querySelector('svg'), point=svg.createSVGPoint();
    let last=null, largest=0, inside=true;
    const pen=stage.querySelector('#sheet-pen');
    for (let i=0;i<=Math.round(PERIOD*60);i++) {
      draw(i/60);
      const map=svg.getScreenCTM().inverse().multiply(pen.getScreenCTM());
      point.x=point.y=0;
      const {x,y}=point.matrixTransform(map);
      if(last)largest=Math.max(largest,Math.hypot(x-last.x,y-last.y));
      last={x,y};
      point.y=-258;
      const cap=point.matrixTransform(map);
      if(cap.x < 0 || cap.x > 620 || cap.y < 0 || cap.y > 538)inside=false;
    }
    const snapshot=t=>{
      draw(t);
      return [stage.querySelectorAll('.answer-stroke[stroke-dashoffset="0.000"]').length,
        stage.querySelectorAll('.grade-stroke[stroke-dashoffset="0.000"]').length,
        +stage.querySelector('#paper-note').getAttribute('opacity')];
    };
    return { largest,inside,steps:[0,5.5,7.2,10,PERIOD].map(snapshot) };
  });
  assert.deepEqual(report.steps,[[1,0,0],[6,0,0],[6,6,0],[6,6,1],[1,0,0]]);
  assert.ok(report.largest<14 && report.inside, JSON.stringify(report));
  assert.deepEqual(errors,[]);
  console.log('PASS 사진·동영상 없는 연습 예시, 60fps 기준 반복 경계와 펜 이동, 모바일·태블릿·PC');
} finally { await browser.close(); }
