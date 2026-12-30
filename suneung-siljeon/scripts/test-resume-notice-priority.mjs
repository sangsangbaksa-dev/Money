// 복귀 알림의 지연 타이머가 이미 표시된 시험 중 안내를 가리면 안 됩니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{const real=window.setTimeout;window.setTimeout=(fn,ms,...args)=>{if(ms===1500&&typeof fn==='function'&&String(fn).includes('보던 시험으로 돌아왔습니다')){window.fireResumeNotice=fn;return 0}return real(fn,ms,...args)};});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.selectOption('[name=omr]','paper');await p.click('#f [type=submit]');await p.waitForSelector('.watch-only');
 await p.reload();await p.waitForSelector('.watch-only');await p.waitForFunction(()=>typeof window.fireResumeNotice==='function');
 await p.evaluate(async()=>{const {toast}=await import('/js/core/ui.js');toast('원본 방송을 읽지 못해 화면으로 안내합니다.');window.fireResumeNotice();});
 assert.equal(await p.locator('#exam-notice').textContent(),'원본 방송을 읽지 못해 화면으로 안내합니다.');
 await p.evaluate(()=>{document.getElementById('exam-notice').hidden=true;window.fireResumeNotice();});
 assert.equal(await p.locator('#exam-notice').isVisible(),false,'소리를 끈 시계 시험에 지연 복귀 알림이 다시 나타남');
 // 디지털 시험에서 소리 재활성화 안내가 필요한 경우는 여전히 지원합니다.
 const stop=async()=>{await p.click('#stop');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>document.body.dataset.view==='home');};
 const openDigital=async song=>{await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','digital');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',song);await p.selectOption('[name=voice]','bell');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#omr');await p.reload();await p.waitForSelector('#omr');await p.waitForFunction(()=>typeof window.fireResumeNotice==='function');};
 await stop();await openDigital('kor');await p.evaluate(()=>{document.getElementById('exam-notice').hidden=true;window.fireResumeNotice();});assert.match(await p.locator('#exam-notice').textContent(),/소리/);
 await stop();await openDigital('eng');await p.evaluate(()=>{document.getElementById('exam-notice').hidden=true;window.fireResumeNotice();});assert.equal(await p.locator('#exam-notice').isVisible(),false,'영어 듣기 중 복귀 안내가 소리를 켜라고 함');
 // 복구 안내가 실행되기 전에 시험이 끝났을 때 실제 종료와 직접 제출을 구분합니다.
 const submitOnReturn = async expired => {
   await p.evaluate(async late => {
     const { S } = await import('/js/core/state.js');
     const { finishSession } = await import('/js/exam/guard.js');
     const session = S.run.queue[S.run.i];
     session.t0 = Date.now() - (late ? session.spec.min * 60000 + 1 : 30000);
     finishSession();
     window.fireResumeNotice();
   }, expired);
   await p.waitForSelector('#grade-btn');
   const message = p.getByText('시험 시간이 끝나 채점 화면으로 이동했습니다.', {exact:true});
   assert.equal(await message.count(), expired ? 1 : 0);
   await p.goto('http://localhost/#notes');
   await p.waitForSelector('body[data-view=notes]');
   assert.equal(await message.count(), 0, '이전 교시 종료 알림이 오답노트까지 남음');
 };
 await submitOnReturn(false);
 await p.evaluate(()=>localStorage.removeItem('md.examRun'));
 await p.reload();
 await openDigital('kor');
 await submitOnReturn(true);
 assert.deepEqual(errors,[]);console.log('RESUME NOTICE PRIORITY OK');
}finally{await browser.close();}
