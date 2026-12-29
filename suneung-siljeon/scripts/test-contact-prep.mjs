// 실제 연락처나 클립보드를 쓰지 않는다. 비교할 공개 모듈 경로는 격리 검사 때만 지정한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const source = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('../public/intro/contact.js', import.meta.url);
const { publicContact, sellerText } = await import(source.href);
const url = new URL('../docs/contact-prep.html', import.meta.url);
const script = readFileSync(new URL('contact-prep.js',url),'utf8');
const resources = ['contact-prep.html','contact-prep.css','contact-prep.js'].map(name => new URL(name,url).href).sort();
assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|innerHTML|console|readText)\b/.test(script));
const emptySeller = {company:'',representative:'',phone:'',address:'',businessNumber:'',mailOrderNumber:''};
const empty = {operator:'',email:'',academyUrl:'',seller:emptySeller};
const pair = {operator:'가상 운영팀',email:'help+lab@practice.test'};
const site = {academyUrl:'https://apply.practice.test/가상문의/'};
const seller = {
  company:'가상 상호',representative:'가상 대표',phone:'02-0000-0001',address:'합성 자료 전용 사업장 주소',
  businessNumber:'000-00-00001',mailOrderNumber:'제 2026-가상구-0000 호'
};
const complete = {...pair,...site,seller};
const build = data => ({...empty,...data,seller:{...emptySeller,...data.seller}});
const set = async (p,data) => p.evaluate(values => {
  for (const [id,value] of Object.entries({...values,...values.seller})) {
    if (id !== 'seller') document.getElementById(id).value = value;
  }
  document.getElementById('operator').dispatchEvent(new Event('input',{bubbles:true}));
},build(data));

async function open(browser) {
  const p = await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width:1280,height:820}});
  p.setDefaultTimeout(4000);
  const requests = [], errors = [];
  p.on('request',r=>requests.push(r.url()));
  p.on('console',e=>errors.push(e.type()));
  p.on('pageerror',()=>errors.push('pageerror'));
  p.on('popup',()=>errors.push('popup'));
  await p.addInitScript(()=>{
    window.testCopy = {count:0,mode:'ok',last:''};
    Object.defineProperty(navigator,'clipboard',{value:{
      async writeText(value) {
        window.testCopy.count++;
        if (window.testCopy.mode === 'deny') throw new Error();
        if (window.testCopy.mode === 'pause') await new Promise(resolve=>{window.resumeCopy=resolve;});
        window.testCopy.last = value;
      }
    }});
  });
  await p.goto(url.href);
  assert.equal(await p.locator('a,form,iframe,object,embed,img,input[name]').count(),0);
  assert.equal(await p.locator('input[autocomplete=off]').count(),9);
  assert.ok(await p.locator('input').evaluateAll(fields => fields.every(input =>
    !input.spellcheck && input.labels.length === 1 && !input.defaultValue && !input.placeholder)));
  assert.equal(await p.locator('meta[name=format-detection]').count(),1);
  assert.equal(await p.locator('textarea[readonly][autocomplete=off]').count(),1);
  assert.ok(await p.locator('#tool').isVisible());
  async function privateOnly(loads=1) {
    assert.ok(errors.length===0,'오류 또는 콘솔 출력');
    assert.ok(JSON.stringify(requests.slice().sort()) === JSON.stringify(Array(loads).fill(resources).flat().sort()),'로컬 파일 이외 요청');
    assert.ok(await p.evaluate(()=>!localStorage.length && !sessionStorage.length && !document.cookie));
    assert.equal(await p.locator('a,[href]:not(link),[src]:not(script)').count(),0);
  }
  return {p,privateOnly};
}

