// 실제 브라우저에서 이전 백업 복원과 단원 입력 직후 요청을 검증합니다.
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
const errors=[], requests=[];
try {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, r=>r.abort());
  await localMode(context);
  await context.route('**/api/ai', async r=>{
    requests.push(r.request().postDataJSON());
    await r.fulfill({contentType:'application/json',body:JSON.stringify({text:'가상의 응답 '+requests.length})});
  });
  await context.addInitScript(()=>{localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');});
  await context.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
  const page=await context.newPage(); page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));
  await page.goto(base+'#lf-backup');
  await page.waitForSelector('#lfbExport'); await page.uncheck('#lfbSafe');
  const a={id:'legacy',deck:'',front:'biology',back:'생물학',due:'2026-12-25',ivl:4,reps:3,ease:2.5,lapses:1};
  const pack={app:'markingday',version:1,data:{'md.cards':JSON.stringify([a])}};
  await page.setInputFiles('#lfbFile',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});
  await page.click('.dlg [data-a="1"]');
  const ls=k=>page.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.cards'))?.[0]?.id==='legacy');
  const go=async h=>{await page.evaluate(h=>location.hash=h,h);await page.waitForFunction(h=>document.body.dataset.view===h,h);};
  await go('cards'); await page.waitForSelector('#fcflip');
  assert.match(await page.textContent('#fcflip'),/biology/);
  await page.click('[data-ft=manage]');
  await page.fill('#fcadd [name=front]','physics'); await page.fill('#fcadd [name=back]','물리학');
  await page.click('#fcadd button.pri');
  const saved=await ls('cards'); assert.equal(saved.cards.length,2); assert.deepEqual(saved.cards.find(c=>c.id==='legacy'),a);
  await page.click('[data-ft=study]'); await page.click('#fcflip'); await page.click('[data-g="2"]');
  const reviewed=await ls('cards'); assert.equal(reviewed.cards.length,2);
  assert.equal(reviewed.cards.find(c=>c.id==='legacy').reps,4);
  assert.ok(reviewed.cards.find(c=>c.id==='legacy').ivl>4);
  assert.equal(reviewed.cards.find(c=>c.front==='physics').reps,0);
  console.log('  ok 이전 배열 백업 복원→추가→간격 복습 후 양쪽 카드 보존');
  await page.evaluate(async()=>{
    const {store}=await import('/js/core/store.js');
    store.set('records',[{id:'mock',date:'2026-12-24',subject:'수학',type:'suneung',title:'가상 시험',score:70,max:100,total:30,wrong:[{q:7,a:'1',k:'2'}]}]);
  });
  await go('notes'); await page.click('details.more > summary'); await page.waitForSelector('.note [name=unit]');
  const unit=page.locator('.note [name=unit]');
  await unit.fill('수열'); await page.click('[data-sim]');
  await page.waitForFunction(()=>document.querySelector('.simout')?.textContent.includes('가상의 응답 1'));
  assert.equal(requests[0].kind,'similar'); assert.equal(requests[0].payload.unit,'수열');
  await unit.fill('미적분'); await page.click('[data-ai]');
  await page.waitForFunction(()=>document.querySelector('.aiout:not(.simout)')?.textContent.includes('가상의 응답 2'));
  assert.equal(requests[1].kind,'explain'); assert.equal(requests[1].payload.unit,'미적분');
  await unit.fill(''); await page.click('[data-sim]');
  await page.locator('.toast').filter({hasText:'단원을 입력해 주세요'}).waitFor();
  assert.equal(requests.length,2);
  assert.equal(Object.values(await ls('notes'))[0].unit,'');
  assert.deepEqual(errors,[]);
  console.log('  ok 단원 입력·변경 직후 모의 요청 일치 및 삭제 후 요청 차단');
} finally {await context.close();await browser.close();server.close();}
console.log('LEGACY CARDS NOTE UNIT OK');
