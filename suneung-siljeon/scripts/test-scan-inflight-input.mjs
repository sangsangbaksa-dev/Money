// Synthetic files only: mock delayed AI response and local PDF attachment while another exam is being entered.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
function pdf(){
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>','<< /Length 0 >>\nstream\n\nendstream'];
 let s='%PDF-1.4\n',off=[0];for(let i=0;i<objs.length;i++){off.push(s.length);s+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n';}
 const x=s.length;s+='xref\n0 5\n0000000000 65535 f \n'+off.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n'+x+'\n%%EOF';return Buffer.from(s);
}
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');window.MK_THINK_MS=0;
   const native=window.fetch;window.requests=[];window.replies=[];window.fetch=(u,o)=>String(u).includes('api/ai')?new Promise(resolve=>{window.requests.push(JSON.parse(o.body));window.replies.push(name=>resolve(new Response(JSON.stringify({subject:name,minutes:50,questions:[{n:1,type:'mc',choices:5,points:100,answer:'1'}]}),{headers:{'content-type':'application/json'}})));}):native(u,o);
   const read=File.prototype.arrayBuffer;window.releases=[];File.prototype.arrayBuffer=function(){if(this.name.startsWith('slow-')){const f=this;return new Promise(resolve=>{window.releases.push(()=>read.call(f).then(resolve));});}return read.call(this);};
 });
 await p.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
 await p.goto('http://localhost/#omrscan');await p.waitForSelector('#scanup');
 const png=Buffer.from((await p.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 const put=(sel,name)=>p.setInputFiles(sel,{name,mimeType:name.endsWith('.png')?'image/png':'application/pdf',buffer:name.endsWith('.png')?png:pdf()});
 const file=sel=>p.locator(sel).evaluate(el=>el.files[0]?.name);
 const start=async n=>{await p.click('#scango');await p.waitForFunction(n=>window.requests.length===n,n);};
 const reply=async(name)=>{await p.evaluate(name=>window.replies.shift()(name),name);await p.waitForFunction(()=>!document.querySelector('#scango').dataset.busy);};
 await put('#scanq','old.pdf');await put('#scank','old-key.png');await p.fill('#scant','1');await start(1);
 assert.deepEqual(await p.evaluate(()=>({mimes:window.requests[0].payload.files.map(f=>f.mime),questionCount:window.requests[0].payload.questionFileCount})),{mimes:['application/pdf','image/jpeg'],questionCount:1});
 await put('#scanq','new.png');await put('#scank','new-key.pdf');await p.fill('#scant','4');await reply('오래된 결과');
 assert.equal(await file('#scanq'),'new.png');assert.equal(await file('#scank'),'new-key.pdf');assert.equal(await p.inputValue('#scant'),'4');assert.equal(await p.locator('#scname').count(),0);
 await start(2);assert.deepEqual(await p.evaluate(()=>window.requests[1].payload.files.map(f=>f.mime)),['image/jpeg','application/pdf']);await p.fill('#scant','5');await reply('이전 정답 결과');assert.equal(await file('#scanq'),'new.png');assert.equal(await p.inputValue('#scant'),'5');assert.equal(await p.locator('#scname').count(),0);
 await start(3);await reply('최신 시험');assert.equal(await p.inputValue('#scname'),'최신 시험');assert.equal(await file('#scanq'),undefined);
 await p.click('#sccancel');
 console.log('  ok 모의 AI 요청 중 시험지·정답지·텍스트 변경은 보존, 변경 없으면 정상 검토');
 await put('#scanq','slow-first.pdf');await p.fill('#scann','1');await p.click('#scanman');await p.fill('#scname','느린 첫 시험');await p.fill('.scr [data-f=answer]','1');await p.click('#scok');
 await p.waitForFunction(()=>window.releases.length===1);
 await p.waitForSelector('.cerow');assert.match(await p.locator('.cerow').first().textContent(),/느린 첫 시험/);
 // The upload form remains the original live form, even after attaching the prior PDF.
 await put('#scanq','next.pdf');await put('#scank','next-key.png');await p.fill('#scant','4');
 await p.evaluate(()=>window.releases.shift()());await p.waitForFunction(()=>document.querySelector('.cerow')?.textContent.includes('시험지 1쪽'));
 assert.equal(await file('#scanq'),'next.pdf');assert.equal(await file('#scank'),'next-key.png');assert.equal(await p.inputValue('#scant'),'4');
 // Changing an existing exam's linked PDF while a new exam is being reviewed must not destroy the review.
 await p.fill('#scann','2');await p.click('#scanman');await p.fill('#scname','입력하던 두 번째 시험');await put('[data-cpaper]','slow-replace.pdf');await p.waitForFunction(()=>window.releases.length===1);
 await put('#scanq','third.pdf');await p.fill('#scant','3');
 await p.evaluate(()=>window.releases.shift()());
 const until=Date.now()+15000;while(await p.evaluate(async()=>{const {customExams}=await import('/js/exam/scan.js');return customExams()[0]?.paper?.name;})!=='slow-replace.pdf'){if(Date.now()>until)throw Error('replace failed');await new Promise(r=>setTimeout(r,25));}
 await p.waitForTimeout(100);
 assert.equal(await p.inputValue('#scname'),'입력하던 두 번째 시험');assert.equal(await p.locator('.scr').count(),2);
 assert.equal(await file('#scanq'),'third.pdf');assert.equal(await p.inputValue('#scant'),'3');
 assert.deepEqual(errors,[]);console.log('  ok 늦은 로컬 시험지 저장/연결 완료 후 새 과목의 파일·텍스트·검토 내용 보존');
}finally{await browser.close();}
console.log('SCAN INFLIGHT INPUT OK');