async function verify(p,values,label,manual=false) {
  const input = build(values);
  if (!manual) await set(p,input);
  const ui = await p.evaluate(()=>{
    const byId = id=>document.getElementById(id);
    return {
      disabled:byId('copy').disabled, json:byId('json').value, hidden:byId('json-panel').hidden,
      name:byId('operator-line').textContent, academy:byId('academy-line').textContent,
      seller:byId('seller-line').textContent, blank:!byId('empty').hidden,
      warning:!byId('review').hidden, errors:document.querySelectorAll('[aria-invalid=true]').length,
      required:document.querySelectorAll('[aria-required=true]').length
    };
  });
  const pub = publicContact(input);
  const shown = sellerText(input);
  const hasSeller = Object.values(input.seller).some(Boolean);
  const needsPair = Boolean(input.operator || input.email || hasSeller);
  const any = Boolean(input.academyUrl || needsPair);
  const invalid = Boolean(needsPair && !pub.email || input.academyUrl && !pub.academy || hasSeller && !shown);
  assert.ok(ui.name === (pub.name ? '운영자 '+pub.name+' · '+pub.email : ''),label+' 운영자 표시');
  assert.ok(ui.academy === pub.academy && ui.seller === shown,label+' 문의 및 판매자 표시');
  assert.equal(ui.blank,!pub.name && !pub.academy,label);
  assert.equal(ui.required,(needsPair?2:0)+(hasSeller?6:0),label+' 필수 항목');
  assert.equal(ui.warning,invalid,label);
  assert.equal(Boolean(ui.errors),invalid,label);
  assert.equal(ui.disabled,!any || invalid,label);
  assert.equal(ui.hidden,ui.disabled,label);
  if (ui.disabled) {
    assert.ok(ui.json==='',label+' 설정 잔류');
    return;
  }
  const parsed = JSON.parse(ui.json);
  assert.deepEqual(Object.keys(parsed),Object.keys(empty));
  assert.deepEqual(Object.keys(parsed.seller),Object.keys(emptySeller));
  assert.ok(JSON.stringify(publicContact(parsed))===JSON.stringify(pub),label+' 공개 연락처 왕복');
  assert.ok(sellerText(parsed)===shown,label+' 판매자 정보 왕복');
  assert.ok(parsed.operator===pub.name && parsed.email===pub.email && parsed.academyUrl===input.academyUrl,label);
  for(const key of Object.keys(emptySeller)) assert.ok(parsed.seller[key]===input.seller[key].trim(),label);
}

const samples = [
  {},pair,site,complete,{...pair,...site},{...pair,seller},{seller},{...site,seller},
  {operator:' 가상 운영 ',email:' Test+one@demo.test '},
  {academyUrl:'https://apply.practice.test:443/도입-검증/학교_1'},
  {academyUrl:'https://apply.practice.test/'+'가'.repeat(275)},
  {academyUrl:'https://가상학원.test/문의'},
  {...pair,seller:{...seller,phone:'0504-0000-0001',company:' 가상 상호 ',businessNumber:'0000000001'}},
  {...pair,seller:{...seller,phone:'1588-0001',mailOrderNumber:'2026-가상구-0'}},
  {operator:'가상 "연구"팀',email:'audit-check@practice.test',seller:{...seller,address:'가상 단지 "시험"동'}},
  {operator:'가'.repeat(80),email:'e'.repeat(64)+'@school.test'},
  {...pair,seller:{...seller,company:'상'.repeat(100),representative:'김'.repeat(80),address:'동'.repeat(200)}},
  {operator:pair.operator},{email:pair.email}
];
for (const field of Object.keys(seller)) samples.push({...complete,seller:{...seller,[field]:''}});
const invalidFields = {
  operator:['미정','대표자명','test@school.test','<b>평문</b>','가'.repeat(81),'점검\u200b팀','\t업무팀'],
  email:['.staff@demo.test','staff..name@demo.test','name@localhost','team@school.invalid','a@a.b','@example.test',
    'help@company.test?subject=1','a'.repeat(65)+'@test.test','a@b@c.test'],
  academyUrl:['http://a.test/','https://apply.test/start?token=x','https://apply.test/#apply','https://user@school.test',
    'https://127.0.0.1','https://school.test:9443','https://apply.test//form','https://a.test/../one',
    'https://a.test/%2e/next','https://a.test/one%2Ftwo','https://a.test/%','https://a.test/'+'x'.repeat(2050)],
  company:['미입력','상호','주소\u2028줄','가'.repeat(101)],
  representative:['대표자','준비 중','사'.repeat(81)],address:['주소','사업장 주소','가'.repeat(201)],
  phone:['02-0000-0000','1','전화번호','02-0000-0001 '],
  businessNumber:['0000000000','123','123-12-1234'],
  mailOrderNumber:['없음','제 2026-0-1 호','제 2026-구-1 호','2026-가상구-000000000']
};
for (const [key,values] of Object.entries(invalidFields)) for (const value of values) {
  samples.push(key in seller ? {...complete,seller:{...seller,[key]:value}} : {...complete,[key]:value});
}

