import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {practiceItems} from '../public/js/lib/practice-items.js';

const { chromium }=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const key=await readFile(path.join(root,'handouts/math-key.pdf'));
const paper=await readFile(path.join(root,'handouts/math-practice.pdf'));
const expected=practiceItems.map(q=>q.answer);
const before=expected.map((a,i)=>i===0?'2':i===5?'9':a);
const browser=await chromium.launch();
const large=await chromium.launch({args:['--blink-settings=minimumFontSize=28,minimumLogicalFontSize=28']});
try {
  for(const width of [320,390,1280]){
    const ctx=await (width===1280?browser:large).newContext({viewport:{width,height:width===320?640:844},reducedMotion:'reduce',
      colorScheme:width===320?'dark':'light',serviceWorkers:'block'});
    const page=await ctx.newPage(),errors=[],calls=[];
    const el=s=>page.locator(s), click=s=>el(s).click();
    const entries=()=>el('.wp-line [name=key]').evaluateAll(nodes=>nodes.map(x=>x.value));
    const keys=el('[name=keys]'),pick=el('[name=keypdf]');
    const visibleFocus=async selector=>{
      await page.waitForFunction(s=>{
        const t=document.querySelector(s),bar=document.querySelector('#tabs')?.getBoundingClientRect();
        if(!t||document.activeElement!==t)return false;
        const r=t.getBoundingClientRect();
        const bottom=bar?.width>=innerWidth*.7?bar.top:innerHeight;
        return r.top>=0&&r.bottom<=bottom+.5;
      },selector,{timeout:4800});
    };
    const set=(input,buffer)=>input.setInputFiles({name:'private-do-not-store.pdf',mimeType:'application/pdf',buffer});
    const read=async()=>{await click('[data-key-read]');await page.waitForFunction(()=>!!document.querySelector('[name=keys]').value);};
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message.slice(0,90)));
    await ctx.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!=='http://localhost'){
        if(req.method()!=='GET')errors.push('외부 전송');
        return route.abort();
      }
      if(u.pathname==='/api/ai' && req.method()==='HEAD')return route.fulfill({status:204,headers:{'X-MD-AI':'openai-v1'}});
      if(req.method()!=='GET'||u.pathname.startsWith('/api/')){
        if(u.pathname!=='/api/ai')return errors.push('다른 API'),route.abort();
        const {kind}=req.postDataJSON();
        calls.push(kind);
        const questions=practiceItems.map(({explanation,...q},i)=>({...q,page:1,answer:before[i],uncertain:true}));
        return route.fulfill({json:{questions,truncated:false}});
      }
      if(u.pathname==='/js/config.js')return route.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
      const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      return file.startsWith(root)?route.fulfill({path:file}).catch(()=>route.abort()):route.abort();
    });
    await page.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
    await page.goto('http://localhost/#workbook');
    // 첫 시나리오는 정답표 쪽이 문제지에 들어 있고, 나머지는 파일이 분리된 경우다.
    await set(el('[name=paper]'),width===320?key:Buffer.concat([paper,Buffer.from('\n% another print\n')]));
    await el('[name=subject]').waitFor();
    await el('[data-reset]').press('Tab');
    await visibleFocus('[name=subject]');
    const tabs=el('#tabs a span:visible');
    assert.ok((await tabs.count())>=6);
    assert.deepEqual(await tabs.evaluateAll(labels=>labels.filter(label=>{
      const r=label.getBoundingClientRect();
      return label.scrollWidth>label.clientWidth+1 || label.scrollHeight>label.clientHeight+1 ||
        r.left<-1 || r.right>innerWidth+1 || r.bottom>innerHeight+1;
    }).map(label=>label.textContent)),[],width+'px 탭 이름이 모두 보여야 함');
    await click('[data-pdf-read]');
    await el('.ai-transfer input').check();
    await click('.ai-transfer [data-send]');
    await keys.waitFor();
    assert.deepEqual(calls,['paperread']);
    assert.deepEqual(await entries(),before);
    await click('.wp-key-file summary');
    if(width===320){
      await el('[data-key-original]').press('Enter');
      await visibleFocus('[data-key-read]');
    }else{
      await set(pick,paper);
      await el('[name=keypage]:visible').waitFor();
      await el('[name=keypage]').fill('3');
      await click('[data-key-read]');
      assert.match(await el('[data-key-warn]').innerText(),/쪽 번호/);
      await el('[name=keypage]').fill('2');
      await click('[data-key-read]');
      await el('[data-key-warn]:not(:empty)').waitFor();
      assert.equal(await keys.inputValue(),'');
      assert.deepEqual(await entries(),before);
      await set(pick,key);
      await el('[data-key-pages]').filter({hasText:'1쪽'}).waitFor();
    }
    await keys.fill('1:1');
    await click('[data-key-read]');
    assert.match(await el('[data-key-warn]').innerText(),/먼저 입력/);
    assert.equal(await keys.inputValue(),'1:1');
    await keys.fill('');
    await el('[data-verified]').check();
    await read();
    assert.equal(await el('[data-verified]').isChecked(),false);
    assert.equal(await keys.inputValue(),'1:4 2:3 3:2 4:5 5:17 6:7');
    assert.match(await el('[data-preview-keys]').innerText(),/6개 적용 예정.*1번, 6번/);
    await el('[data-key-table]:visible').waitFor();
    assert.equal(await el('[data-key-table] tbody tr').count(),6);
    assert.equal(await el('.wp-different').count(),2);
    assert.equal(await keys.isVisible(),false);
    assert.deepEqual(await entries(),before);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'key-compare-'+width+'.png')});
    if(width===1280){
      await click('[data-cancel-keys]');
      assert.deepEqual(await entries(),before);
      assert.equal(await keys.inputValue(),'');
      await click('.wp-key-file summary');
      await set(pick,key);
      await el('[data-key-pages]').filter({hasText:'1쪽'}).waitFor();
      await read();
    }
    await click('[data-apply-keys]');
    assert.deepEqual(await entries(),expected);
    assert.equal(await keys.inputValue(),'');
    await click('[data-undo-keys]');
    assert.deepEqual(await entries(),before);
    assert.equal(await el('[data-verified]').isChecked(),false);
    await keys.fill('1:4 6:7');
    assert.match(await el('[data-preview-keys]').innerText(),/나머지 4개/);
    await click('[data-apply-keys]');
    assert.deepEqual(await entries(),expected);
    await el('[data-verified]').check();
    await el('[data-pdf-save]').press('Enter');
    await el('.wb-prompt').waitFor();
    await el('.wp-scroll canvas').waitFor();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
    await visibleFocus('.wb-prompt');
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'key-focus-'+width+'.png')});
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')));
    assert.deepEqual(saved.map(q=>q.answer),expected);
    assert.ok(saved.every(q=>!q.explanation));
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('private-do-not-store')),false);
    assert.deepEqual(errors,[]);
    assert.deepEqual(calls,['paperread'],'정답표를 읽으며 AI를 호출하지 않음');
    await ctx.close();
  }
  console.log('WORKBOOK LOCAL KEY OK · 두 종류의 PDF · 대조 · 취소 · 부분 적용 · 계정별 저장');
} finally {await browser.close();await large.close();}
