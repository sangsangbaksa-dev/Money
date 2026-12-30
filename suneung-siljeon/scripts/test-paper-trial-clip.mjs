// 공개 3문제 체험에서 현재 오답만 인쇄한다. 실제 파일·계정·외부 연결은 쓰지 않는다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const base='http://localhost';
const browser=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});

async function check(width,mode,pdf) {
  const ctx=await browser.newContext({viewport:{width,height:800},colorScheme:width<=390?'dark':'light',
    reducedMotion:'reduce',offline:true,serviceWorkers:'block'});
  const page=await ctx.newPage(),requests=[],errors=[];
  const gate=Promise.withResolvers();
  let permitted=false,intercept=true;
  const style='/css/clip-print.css';
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.routeWebSocket('**/*',ws=>{errors.push('소켓');return ws.close();});
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),url=u.pathname;
    const file=path.resolve(root,'.'+url);
    const normal=/^\/(paper-trial\.html|intro\/(?:paper-trial(?:-flow|-practice)?\.js|paper-trial\.css|practice-items\.js)|js\/(?:domain\/data|lib\/practice-items)\.js|icons\/logo\.svg|vendor\/pdfjs\/[\w./-]+|handouts\/math-practice\.pdf)$/.test(url);
    const extra=/^\/(?:js\/lib\/clip-[a-z-]+\.js|css\/clip-(?:sheet|print)\.css)$/.test(url);
    const editor=url==='/js/lib/clip-sheet.js';
    if(u.origin!==base||req.method()!=='GET'||req.postData()||!file.startsWith(root)||
       !normal&&!(permitted&&extra)||u.search&&!(editor&&u.search==='?actual')){
      errors.push(req.method()+' '+url);
      return route.abort();
    }
    requests.push(url);
    if(url===style&&intercept){
      intercept=false;
      if(['cancel','replace','regrade'].includes(mode))await gate.promise;
      if(mode==='error')return route.abort();
    }
    if(editor&&!u.search) return route.fulfill({contentType:'text/javascript',body:`
      import {openClipSheet as real} from './clip-sheet.js?actual';
      export function openClipSheet(args) {
        window.packets.push({keys:Object.keys(args).sort(),mode:args.mode,questions:args.questions,
          paper:Object.keys(args.paper).sort(),pdf:args.paper.kind==='pdf'&&args.paper.buf instanceof ArrayBuffer,
          bytes:args.paper.buf.byteLength,current:args.current()});
        return real(args);
      }`});
    return route.fulfill({path:file});
  });
  await page.addInitScript(()=>{
    window.packets=[];
    window.prints=0;
    window.access=[];
    for(const key of ['localStorage','sessionStorage','indexedDB','caches']){
      Object.defineProperty(window,key,{get(){window.access.push(key);throw Error(key);}});
    }
    window.print=()=>{window.prints++;};
  });
  const el=s=>page.locator(s), click=s=>el(s).click();
  const bubble=(i,n)=>el('fieldset').nth(i).locator('.bubbles label').nth(n-1).click();
  const next=()=>click('#answers .primary');
  const packets=()=>page.evaluate(()=>window.packets);
  const start='[data-trial-clip]';
  const open=()=>el(start).evaluate(b=>{b.click();b.click();});
  const ready=async (n,ids)=>{
    await el('#clip-page:visible').waitFor();
    await page.waitForFunction(n=>document.querySelector('#clip-page-no')?.value===String(n),n);
    const {bytes,...packet}=(await packets()).at(-1);
    assert.deepEqual(packet,{keys:['current','mode','paper','questions'],mode:'study',current:true,
      questions:ids.map(number=>({number,page:n})),paper:['buf','kind'],pdf:true});
    if(mode!=='sample')assert.equal(bytes,pdf.buffer.length);
    assert.deepEqual(await el('#clip-question option').evaluateAll(opts=>opts.map(o=>+o.value)),ids);
    assert.doesNotMatch(await el('#clip-sheet').textContent(),/private-name|내 답|첫 답|최근 답/);
    assert.ok(await page.evaluate(()=>{
      const luminance=rgb=>rgb.match(/\d+/g).slice(0,3).map(v=>+v/255)
        .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
        .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
      const bg=luminance(getComputedStyle(document.querySelector('#clip-sheet')).backgroundColor);
      const fg=luminance(getComputedStyle(document.querySelector('#clip-heading')).color);
      return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)>=4.5;
    }),'편집기 배경과 제목의 명암 대비');
  };
  const close=async()=>{
    await click('#clip-close');
    if(await el('#clip-end').isVisible())await click('#clip-end');
    await el('#clip-sheet').waitFor({state:'detached'});
  };
  const shot=async tag=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tag);
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'paper-clip-'+mode+'-'+width+'-'+tag+'.png'),fullPage:true});
  };
  const review=async()=>{
    const before=await page.evaluate(()=>window.prints);
    await click('[data-print]');
    assert.equal(await page.evaluate(()=>window.prints),before+1);
    await page.emulateMedia({media:'print'});
    assert.equal((await el('body').innerText()).replace(/\s/g,''),'오답복습표문제지1쪽9번7번');
    await page.emulateMedia({media:'screen'});
  };
  await page.goto(base+'/paper-trial.html');
  if(mode==='sample'){
    await click('#example');
    await bubble(0,4); await bubble(1,1); await bubble(2,2);
    await next();
  }else{
    await el('#file').setInputFiles(pdf);
    for(const [i,n] of [9,7,8].entries())await el('.numbers input').nth(i).fill(String(n));
    await next();
    await el('fieldset .option').first().click();
    await el('.short').fill('11');
    await bubble(1,4); await bubble(2,5);
    await next();
    // 정답표를 보기 위해 2쪽으로 넘겼더라도 처음 고른 문항은 1쪽이다.
    await click('#next');
    await el('#sheet canvas[aria-label="문제지 2쪽"]').waitFor();
    await el('.short').fill('72');
    await bubble(1,3);
    await next();
    assert.match(await el('tbody').innerText(),/미채점/);
    assert.equal(await el('.miss').count(),2);
  }
  await el(start).waitFor();
  assert.equal(requests.some(url=>url.includes('clip-')),false);
  await shot('results');
  permitted=true;
  const before=await el('tbody').innerText();
  await open();
  if(mode==='sample'){
    await ready(1,[2]);
    await close();
    page.once('dialog',d=>d.accept());
    await click('[data-again]');
    await el('.short').first().waitFor();
    await bubble(0,5);
    await el('.short').first().fill('18');
    await el('.short').last().fill('7');
    await next();
    await open();
    await ready(2,[5]);
    await close();
    assert.equal(requests.filter(url=>url.endsWith('.pdf')).length,1);
  }else if(mode==='regrade'){
    // 화면 재생성 직전 끝나지 않은 요청이 옛 문항으로 열리면 안 된다.
    await el('#cancel').waitFor();
    await el('[data-edit]').evaluate(b=>b.click());
    gate.resolve();
    await page.waitForFunction(()=>!document.querySelector('#work').inert);
    assert.deepEqual(await packets(),[]);
    assert.equal(await el('#clip-sheet').count(),0);
    await el('.short').fill('11');
    await next();
    await open();
    await ready(1,[7]);
    await close();
  }else if(mode==='replace'){
    await el('#cancel').waitFor();
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
    gate.resolve();
    await page.waitForFunction(()=>!![...document.styleSheets].find(s=>s.href?.endsWith('clip-print.css')));
    assert.deepEqual(await packets(),[]);
    assert.equal(await el('#clip-sheet,#answers *,#sheet canvas').count(),0);
  }else{
    if(mode==='cancel'||mode==='error'){
      if(mode==='cancel') {
        await click('#cancel');
        gate.resolve();
        await page.waitForFunction(()=>!![...document.styleSheets].find(s=>s.href?.endsWith('clip-print.css')));
      }else{
        await el('#message').filter({hasText:'열지 못했습니다'}).waitFor();
      }
      assert.deepEqual(await packets(),[]);
      assert.equal(await el('tbody').innerText(),before);
      await review();
      await open();
    }
    await ready(1,[9,7]);
    assert.equal((await packets()).length,1);
    if(mode==='paper'){
      for(const n of [9,7]){
        await page.waitForFunction(n=>document.querySelector('#clip-question').value===String(n),n);
        const zone=el('#clip-zone'),box=await zone.boundingBox(),top=n===9 ? .39 : .06;
        await zone.click({position:{x:box.width*.03,y:box.height*top}});
        await zone.click({position:{x:box.width*.95,y:box.height*(top+.14)}});
        await click('#clip-add');
      }
      await click('#clip-review');
      await el('#clip-print:enabled').waitFor();
      await shot('preview');
      await click('#clip-print');
      await page.emulateMedia({media:'print'});
      const text=await el('body').innerText();
      assert.match(text,/원문 9번[\s\S]*원문 7번/);
      assert.doesNotMatch(text,/복습표|내 답|채점|private-name/);
      assert.equal(await el('#review').isVisible(),false);
      assert.ok((await page.pdf({preferCSSPageSize:true})).length>1000);
      await page.emulateMedia({media:'screen'});
      await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    }
    await close();
    assert.equal(await el('tbody').innerText(),before);
    await review();
    await click('[data-retry]');
    await el('#sheet canvas[aria-label="문제지 1쪽"]').waitFor();
    await el('.short').fill('72');
    await bubble(1,1);
    await next();
    assert.equal(await el('.miss').count(),1);
    await open();
    await ready(1,[7]);
    await close();
    await review();
    await click('[data-retry]');
    await bubble(0,3);
    await next();
    assert.equal(await el(start).count(),0);
    await review();
    assert.equal(requests.filter(url=>url.endsWith('.pdf')).length,0);
  }
  assert.deepEqual(await page.evaluate(()=>window.access),[]);
  assert.deepEqual(await ctx.cookies(),[]);
  assert.equal(requests.filter(p=>p==='/css/clip-sheet.css').length,1);
  assert.equal(requests.filter(p=>p===style).length,mode==='error'?2:1);
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('통과 · '+width+'px 공개 체험 '+mode);
}

try {
  const doc=await browser.newPage({offline:true});
  await doc.setContent('<meta charset="UTF-8"><style>body{margin:0;font:20px/1.7 sans-serif}section{padding-top:105px}p{margin:0 36px;height:184px}section+section{break-before:page}</style>'+
    '<section><p>7. 함수의 최댓값을 구하시오.<br>① 1　② 2　③ 3　④ 4　⑤ 5</p><p>8. 다음 수열의 합을 구하시오.</p><p>9. 두 수 18과 24의 최소공배수를 구하시오.</p></section>'+
    '<section>정답표 7번 ③ 8번 ⑤ 9번 72</section>');
  const pdf={name:'private-name.pdf',mimeType:'application/pdf',buffer:await doc.pdf({format:'A4'})};
  await doc.close();
  for(const [width,mode] of [[320,'paper'],[1280,'paper'],[390,'sample'],[768,'cancel'],[360,'error'],[920,'replace'],[414,'regrade']]){
    await check(width,mode,pdf);
  }
} finally {await browser.close();}
