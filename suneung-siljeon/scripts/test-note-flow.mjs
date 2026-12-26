// 오답노트 다시 풀기 흐름: 맞힌 뒤 글이 안 잘리는지, 보던 카드가 안 튀는지, 정답 없는 문항
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const rec={id:'a',date:'2026-12-20',type:'suneung',subject:'국어',title:'가상 시험',score:80,max:100,right:30,total:45,
  wrong:[7,18,33,34,35,36,37,38,39,40].map(q=>({q,a:'1',k:'4'})).concat({q:45,a:'1',k:'?'})};
const browser=await chromium.launch({args:['--mute-audio']});
const errors=[];
async function open(){
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(rec=>{if(localStorage.getItem('md.mig'))return;for(const [k,v] of Object.entries({mig:1,seenWelcome:true,records:[rec]}))localStorage.setItem('md.'+k,JSON.stringify(v));},rec);
  await p.goto('http://localhost/#notes');await p.waitForSelector('[data-try="4"]');
  return p;
}
const card=q=>`.note[data-id="a:${q}"]`;
const notes=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.notes')));
const top=(p,q)=>p.evaluate(s=>Math.round(document.querySelector(s).getBoundingClientRect().top),card(q));
try {
  await Promise.all([
    (async()=>{ // 맞힌 카드에 메모를 적는 동안에는 다시 그리지 않아요
      const p=await open(),memo='계산 실수 했음 다시 보기';
      await p.click(card(7)+' [data-try="4"]');await p.click(card(7)+' summary');await p.click(card(7)+' textarea');
      await p.keyboard.type(memo,{delay:120});await p.waitForTimeout(200);
      const n=await notes(p);assert.equal(n['a:7'].memo,memo);assert.deepEqual(Object.keys(n),['a:7'],'다른 문항은 그대로');
      await p.locator(card(7)+' textarea').blur();await p.waitForSelector(card(7),{state:'detached'});
      assert.equal(await p.evaluate(()=>!!document.activeElement.closest('[data-try]')),false);
    })(),
    (async()=>{ // 자동으로 넘어갈 때 답 버튼에 초점을 주지 않아요
      const p=await open();await p.click(card(7)+' [data-try="4"]');await p.waitForSelector(card(7),{state:'detached'});
      await p.keyboard.press('Space');await p.waitForTimeout(100);
      assert.deepEqual(Object.keys(await notes(p)),['a:7']);
    })(),
    (async()=>{ // 그사이 손으로 스크롤했으면 보던 카드가 그 자리에
      const p=await open();await p.click(card(7)+' [data-try="4"]');
      await p.evaluate(s=>document.querySelector(s).scrollIntoView({block:'start',behavior:'instant'}),card(34));
      const before=await top(p,34);await p.waitForSelector(card(7),{state:'detached'});await p.waitForTimeout(700);
      assert.ok(Math.abs(await top(p,34)-before)<=2,`보던 카드가 움직였어요: ${before} -> ${await top(p,34)}`);
    })(),
    (async()=>{ // 정답이 비어 있으면 답 버튼 대신 직접 표시: 틀리면 다음 날, 맞히면 한 번 더
      const p=await open();
      assert.equal(await p.locator(card(45)+' [data-try], '+card(45)+' [name=ans]').count(),0);
      assert.match(await p.locator(card(45)).innerText(),/정답이 입력되지 않은 문항/);
      await p.click(card(45)+' [data-self="0"]');
      let n=(await notes(p))['a:45'];assert.equal(n.tries,1);assert.equal(n.status||'open','open');assert.match(await p.locator(card(45)+' .res').innerText(),/1일 뒤/);
      await p.waitForTimeout(900);await p.click(card(45)+' [data-self="1"]');n=(await notes(p))['a:45'];assert.equal(n.tries,2);assert.equal(n.status||'open','open');
      await p.reload();await p.waitForSelector('[data-st="open"]');await p.click('[data-st="open"]');await p.click(card(45)+' details.more > summary');await p.click(card(45)+' [data-toggle]');
      assert.equal((await notes(p))['a:45'].status,'done');
    })(),
  ]);
  assert.deepEqual(errors,[]);
  console.log('NOTE FLOW OK · typing kept, no auto answer focus, scroll kept, missing key');
} finally { await browser.close(); }
