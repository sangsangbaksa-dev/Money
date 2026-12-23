// 실제 UI 모듈의 인쇄 보호: 가상의 문항·AI 결과와 로컬 브라우저만 사용합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try {
 for(const kind of ['retest','crowd']){
  const page=await browser.newPage({serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><div id="app"></div>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});if(u.pathname==='/js/services/ai.js')return r.fulfill({contentType:'application/javascript',body:'export async function askAI(kind){return {text:kind==="misread"?"교사용 설명\\n3. 확인 문항\\n가상 확인 문제\\n---\\n가상 정답":"1. 가상 재시험 문제\\n---\\n가상 정답"};}'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  await page.goto('http://localhost/');
  await page.evaluate(async kind=>{
   const app=document.querySelector('#app'),ctx={org:{name:'가상 학원'},cls:{name:'가상 반',grade:'중2'}},x={id:'x',title:'가상 시험',subject:'수학',n:2,tags:['함수','함수'],answers:[1,1],points:[50,50]},st=[{id:'a',name:'가상1'},{id:'b',name:'가상2'},{id:'c',name:'가상3'}],byR=Object.fromEntries(st.map(s=>[s.id,{answers:[2,2],score:0,max:100}]));
   localStorage.setItem('md.acq',JSON.stringify({x:['가상 문항 설명 1','가상 문항 설명 2']}));
   if(kind==='retest'){app.innerHTML='<button data-rt="all">문제 생성</button><div id="acrt"></div>';const {wireType}=await import('/js/views/academy-types.js');wireType(ctx,x,st,byR,()=>{});document.querySelector('[data-rt]').click();}
   else {app.innerHTML='<button data-mr="1">문제 생성</button><div id="acmr1" hidden></div>';const {wireCrowd}=await import('/js/views/academy-crowd.js');wireCrowd(ctx,x,{got:st.map(s=>({s,r:byR[s.id]}))});document.querySelector('[data-mr]').click();}
  },kind);
  const sel=kind==='retest'?'#acrtprint':'[data-mrp]';await page.waitForSelector(sel);
  await page.evaluate(()=>window.print=()=>{throw Error('fixture generated print blocked');});
  await page.click(sel);await page.waitForTimeout(200);
  const got=await page.evaluate(()=>({body:document.body.classList.contains('acprinting'),markers:document.querySelectorAll('.acpr').length,extra:document.querySelectorAll('#app > .acone').length}));
  assert.deepEqual(got,{body:false,markers:0,extra:0});assert.deepEqual(errors,[]);
  await page.evaluate(()=>{window.__prints=0;window.print=()=>window.__prints++;});
  await page.click(sel);await page.waitForFunction(()=>window.__prints===1);
  await page.click(sel);await page.waitForTimeout(120);
  const active=await page.evaluate(()=>({calls:window.__prints,body:document.body.classList.contains('acprinting'),markers:document.querySelectorAll('.acpr').length,extra:document.querySelectorAll('#app > .acone').length}));
  assert.deepEqual(active,{calls:1,body:true,markers:kind==='retest'?2:1,extra:kind==='retest'?0:1});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert.deepEqual(await page.evaluate(()=>({body:document.body.classList.contains('acprinting'),markers:document.querySelectorAll('.acpr').length,extra:document.querySelectorAll('#app > .acone').length})),{body:false,markers:0,extra:0});
  await page.evaluate(sel=>{window.__prints=0;document.querySelector(sel).click();document.querySelector('#app').innerHTML='<p>다른 화면</p>';},sel);
  await page.waitForTimeout(120);
  const detached=await page.evaluate(()=>({calls:window.__prints,body:document.body.classList.contains('acprinting'),markers:document.querySelectorAll('.acpr').length}));
  assert.deepEqual(detached,{calls:0,body:false,markers:0});
  await page.close();
 }
 console.log('GENERATED PRINT OK · 재시험/확인 문항 인쇄 오류 및 중복 복구');
}finally{await browser.close();}