const focus = (p,id)=>p.evaluate(name=>document.activeElement.id===name,id);
async function keyboard(p) {
  await p.keyboard.press('Tab');
  assert.ok(await focus(p,'operator'));
  await p.keyboard.insertText(pair.operator);
  await p.keyboard.press('Tab');
  assert.ok(await focus(p,'email'));
  await p.keyboard.insertText(pair.email);
  await verify(p,pair,'직접 입력',true);
  await p.locator('#copy').focus();
  await p.keyboard.press('Enter');
  assert.ok(await p.evaluate(()=>testCopy.count===1 && testCopy.last===document.getElementById('json').value));
  await p.locator('#academyUrl').fill('형식 오류');
  await p.locator('#copy').evaluate(el=>el.click());
  assert.ok(await p.evaluate(()=>testCopy.count===1));
  await p.locator('#review').click();
  assert.ok(await focus(p,'academyUrl'));
  await p.locator('#academyUrl').fill(site.academyUrl);
  await p.keyboard.press('Tab');
  assert.ok(await p.locator('#seller summary').evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Space');
  await p.locator('#company').fill(seller.company);
  await p.locator('#seller summary').click();
  await p.locator('#review').click();
  assert.ok(await focus(p,'representative'));
  await p.locator('#clear-seller').click();
  await verify(p,{...pair,...site},'판매자만 초기화',true);
  await p.locator('#reset').click();
  await verify(p,{},'초기화',true);
  assert.ok(await focus(p,'operator'));
}

async function emptyState(p,reason) {
  await verify(p,{},reason,true);
  assert.ok(await p.locator('input,textarea').evaluateAll(list => list.every(e=>!e.value)),reason);
  assert.ok(await p.locator('#reset').isDisabled());
  assert.ok(await p.locator('#seller').evaluate(el=>!el.open));
  assert.equal(p.url(),url.href);
}

async function localOnly(browser) {
  // about:blank 문서로 파일이 아닌 환경을 재현한다. 서버를 열지 않는다.
  const p = await browser.newPage({offline:true,serviceWorkers:'block'});
  const warnings = [];
  p.on('pageerror',()=>warnings.push('js'));
  p.on('request',()=>warnings.push('request'));
  await p.setContent('<p id="inactive">로컬 전용</p><main id="tool" hidden></main>');
  await p.addScriptTag({content:script});
  assert.ok(await p.locator('#inactive').isVisible());
  assert.ok(await p.locator('#tool').isHidden());
  assert.equal(await p.locator('input,textarea').count(),0);
  assert.equal(warnings.length,0);
  await p.context().close();
}

async function clipboard(p) {
  await set(p,complete);
  await p.locator('#copy').click();
  assert.ok(await p.evaluate(()=>testCopy.last === document.getElementById('json').value));
  await p.locator('#email').evaluate(el=>{el.value='불완전';});
  await p.locator('#copy').click();
  assert.ok(await p.locator('#copy').isDisabled());
  assert.ok(await p.evaluate(()=>testCopy.count===2 && !document.getElementById('json').value));
  await set(p,complete);
  await p.evaluate(()=>{ testCopy.mode='deny'; });
  await p.locator('#copy').click();
  assert.ok(await focus(p,'json'));
  assert.ok(await p.locator('#json').evaluate(el=>el.selectionStart===0 && el.selectionEnd===el.value.length));
  await p.evaluate(()=>{ testCopy.mode='pause'; });
  await p.locator('#copy').click();
  await set(p,{operator:pair.operator});
  await p.evaluate(()=>window.resumeCopy());
  await verify(p,{operator:pair.operator},'복사 대기 중 변경',true);
  assert.equal(await p.locator('#status').getAttribute('data-state'),'error');
}

async function layout(p,widths) {
  await set(p,complete);
  await p.evaluate(()=>{ document.getElementById('seller').open=true; document.getElementById('json-panel').open=true; });
  for(const width of widths) {
    await p.setViewportSize({width,height:750});
    assert.ok(await p.evaluate(()=>{
      const blocks = document.querySelectorAll('main,section,fieldset,legend,label,summary,div,button,aside,footer,textarea');
      return document.documentElement.scrollWidth === innerWidth &&
        [...blocks].every(el=>!el.clientWidth || el.scrollWidth <= el.clientWidth+1);
    }),width+'px 본문 잘림');
  }
}

for (const minimum of [0,28]) {
  const browser = await chromium.launch({args:['--blink-settings=minimumFontSize='+minimum]});
  try {
    const {p,privateOnly}=await open(browser);
    await emptyState(p,'처음 열기');
    if (!minimum) {
      await keyboard(p);
      await clipboard(p);
      for(const [i,data] of samples.entries()) await verify(p,data,'가상 입력 '+i);
    }
    for (const colorScheme of ['light','dark']) {
      await p.emulateMedia({colorScheme});
      await layout(p,[320,360,390,580,768,881,1280]);
    }
    await privateOnly();
    await p.reload();
    await emptyState(p,'새로고침');
    await privateOnly(2);
    await set(p,complete);
    await p.goto('about:blank');
    await p.goBack();
    await emptyState(p,'뒤로 가기');
    await localOnly(browser);
  } finally { await browser.close(); }
}
console.log('공개 연락처 설정 통과 · 가상 입력 '+samples.length+'개, 키보드, 복사 대체, 밝기 2종, 글자 2종, 폭 7종, 로컬 전용');
