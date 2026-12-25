// 서로 다른 Chromium 탭 사이의 기록 삭제 및 복습 충돌을 실제 확인합니다.
// 개인 자료 및 실제 서버 요청은 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url));
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml' };
const server = createServer(async (req,res) => {
  try { const p = new URL(req.url,'http://local').pathname, f = path.join(root, p === '/' ? 'index.html' : p);
    res.writeHead(200, {'Content-Type':types[path.extname(f)] || 'application/octet-stream'}); res.end(await readFile(f));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+server.address().port+'/', browser = await chromium.launch();
const context = await browser.newContext({serviceWorkers:'block', viewport:{width:390,height:844},reducedMotion:'reduce'});
const errors=[];
try {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, r=>r.abort());
  await localMode(context);
  await context.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
  const a=await context.newPage(),b=await context.newPage();
  for(const p of [a,b]){p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));await p.goto(base+'#home');await p.waitForSelector('body[data-view="home"]');}
  const go=async(p,h)=>{await p.evaluate(h=>location.hash=h,h);await p.waitForFunction(h=>document.body.dataset.view===h,h);};
  const put=(p,k,v)=>p.evaluate(([k,v])=>localStorage.setItem('md.'+k,JSON.stringify(v)),[k,v]);
  const ls=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
  const rows=[{date:'2026-12-26',subject:'국어',sec:120},{date:'2026-12-26',subject:'수학',sec:300},{date:'2026-12-26',subject:'영어',sec:600}];
  await put(a,'study',rows); await go(a,'study');await go(b,'study');
  await a.click('[data-di="1"]');await a.waitForSelector('.dlg [data-a="1"]');
  await b.click('[data-di="0"]');await b.click('.dlg [data-a="1"]');
  assert.deepEqual(await ls(b,'study'),rows.slice(1));
  await a.click('.dlg [data-a="1"]');
  await a.locator('.toast').filter({hasText:'공부 기록이 변경되었습니다'}).waitFor();
  assert.deepEqual(await ls(a,'study'),rows.slice(1));
  await a.click('[data-di="0"]');await a.click('.dlg [data-a="1"]');
  assert.deepEqual(await ls(a,'study'),rows.slice(2));
  console.log('  ok ID 없는 기록 삭제 중 다른 탭 삭제: 다른 항목을 지우지 않고 재확인');
  const stable=rows.map((r,i)=>({...r,id:'s'+i}));
  await put(b,'study',stable);await go(a,'home');await go(a,'study');
  await a.click('[data-dl="s1"]');
  await put(b,'study',stable.slice(1));await a.click('.dlg [data-a="1"]');
  assert.deepEqual(await ls(a,'study'),stable.slice(2));
  // 계정이 확인 중 바뀌면 이전 화면의 확인으로 새 계정 데이터를 지우지 않습니다.
  await a.click('[data-dl="s2"]');await put(b,'owner','synthetic-account');
  await a.click('.dlg [data-a="1"]');assert.deepEqual(await ls(a,'study'),stable.slice(2));
  await b.evaluate(()=>localStorage.removeItem('md.owner'));
  console.log('  ok 안정 ID는 다른 인덱스에서도 올바르게 삭제하고 계정 변경은 중단');
  const card={id:'shared',deck:'',front:'conditional',back:'조건부',due:'2026-12-26',ivl:0,reps:0,ease:2.5,lapses:0};
  await put(a,'cards',{decks:[],cards:[card]});await go(a,'cards');await go(b,'cards');
  await a.click('#fcflip');await b.click('#fcflip');await b.click('[data-g="2"]');
  const after=await ls(b,'cards');assert.equal(after.cards[0].reps,1);
  await a.click('[data-g="2"]');await a.locator('.toast').filter({hasText:'카드가 변경되었습니다'}).waitFor();
  assert.deepEqual(await ls(a,'cards'),after);
  // 같은 탭에서 다시 → 보통은 여전히 정상 동작합니다.
  await put(b,'cards',{decks:[],cards:[card]});await go(a,'home');await go(a,'cards');
  await a.click('#fcflip');await a.click('[data-g="0"]');
  assert.equal((await ls(a,'cards')).cards[0].lapses,1);
  await a.click('#fcflip');await a.click('[data-g="2"]');
  assert.equal((await ls(a,'cards')).cards[0].reps,1);
  // 답을 본 뒤 다른 탭에서 내용이 바뀌면 이전 문항의 평가를 적용하지 않습니다.
  await put(b,'cards',{decks:[],cards:[card]});await go(a,'home');await go(a,'cards');await a.click('#fcflip');
  const edited={decks:[],cards:[{...card,back:'새로운 답'}]};await put(b,'cards',edited);await a.click('[data-g="2"]');
  await a.waitForSelector('#fcflip:not(.on)');assert.deepEqual(await ls(a,'cards'),edited);
  assert.deepEqual(errors,[]);
  console.log('  ok 두 탭 복습 중복/편집된 문제의 이전 평점 차단, 정상 재복습 유지');
} finally {await context.close();await browser.close();server.close();}
console.log('STUDY CARD CONCURRENCY OK');
