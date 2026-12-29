// 자료 묶음에 넣을 파일은 고정 목록으로 관리한다. 서버 설정과 고객 파일은 복사하지 않는다.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';

const here = fileURLToPath(new URL('../', import.meta.url));
const docs = ['academy-proposal','academy-economics','ai-cost','ai-totals','contact-prep'].flatMap(n =>
  ['html','css','js'].map(ext => 'docs/' + n + '.' + ext));
const files = [
  ...docs, 'docs/academy-start.css', 'docs/academy-week.html', 'docs/academy-week.css',
  'public/handouts/math-practice.pdf', 'public/handouts/math-key.pdf', 'public/icons/lockup.svg',
];
export async function assemble(target) {
  // 기존 운영 기록이나 인쇄물을 덮어쓰지 않는다.
  const out = resolve(target);
  await mkdir(dirname(out), { recursive:true });
  await mkdir(out);
  await Promise.all(['docs','public/handouts','public/icons'].map(d =>
    mkdir(join(out,d),{recursive:true})));
  for(const name of files) await copyFile(join(here,name),join(out,name));
  const destination = join(out,'docs');
  execFileSync(process.execPath,[join(here,'scripts/academy-kit.mjs'),destination],{stdio:'inherit'});

  const start = (await readFile(join(here,'docs/academy-start.html'),'utf8'))
    .replaceAll('../public/','public/')
    .replace(/((?:href|src)=")((?:academy-|ai-cost|ai-totals|contact-prep)[^"]+)/g,'$1docs/$2')
    .replace('docs/academy-week.html">선생님용 일주일 비교표<span>인쇄용','docs/academy-week.pdf">선생님용 일주일 비교표<span>PDF · 1쪽')
    .replace('직접 입력</span></a></li>', '직접 입력</span></a></li>\n        <li><a href="docs/academy-trial.pdf">시범 자료 인쇄하기<span>PDF · 2쪽</span></a></li>');
  await writeFile(join(out,'시작.html'),start,{flag:'wx'});
  const browser = await createRequire(import.meta.url)('playwright').chromium.launch();
  try {
    const page = await browser.newPage({locale:'ko-KR',offline:true});
    const issues = [];
    page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))issues.push('네트워크 요청');});
    page.on('requestfailed',r=>issues.push('파일 로딩 오류'));
    page.on('pageerror',e=>issues.push(e.name));
    await page.goto(pathToFileURL(join(destination,'academy-week.html')).href);
    await page.emulateMedia({media:'print'});
    await page.evaluate(()=>document.fonts.ready);
    const pdf = await page.pdf({path:join(destination,'academy-week.pdf'),preferCSSPageSize:true,
      printBackground:true,tagged:true});
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1,'일주일 비교표 A4 한 장');
    await page.emulateMedia({media:'screen'});
    const root = pathToFileURL(out).href + '/';
    await page.goto(new URL('시작.html',root).href);
    const links = await page.locator('a').evaluateAll(els=>els.map(a=>a.href));
    const local = links.filter(x=>x.startsWith(root));
    assert.equal(local.length,10);
    assert.ok(links.every(x=>x.startsWith(root)||x.startsWith('https://')));
    for(const url of local){
      const body = await readFile(fileURLToPath(url));
      assert.ok(body.length>1000);
      if(url.endsWith('.pdf')) assert.equal(body.subarray(0,5).toString(),'%PDF-');
      else {
        await page.goto(url);
        assert.ok(await page.locator('h1').count());
        assert.ok(await page.evaluate(()=>[...document.images].every(e=>e.complete&&e.naturalWidth)));
      }
    }
    assert.deepEqual(issues,[]);
  } finally {await browser.close();}
  console.log('ACADEMY BUNDLE OK · 시작.html · 도구 6개 · 인쇄 파일 4개');
}

if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await assemble(process.argv[2] || 'output/academy');
}
