// 계정과 실제 자료 없이 한 원본의 선택 순서·전체 쪽수·답안 유지·재연결을 검사한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const pdf=async title=>{
  const doc=await browser.newPage({offline:true});
  await doc.setContent('<meta charset="UTF-8"><style>section+section{break-before:page}body{font:20px sans-serif}</style>'+
    [1,2,3].map(n=>'<section><h1>'+title+' '+n+'쪽</h1><p>다음 글을 읽고 답하세요.</p></section>').join(''));
  const buffer=await doc.pdf({format:'A4'});
  await doc.close();
  return {name:'private-name.pdf',mimeType:'application/pdf',buffer};
};

async function check(original,other,width,scenario='normal') {
  const ctx=await browser.newContext({viewport:{width,height:780},reducedMotion:'reduce',serviceWorkers:'block',
    offline:true,colorScheme:width<400?'dark':'light'});
  const errors=[],page=await ctx.newPage();
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>errors.push(e.message));
  const entered=Promise.withResolvers(),gate=Promise.withResolvers();
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.method()!=='GET'||u.pathname.startsWith('/api/')){errors.push(req.method());return route.abort();}
    if(u.origin!=='http://localhost')return route.abort();
    const js=body=>route.fulfill({contentType:'text/javascript',body});
    if(u.pathname==='/js/config.js')return js('export const CONFIG={}');
    if(u.pathname==='/js/lib/clip-sheet.js'&&!u.search){
      if(scenario==='down')return route.abort();
      if(scenario==='slow'){entered.resolve();await gate.promise;}
      // 편집기 본체를 그대로 사용하고 경계에서 넘기는 항목만 확인한다.
      return js(`import {openClipSheet as real} from './clip-sheet.js?actual';
        export function openClipSheet(arg) {
          window.packets.push({
            mode:arg.mode,questions:arg.questions,keys:Object.keys(arg).sort(),paper:Object.keys(arg.paper).sort(),
            kind:arg.paper.kind,pages:arg.paper.pages,valid:arg.current(),bytes:arg.paper.buf.byteLength
          });
          return real(arg);
        }`);
    }
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return f.startsWith(root+path.sep)?route.fulfill({path:f}).catch(()=>route.abort()):route.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('md.mig','1');
    localStorage.setItem('md.seenWelcome','true');
    window.packets=[];
    window.print=()=>{
      const original=document.querySelector('#clip-print-root');
      if(original)window.cuts=original.textContent;
      else window.printed=document.querySelector('.wb-retest-sheet')?.textContent;
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  const el=s=>page.locator(s),click=s=>el(s).click();
  const snapshot=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'가로 넘침 '+name);
    if(process.env.SUNEUNG_QA_OUTPUT)await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'wb-clip-'+name+'-'+width+'.png'),fullPage:true});
  };
  const pick=ids=>page.evaluate(indices=>{
    const nodes=document.querySelectorAll('[data-pick]');
    nodes.forEach((node,i)=>node.checked=indices.includes(i));
    nodes[0].dispatchEvent(new Event('change',{bubbles:true}));
  },ids);
  await page.goto('http://localhost/#home');
  await el('.wb-entry').waitFor();
  const book=await page.evaluate(async encoded=>{
    const {newQuestion}=await import('/js/lib/workbook.js');
    const {workbookPdfId}=await import('/js/lib/workbook-paper.js');
    const {savePaper}=await import('/js/lib/paper.js');
    const buf=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer;
    const id=window.paperId=await workbookPdfId(buf);
    window.original={kind:'pdf',name:'복습용파일',buf,pages:3};
    await savePaper(id,window.original);
    const make=(n,page,i=n)=>({
      ...newQuestion({prompt:'문항 '+n,answer:'비공개정답',explanation:'해설비공개'},
        {id:'clip-'+i,subject:'통합사회',day:'2026-09-01'}),
      paper:{id,title:'내파일제목',pages:3,page,n},memo:'기기메모'
    });
    const q=make(7,3),second=make(2,1);
    const items=[q,second,{...make(4,1),subject:'통합과학'}, {...make(3,1),parentId:q.id},
      {...make(5,1),paper:{...q.paper,id:'wb-'+'b'.repeat(48),n:5}},make(7,1,6),
      {...make(8,1),paper:undefined},{...make(9,1),paper:{...q.paper,n:9,pages:4}},
      ...Array.from({length:26},(_,i)=>make(i+10,1))];
    const data=JSON.stringify(items);
    localStorage.setItem('md.workbook',data);
    return data;
  },original.buffer.toString('base64'));
  await click('.wb-entry');
  await click('[data-retest]');
  await el('[data-scope]').selectOption('list');
  const start=el('[data-wb-clip]'),notice=el('[data-wb-clip-status]'),dialog=el('#clip-sheet');
  const waitForStatus=text=>notice.filter({hasText:text}).waitFor();
  const ready=async n=>{
    await el('#clip-page:visible').waitFor();
    await page.waitForFunction(num=>document.querySelector('#clip-page-no')?.value===String(num),n);
  };
  const close=async(discard=false)=>{
    await click('#clip-close');
    if(discard)await click('#clip-end');
    await dialog.waitFor({state:'detached'});
    assert.ok(await start.evaluate(b=>document.activeElement===b));
  };
  const choose=async file=>{
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),start.click()]);
    await picker.setFiles(file);
  };
  await pick([0,1]);
  if(scenario==='down'){
    await start.click();
    await waitForStatus('편집기를 열지 못했습니다');
    assert.ok(await start.isEnabled());
    assert.equal(await dialog.count(),0);
  }else if(scenario==='slow'){
    await start.click();
    await entered.promise;
    await pick([1]);
    gate.resolve();
    await page.evaluate(()=>import('/js/lib/clip-sheet.js').then(()=>new Promise(r=>requestAnimationFrame(r))));
    assert.deepEqual(await page.evaluate(()=>window.packets),[]);
    await start.click();
    await ready(1);
    assert.deepEqual(await page.evaluate(()=>window.packets[0].questions),[{number:2,page:1}]);
    await page.evaluate(()=>window.dispatchEvent(new Event('md-user')));
    await dialog.waitFor({state:'detached'});
  }else{
    for(const [indices,why] of [[[0,2],'한 과목'],[[0,3],'변형'],[[0,4],'같은 PDF'],[[0,5],'같은 번호'],
      [[0,6],'연결된 문항'],[[0,7],'같은 PDF'],[Array.from({length:26},(_,i)=>i+8),'25문제']]){
      await pick(indices);
      await waitForStatus(why);
      assert.ok(await start.isHidden());
      assert.ok(await el('[data-print-test]').isEnabled());
      assert.ok(await el('[data-mark-open]').isEnabled());
    }
    await pick(Array.from({length:25},(_,i)=>i+8));
    assert.ok(await start.isVisible());
    await pick([0,1]);
    const code=await el('[data-print-code]').textContent();
    await click('[data-mark-open]');
    await el('.wb-mark input').first().fill('작성하던답');
    await click('[data-mark-back]');
    await snapshot('select');
    await start.click();
    await ready(3);
    assert.deepEqual(await page.evaluate(()=>window.packets),[{
      mode:'study',questions:[{number:7,page:3},{number:2,page:1}],keys:['current','mode','paper','questions'],
      paper:['buf','kind','pages'],kind:'pdf',pages:3,valid:true,bytes:original.buffer.byteLength
    }]);
    assert.doesNotMatch(await dialog.textContent(),/작성하던답|비공개정답|기기메모|복습용파일|내파일제목|해설비공개/);
    assert.deepEqual(await el('#clip-question option').evaluateAll(opts=>opts.map(o=>o.value)),['7','2']);
    await el('#clip-question').selectOption('2');
    await ready(1);
    await snapshot('editor');
    // 원문 2번을 먼저 잘라도 재시험지에서 선택한 7번, 2번 순으로 출력한다.
    const cut=async()=>{
      const zone=el('#clip-zone'),box=await zone.boundingBox();
      await zone.click({position:{x:4,y:5}});
      await zone.click({position:{x:Math.floor(box.width*.82),y:Math.floor(box.height*.2)}});
      await click('#clip-add');
    };
    await cut();
    await ready(3);
    await cut();
    await click('#clip-review');
    await el('#clip-print:enabled').waitFor();
    await snapshot('preview');
    await click('#clip-print');
    const printed=await page.evaluate(()=>window.cuts);
    assert.match(printed,/1번.*원문 7번.*2번.*원문 2번/);
    assert.doesNotMatch(printed,/작성하던답|비공개정답|기기메모|복습용파일|내파일제목|해설비공개/);
    assert.equal(await el('#clip-print-root').count(),0);
    await close(true);
    assert.equal(await el('[data-print-code]').textContent(),code);
    await click('[data-mark-open]');
    assert.equal(await el('.wb-mark input').first().inputValue(),'작성하던답');
    await click('[data-mark-back]');
    // 문제집과 저장 표시에 같은 잘못된 쪽수가 있더라도 실제 PDF 쪽수로 한 번 더 대조한다.
    await page.evaluate(async()=>{
      const {savePaper}=await import('/js/lib/paper.js');
      await savePaper(window.paperId,{...window.original,pages:4});
    });
    await pick([7]);
    await start.click();
    await waitForStatus('이 기기에서 원본');
    assert.equal(await dialog.count(),0);
    await pick([0,1]);
    // 같은 이름과 쪽수지만 내용이 다른 파일은 자동으로 열지 않는다.
    await page.evaluate(async data=>{
      const {savePaper}=await import('/js/lib/paper.js');
      const buf=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer;
      await savePaper(window.paperId,{...window.original,buf});
    },other.buffer.toString('base64'));
    await start.click();
    await waitForStatus('이 기기에서 원본');
    assert.equal(await dialog.count(),0);
    await page.evaluate(async()=>{await (await import('/js/lib/paper.js')).delPaper(window.paperId);});
    await pick([1]);
    await start.click();
    await waitForStatus('이 기기에서 원본');
    if(width===320) {
      await start.evaluate(button=>button.style.fontSize='28px');
      await snapshot('recover');
      await start.evaluate(button=>button.style.removeProperty('font-size'));
    }
    await choose(other);
    await waitForStatus('일치하지 않습니다');
    assert.equal(await dialog.count(),0);
    await choose(original);
    await ready(1);
    await close();
    assert.equal(await page.evaluate(async()=>!!await (await import('/js/lib/paper.js')).loadPaper(window.paperId)),false);
    assert.equal(await page.evaluate(()=>localStorage.getItem('md.workbook')),book);
  }
  if(scenario!=='slow'){
    await click('[data-print-test]');
    await page.waitForFunction(()=>!!window.printed);
    assert.doesNotMatch(await page.evaluate(()=>window.printed),/기기메모|작성하던답|비공개정답|해설비공개/);
    assert.equal(await page.evaluate(()=>localStorage.getItem('md.workbook')),book);
  }
  if(scenario==='normal'){
    await page.evaluate(async()=>{await (await import('/js/lib/paper.js')).savePaper(window.paperId,window.original);});
    await start.click();
    await ready(1);
    await page.evaluate(()=>{
      const doc=JSON.parse(localStorage.getItem('md.workbook'));
      doc[1].version++;
      localStorage.setItem('md.workbook',JSON.stringify(doc));
      window.dispatchEvent(new StorageEvent('storage',{key:'md.workbook'}));
    });
    await dialog.waitFor({state:'detached'});
    await start.click();
    await waitForStatus('문제집이 바뀌었습니다');
    assert.equal(await dialog.count(),0);
  }
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('통과 · '+width+'px 원본 PDF 재시험 '+scenario);
}

try {
  const source=await pdf('실전 자료'), other=await pdf('다른 원문');
  for(const width of [320,1280])await check(source,other,width);
  await check(source,other,390,'slow');
  await check(source,other,900,'down');
} finally {await browser.close();}
