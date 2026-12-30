// 합성 정답표로 실전 PDF 채점, 문형 대조와 기기 안의 처리만 검사합니다.
import { fillCandidate } from './candidate-fixture.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({args:['--mute-audio']});
const errors = [], uploads = [];
const makePdf = async pages => {
  const doc = await browser.newPage();
  const style = '<style>@page{size:A4;margin:10mm}section{break-after:page}section:last-child{break-after:auto}table{border-collapse:collapse}td,th{border:1px solid;padding:2px 5px;min-width:1.9em;text-align:center}body{font:14px/1.25 Arial,sans-serif}</style>';
  await doc.setContent('<meta charset="UTF-8">'+style+pages.map(html=>'<section>'+html+'</section>').join(''));
  const buffer = await doc.pdf({format:'A4',preferCSSPageSize:true}); await doc.close();
  return {name:'LOCAL-ONLY.pdf',mimeType:'application/pdf',buffer};
};
const vertical = (title='국어',form='짝수형', points=true) => {
  const cell = s=>'<td>'+s+'</td>';
  const block = (n,head) => [head?'문항':n,head?'정답':'①②③④⑤'[(n-1)%5],...(points?[head?'배점':(n<=10?3:2)]:[])].map(cell).join('');
  const row = i=>'<tr>'+[i,i+15,i+30].map(n=>block(n,!i)).join('')+'</tr>';
  return '<h3>2028학년도 대학수학능력시험</h3><h4>'+title+' 영역 정답표 ('+form+')</h4><table>'+Array.from({length:16},(_,i)=>row(i)).join('')+'</table>';
};
const row = (label,fields) => '<tr><th>'+label+'</th>'+fields.map(s=>'<td>'+s+'</td>').join('')+'</tr>';
const horizontal = (head,answers,points) => '<table>'+row('번호',head)+row('정답',answers)+(points?row('배점',points):'')+'</table>';
const draft = p => p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0].gradeDraft);
async function score(width, subject = 'kor', paper = false) {
  const ctx = await browser.newContext({serviceWorkers:'block',viewport:{width,height:830},colorScheme:width===768?'dark':'light',reducedMotion:'reduce'});
  ctx.setDefaultTimeout(10000);
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await ctx.route('**/*',r=>{
    const req=r.request(),{origin,pathname}=new URL(req.url());
    if(req.method()!=='GET'||pathname.startsWith('/api/')) {uploads.push(req.method()+' '+pathname);return r.abort();}
    if(origin!==base)return r.abort();
    if(pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root)||!existsSync(file))return r.abort();
    return r.fulfill({path:file,...(/\.m?js$/.test(file)?{contentType:'text/javascript'}:{})});
  });
  const p=await ctx.newPage();
  await p.addInitScript(()=>{if(!localStorage.getItem('md.mig')){
    const cfg={sys:'y28',scope:'one',subject:'kor',noise:'off',voice:'off',prep:'0',real:'0'};
    for(const [k,v] of Object.entries({cfg,mig:1,seenWelcome:true}))localStorage.setItem('md.'+k,JSON.stringify(v));
  }});
  await p.goto(base+'/#setup');await p.waitForSelector('#f');
  await p.selectOption('[name=subject]',subject);await p.selectOption('[name=omr]',paper?'paper':'digital');
  await p.click('#f [type=submit]');await p.waitForSelector('#submit');
  if(!paper){await p.click('#omr .b[data-q="1"][data-v="2"]');await fillCandidate(p);}
  await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
  return p;
}
const open = async(p,file)=>{
  await p.click('[data-src=pdf]');
  await p.locator('[data-kl-file]').setInputFiles(file);
};
const choosePage = async(p,n)=>{
  await p.fill('[data-kl-page]',String(n));
  await p.click('[data-kl-read]');
};
const status = (p, text) => p.waitForFunction(s=>document.querySelector('.kl-info')?.textContent.includes(s),text);
const apply = async p => {
  assert.ok(await p.isDisabled('[data-kl-apply]'));
  await p.check('.kl-ok input');
  await p.click('[data-kl-apply]');
};
const fit = async p => assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
const single = (s) => makePdf([s]);
try {
  const keyFile = await single(vertical());
  for (const width of [360,768,1280]) {
    const p = await score(width);
    await open(p,keyFile);
    await status(p,'45문항');
    assert.match(await p.innerText('.kl-info'),/총 100점/);
    assert.match(await p.innerText('.kl-check'),/짝수형/);
    assert.equal(await p.locator('.kl-check li').count(),45);
    assert.equal(await p.isVisible('#key-send'),false);
    assert.equal(await p.inputValue('#paste'),'');
    await fit(p);
    if (width < 1000) {
      await p.context().setOffline(true);
      await p.waitForSelector('body.offline');
      const labels = await p.evaluate(() => [
        getComputedStyle(document.querySelector('#tabs'),'::before').content,
        getComputedStyle(document.querySelector('#app>.head>div'),'::after').content
      ]);
      assert.equal(labels[0], 'none');
      assert.match(labels[1], /오프라인/);
      await fit(p);
      await p.context().setOffline(false);
    }
    await apply(p);
    const first = await draft(p);
    assert.equal(Object.keys(first.key).length,45);
    for(let n=1;n<=45;n++) {
      assert.equal(first.key[n],String((n-1)%5+1));
      assert.equal(+first.pts[n],n>10?2:3);
    }
    assert.equal(await p.evaluate(()=>JSON.stringify(localStorage).includes('LOCAL-ONLY')),false);
    await p.reload();await p.locator('#grade-btn').waitFor();
    assert.deepEqual((await draft(p)).key,first.key);
    assert.deepEqual((await draft(p)).pts,first.pts);
    await p.click('#grade-btn');await p.waitForSelector('.scorebig');
    const rec = await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
    assert.deepEqual([rec.right,rec.score,rec.max,rec.total],[0,0,100,45]);
    await p.context().close();
  }
  console.log('✓ 기기에서 PDF 열기 · 45문항 정답과 배점 대조, 새로고침, 채점, 360/768/1280px');
  const p = await score(360);
  await p.fill('#paste','22222');
  await p.fill('#kt [data-p="1"]','7');
  const saved = await draft(p);
  const file=await makePdf([vertical('영어'),vertical('국어','홀수형'),vertical('국어','짝수형',false),
    vertical().replace('<td>2</td><td>②','<td>1</td><td>②'),'<h1>?!</h1>',vertical()]);
  await open(p,file);await status(p,'쪽을 골라');
  for (const [page,reason] of [[1,'영어'],[2,'문형'],[4,'두 번'],[5,'문항 번호']]){
    await choosePage(p,page);await status(p,reason);
    assert.equal(await p.isVisible('.kl-check'),false);
    assert.deepEqual(await draft(p),saved);
  }
  await choosePage(p,3);await status(p,'기존 배점 유지');
  await p.fill('[data-kl-page]','1');
  assert.equal(await p.isVisible('[data-kl-apply]'),false);
  await choosePage(p,6);await status(p,'45문항');
  await p.fill('#paste','33333');
  const changed = await draft(p);
  await apply(p);await status(p,'바뀌었습니다');
  assert.deepEqual(await draft(p),changed);
  await choosePage(p,3);await status(p,'기존 배점 유지');
  await apply(p);
  assert.equal(+(await draft(p)).pts[1],7,'읽지 않은 기존 배점 수정');
  assert.equal((await draft(p)).key[1],'1');
  await open(p,keyFile);
  await status(p,'45문항');
  await p.click('[data-kl-stop]');
  assert.equal(await p.isVisible('[data-kl-apply]'),false);
  await p.click('[data-kl-ai]');
  assert.equal(await p.isVisible('#key-send'),true);
  assert.equal(await p.locator('#keyfile-in').evaluate(el=>el.files.length),0);
  await p.click('[data-src=photo]');
  assert.equal(await p.isVisible('.k-local'),false);
  await p.click('[data-src=pdf]');
  assert.equal(await p.isVisible('#key-send'),false);
  await p.context().close();
  console.log('✓ 과목·문형 불일치, 중복, 다른 쪽, 수정 충돌, 배점 유지, 취소와 도구 전환');
  const q = await score(390,'hist',true);
  const ids=[1,2,3,5,7,12,15,16],answers=[1,3,5,4,1,2,4,5],points=[3,2,2,3,2,2,3,3];
  await q.fill('#mine','15324'.repeat(4));
  const mine = (await draft(q)).mine;
  await open(q,await single(horizontal(ids,answers,points)));
  await status(q,'8문항');
  assert.match(await q.innerText('.kl-check'),/빠진 12문항/);
  await apply(q);
  const partial = await draft(q);
  for(let i=0;i<8;i++){
    assert.equal(+partial.key[ids[i]],answers[i]);assert.equal(+partial.pts[ids[i]],points[i]);
  }
  assert.ok(!partial.key[4]);assert.deepEqual(partial.mine,mine);
  await q.context().close();
  assert.deepEqual(errors,[]);assert.deepEqual(uploads,[]);
  console.log('✓ 가로 정답표의 번호와 배점 · 빈칸 유지, 종이 답안 보존, API 요청 0회');
} finally {await browser.close();}
