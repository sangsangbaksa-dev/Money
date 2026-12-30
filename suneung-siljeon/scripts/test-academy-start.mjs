import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { access } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { grade } from '../public/js/domain/academy.js';

const source=process.argv[2]?pathToFileURL(resolve(process.argv[2])):new URL('../docs/academy-start.html',import.meta.url);
const browser=await createRequire(import.meta.url)('playwright').chromium.launch();
try {
  const page=await browser.newPage({locale:'ko-KR',offline:true});
  const issues=[];
  page.on('request',r=>{if(!r.url().startsWith('file:'))issues.push('외부 요청');});
  page.on('pageerror',e=>issues.push(e.name));
  page.on('requestfailed',()=>issues.push('연결 실패'));
  await page.goto(source.href);
  assert.equal(await page.locator('h1').count(),1);
  assert.equal(await page.locator('form,script,input,iframe').count(),0);
  assert.equal(await page.locator('link[rel=stylesheet]').evaluate(el=>el.sheet!=null),true);
  assert.ok(await page.locator('img').evaluate(el=>el.naturalWidth>0));
  const links=await page.locator('a').evaluateAll(nodes=>nodes.map(a=>[a.href,a.target,a.rel]));
  const local=links.filter(([url])=>url.startsWith('file:'));
  assert.equal(local.length,process.argv[2]?18:14);
  assert.ok(local.some(([url])=>url.endsWith('/academy-savings.html')));
  assert.ok(local.some(([url])=>url.endsWith('/english-review.pdf')));
  if (process.argv[2]) assert.ok(local.some(([url])=>url.endsWith('/academy-review.pdf')));
  assert.ok(local.some(([url])=>url.endsWith('/academy-pilot-check.html')));
  assert.ok(local.some(([url])=>url.endsWith('/academy-tracker.html')));
  await page.locator('.protocol > summary').click();
  assert.equal(await page.locator('[data-scores]').first().isVisible(),false);
  await page.locator('.protocol details > summary').click();
  const groups=await page.locator('[data-key]').allTextContents();
  assert.deepEqual(groups,['12345 12345','54321 54321']);
  const scores=await page.locator('[data-scores]').allTextContents();
  for(const [i,key] of groups.entries()){
    const answers=[...key.replace(/ /g,'')].map(Number);
    const exam={answers,n:10,points:Array(10).fill(10)};
    const marks=i===0?[{}, {4:0}, {4:0,8:5}]:[{2:3,7:0}, {}, {7:0}];
    const expected=marks.map(changes=>grade(exam,answers.map((v,n)=>changes[n+1]??v)).score);
    assert.equal(scores[i],expected.join(' · ')+'점');
  }
  for (const [url,where,rel] of links) {
    if(url.startsWith('file:')) await access(new URL(url));
    else {
      assert.ok(url.startsWith('https://'));
      assert.equal(where,'_blank');
      assert.match(rel,/noopener/);
      assert.match(rel,/noreferrer/);
    }
  }
  assert.ok(!links.some(([url])=>url.includes('suneungsiljeon.vercel.app')));
  assert.ok(local.some(([url])=>url.endsWith('/hosting-cost.html')));
  if (process.argv[2]) {
    for (const file of ['학원체험.html','수학체험.html'])
      assert.ok(local.some(([url])=>url===new URL(file,source).href));
  }
  for (const size of [16,22]){
    await page.evaluate(s=>{document.documentElement.style.fontSize=s+'px';},size);
    for (const width of [280,320,390,768,1280]) {
      await page.setViewportSize({width,height:820});
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('a,main,p,li,h1,h2,h3,summary,header,footer')].some(e=>{
        const r=e.getBoundingClientRect();
        return r.left<-.5 || r.right>innerWidth+.5 || e.scrollWidth>e.clientWidth+1;
      }));
      assert.equal(overflow,false,width+'px · '+size+'px');
      if (process.env.SUNEUNG_QA_OUTPUT && size===16 && [390,1280].includes(width)) {
        await page.screenshot({path:resolve(process.env.SUNEUNG_QA_OUTPUT,'academy-start-'+width+'.png')});
      }
    }
  }
  assert.deepEqual(issues,[]);
  console.log('ACADEMY START OK · 로컬 자료 연결 · 오프라인 · 글자 크기 2종 × 5폭');
} finally {await browser.close();}
