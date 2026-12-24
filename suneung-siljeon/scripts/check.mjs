// 구조 검사 (의존성 없음): 레이어 규칙 · sw.js 캐시 목록 · 파일 크기
// 쓰는 법: node suneung-siljeon/scripts/check.mjs        검사만 (실패 시 exit 1)
//          node suneung-siljeon/scripts/check.mjs --fix  sw.js의 FILES 목록을 실제 파일에 맞춰 다시 씀
import fs from 'fs';
import path from 'path';
import { Script } from 'node:vm';
import { fileURLToPath } from 'url';
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const JS = path.join(PUB, 'js');
const fix = process.argv.includes('--fix');
const errs = [], warns = [];
const walk = d => fs.readdirSync(d).flatMap(f => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(JS).filter(f => f.endsWith('.js')).map(f => path.relative(JS, f).split(path.sep).join('/')).sort();

// 1) 레이어: 아래 층만 import할 수 있어요 (같은 폴더끼리는 허용)
const layerOf = f => f === 'main.js' ? 'main' : f === 'config.js' ? 'lib' : f === 'domain/data.js' ? 'lib' : f.split('/')[0];
const ALLOW = {
  lib: ['lib'],
  widgets: ['lib'],
  core: ['lib', 'core'],
  domain: ['lib', 'core', 'domain'],
  services: ['lib', 'core', 'domain', 'services'],
  exam: ['lib', 'core', 'domain', 'services', 'widgets', 'exam'],
  views: ['lib', 'core', 'domain', 'services', 'widgets', 'exam', 'views'],
  main: ['lib', 'core', 'domain', 'services', 'widgets', 'exam', 'views'],
};
for (const f of files) {
  const src = fs.readFileSync(path.join(JS, f), 'utf8');
  const me = layerOf(f);
  for (const m of src.matchAll(/^import [^'"]*from ['"](\.[^'"]+)['"]/gm)) {
    const to = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
    if (!files.includes(to)) { errs.push(`${f}: 없는 파일 import ${m[1]}`); continue; }
    if (!ALLOW[me]?.includes(layerOf(to))) errs.push(`레이어 위반: ${f} (${me}) → ${to} (${layerOf(to)})`);
  }
  const n = src.split('\n').length;
  if (n > 300) warns.push(`${f}: ${n}줄 (300줄 넘음. 쪼개기 고려)`);
}

// 2) sw.js FILES: 앱 js/css가 모두 들어 있어야 오프라인에서 안 깨져요
const swPath = path.join(PUB, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');
// 목록이 맞아도 워커 자체에 구문 오류가 있으면 새 버전이 설치되지 않습니다.
try { new Script(sw, { filename: 'sw.js' }); } catch (e) { errs.push('sw.js 구문 오류 ' + e.message); }
const m = sw.match(/const FILES = \[([^\]]*)\];/);
if (!m) { console.error('FAIL sw.js FILES 선언을 찾지 못했습니다.'); process.exit(1); }
const listed = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
const want = files.map(f => 'js/' + f);
const missing = want.filter(f => !listed.includes(f));
const stale = listed.filter(f => !fs.existsSync(path.join(PUB, f)));
if (missing.length || stale.length) {
  if (fix) {
    const keep = listed.filter(f => !f.startsWith('js/') && fs.existsSync(path.join(PUB, f)));
    const head = keep.filter(f => !f.includes('/')), rest = keep.filter(f => f.includes('/'));
    const all = [...head.filter(f => f !== 'manifest.webmanifest'), ...want, ...rest, ...(head.includes('manifest.webmanifest') ? [] : [])];
    const mi = all.indexOf(rest.find(f => f.startsWith('icons/')) ?? ''); if (head.includes('manifest.webmanifest')) all.splice(mi < 0 ? all.length : mi, 0, 'manifest.webmanifest');
    sw = sw.replace(m[0], `const FILES = [${all.map(f => `'${f}'`).join(', ')}];`);
    fs.writeFileSync(swPath, sw);
    console.log('sw.js FILES 갱신함. 캐시 버전(V)도 올렸는지 확인하세요');
  } else errs.push(`sw.js FILES 불일치. 빠짐: ${missing.join(', ') || '-'} / 없는 파일: ${stale.join(', ') || '-'} (→ --fix)`);
}

// 2-1) 소개와 시간표도 앱과 함께 저장합니다. 주소에 붙은 버전은 제외합니다.
const cached = new Set([...(sw.match(/const FILES = \[([^\]]*)\];/)?.[1] || '').matchAll(/'([^']+)'/g)].map(x => x[1]));
function checkCached(key) {
  if (!cached.has(key)) errs.push('sw.js FILES에 없음: ' + key);
}
for (const doc of ['index.html', 'intro.html', '2028.html', 'classroom.html', 'invite.html']) {
  checkCached(doc);
  const html = fs.readFileSync(path.join(PUB, doc), 'utf8');
  for (const [, link, src] of html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"|<(?:script|img)\b[^>]*src="([^"]+)"/g)) {
    const href = link || src;
    if (!/^(?:https?:)?\/\//.test(href)) checkCached(href.split('?')[0].replace(/^\.?\//, ''));
  }
}
for (const f of walk(path.join(PUB, 'intro'))) {
  if (/\.(js|css)$/.test(f)) checkCached(path.relative(PUB, f).split(path.sep).join('/'));
}
checkCached('img/mascot/mark.webp');
checkCached('intro/30s-omr.pdf');

// 2-2) 첫 접속 때 모듈을 단계마다 기다리지 않게 index.html이 main.js가 쓰는 파일을 한꺼번에 미리 받아요 (느린 통신에서 약 20% 빨라짐)
{
  const p = path.join(PUB, 'index.html'), html = fs.readFileSync(p, 'utf8'), seen = new Set(), walk = f => {
    if (seen.has(f)) return; seen.add(f);
    for (const m of fs.readFileSync(path.join(PUB, f), 'utf8').matchAll(/^\s*(?:(?:import|export)\b[^'"\n;]*?from|import)\s*['"](\.[^'"]+\.js)['"]/gm)) walk(path.posix.join(path.posix.dirname(f), m[1]));
  };
  walk('js/main.js'); seen.delete('js/main.js');
  // 소개 페이지로 보내는 첫 방문에는 받지 않아요(window.toIntro)
  const want = `<!-- preload (check.mjs --fix가 씀) --><script>window.toIntro||'${[...seen].map(f => f.slice(3, -3)).sort().join(' ')}'.split(' ').forEach(f=>{const l=document.createElement('link');l.rel='modulepreload';l.href='js/'+f+'.js';document.head.append(l)})</script><!-- /preload -->`, re = /<!-- preload [\s\S]*?<!-- \/preload -->/;
  if (html.match(re)?.[0] !== want) {
    if (fix && re.test(html)) { fs.writeFileSync(p, html.replace(re, () => want)); console.log('index.html 미리 받기 목록 갱신함'); }
    else errs.push('index.html의 미리 받기(modulepreload) 목록이 실제 모듈과 다름 (→ --fix)');
  }
}

// 3) index.html 진입점
if (!fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').includes('src="js/main.js"')) errs.push('index.html이 js/main.js를 불러오지 않음');

warns.forEach(w => console.log('WARN', w));
errs.forEach(e => console.log('FAIL', e));
console.log(errs.length ? 'CHECK FAILED' : `CHECK OK (${files.length} modules)`);
process.exit(errs.length ? 1 : 0);
