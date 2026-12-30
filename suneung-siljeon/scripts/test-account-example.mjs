// 가입 전에 진입 경로에 맞는 예시와 공개 링크를 본다. 외부 인증·파일 입력 없음.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({args: ['--mute-audio']});
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], headers = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'apikey' };
  const js = body => ({ contentType: 'application/javascript', headers, body });
  let external = { google: false, kakao: false }, local = false;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin === 'https://fixture.invalid' && pathname === '/auth/v1/settings')
      return route.fulfill({ headers, json: { external } });
    if (origin === 'https://esm.sh') return route.fulfill(js(`export const createClient = () => ({
      auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } }
    });`));
    if (origin !== base || route.request().method()!=='GET') return route.abort();
    if (pathname === '/js/config.js') return route.fulfill(js(local ? 'export const CONFIG = {};' :
      "export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'fixture' };"));
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  page.setDefaultTimeout(8500);
  const el=s=>page.locator(s);
  for (const [view,copy,link] of [
    ['setup','종료 10분 전','2028.html'],
    ['workbook','두 근의 합','paper-trial.html'],
    ['academy','답안지 3장 예시','academy.html']
  ]) {
    await page.goto(base+'/#'+view);
    await el('#auth').waitFor();
    await page.waitForFunction(t=>document.querySelector('.access-example')?.textContent.includes(t),copy);
    const email=el('#auth [name=email]');
    await email.fill('test@example.invalid');
    for(const width of [320,390,760,820,1024,1280]) {
      const dark=width===320||width===820||width===1280;
      await page.setViewportSize({width,height:width<600?760:880});
      await page.emulateMedia({colorScheme:dark?'dark':'light'});
      const large=width>=760;
      assert.equal(await el('.access-example').isVisible(),large);
      assert.equal(await el(large?'.access-sample':'.access-demo').getAttribute('href'),link);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),view+' '+width);
      if(large) {
        assert.equal(await el('.access-poster').evaluate(t=>t.scrollWidth<=t.clientWidth+1 && t.scrollHeight<=t.clientHeight+1),true);
        if(view==='academy') {
          assert.equal(await el('.access-mark .ink').count(),2);
          assert.equal(await el('.access-mark .faint').count(),1);
        }
      }
      if(process.env.SUNEUNG_QA_OUTPUT) {
        await email.blur();
        await page.evaluate(async()=>{
          await document.fonts.ready;
          await Promise.all([...document.images].filter(i=>i.offsetWidth).map(i=>i.decode()));
        });
        await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'access-'+view+'-'+width+'.png'),fullPage:true});
      }
    }
    if(view==='workbook') {
      await el('input[value=academy]').check();
      assert.match(await el('.access-example').innerText(),/답안지 3장/);
      assert.equal(await el('[name=name]').getAttribute('placeholder'),'학부모 안내문에 쓸 이름');
      assert.equal(await email.inputValue(),'test@example.invalid');
      await el('input[value=student]').check();
      assert.match(await el('.access-example').innerText(),/두 근의 합/);
      assert.equal(await el('[name=name]').getAttribute('placeholder'),'성적표에 쓸 이름');
      assert.equal(await email.inputValue(),'test@example.invalid');
    }
    await el('#tab-in').click();
    assert.equal(await email.inputValue(),'test@example.invalid');
    assert.ok((await el('.access-example').innerText()).includes(copy));
    await el('#tab-up').click();
    assert.equal(await email.inputValue(),'test@example.invalid');
    await page.goto('about:blank');
  }
  assert.deepEqual(errors,[]);
  console.log('OK 진입 목적별 안내·역할 전환·가입과 로그인·모바일 및 데스크톱');
} finally { await browser.close(); }
