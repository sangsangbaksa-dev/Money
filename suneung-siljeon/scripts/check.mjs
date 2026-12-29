// 구조 검사 (의존성 없음): 레이어 규칙 · sw.js 캐시 목록 · 파일 크기 · 화면이 쓰는 파일이 실제로 있는지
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

// 2-1) public의 문서는 모두 앱과 함께 저장합니다(빠지면 오프라인에서 앱 화면이 대신 열립니다). 주소에 붙은 버전은 제외합니다.
const cached = new Set([...(sw.match(/const FILES = \[([^\]]*)\];/)?.[1] || '').matchAll(/'([^']+)'/g)].map(x => x[1]));
function checkCached(key) {
  if (!cached.has(key)) errs.push('sw.js FILES에 없음: ' + key);
}
for (const doc of fs.readdirSync(PUB).filter(f => f.endsWith('.html'))) {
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
for (const part of ['watch', 'hand', 'proctor', 'paper']) checkCached('img/exam-' + part + '.webp');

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

// 4) 화면이 쓰는 그림·소리·글꼴·스타일·문서가 실제로 있는지 (이름을 바꾸거나 옮길 때 빠지면 그 자리만 조용히 비어 보여요)
// 확실한 것만 봐요: HTML 속성, CSS url(), manifest, JS 문자열 가운데 public의 폴더 이름으로 시작하는 주소.
{
  const EXT = 'png|webp|svg|jpe?g|gif|ico|avif|m?js|css|woff2?|ttf|otf|mp3|m4a|ogg|wav|mp4|webm|pdf|json|wasm|html|webmanifest';
  const HOME = 'https://suneungsiljeon.vercel.app/', ANY = '\u0001'; // ANY: 템플릿의 ${…} 자리. 그 자리에 무엇이든 맞는 파일이 하나는 있어야 해요
  const rel = f => path.relative(PUB, f).split(path.sep).join('/');
  const all = walk(PUB).map(rel), have = new Set(all), dirs = [...new Set(all.filter(f => f.includes('/')).map(f => f.split('/')[0]))];
  const exists = p => p.includes(ANY) ? all.some(f => new RegExp('^' + p.split(ANY).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+') + '$').test(f)) : have.has(p) || (p === '' || p.endsWith('/')) && all.some(f => f.startsWith(p));
  const holes = src => { // `${…}`를 ANY 한 글자로. 안에 든 따옴표·중괄호에 속지 않게 짝을 세요
    let out = '';
    for (let i = 0; i < src.length; i++) {
      if (src[i] !== '$' || src[i + 1] !== '{') { out += src[i]; continue; }
      let depth = 0; do { i++; if (src[i] === '{') depth++; else if (src[i] === '}') depth--; } while (depth && i < src.length);
      out += ANY;
    }
    return out;
  };
  // 설명 글에 적힌 파일 이름은 빼요. 앞에 공백이 있는 것만 주석으로 봐서 'https://'와 image/* 는 건드리지 않아요
  const plainJs = s => s.replace(/(^|\s)\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');
  const plainCss = s => s.replace(/\/\*[\s\S]*?\*\//g, ' '), plainHtml = s => s.replace(/<!--[\s\S]*?-->/g, ' ');
  const gone = new Set();
  const see = (from, base, raw) => {
    let u = raw.trim().replace(/&amp;/g, '&');
    if (u.startsWith(HOME)) u = u.slice(HOME.length - 1);
    if (!u || /^(?:[a-z][\w+.-]*:|\/\/|#|\?)/i.test(u)) return; // 다른 사이트·mailto·data:·같은 화면 안 이동
    u = u.replace(/[?#].*$/s, '');
    const p = u.startsWith('/') ? u.slice(1) : path.posix.normalize(path.posix.join(base, u)).replace(/^\.\/?/, '');
    if (!p.startsWith('api/') && !exists(p)) gone.add(`${from}: 없는 파일 ${raw.replaceAll(ANY, '*')}`);
  };
  const scanJs = (from, src, dir) => {
    src = holes(plainJs(src));
    // 화면 문서는 모두 public 바로 아래에 있으므로 'img/…'는 public 기준, './…'(import·new URL)는 그 모듈 기준이에요
    for (const [, u] of src.matchAll(new RegExp(`(?<=['"\`(=,\\s])((?:${dirs.join('|')})/[\\w./\u0001-]*\\.(?:${EXT}))(?=[?#'"\`)\\s,])`, 'g'))) see(from, '', u);
    for (const [, u] of src.matchAll(new RegExp(`['"\`](/?[\\w-]+\\.(?:html|webmanifest))(?=[?#'"\`])`, 'g'))) see(from, '', u);
    for (const [, u] of src.matchAll(/\b(?:import|from)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) see(from, dir, u);
    for (const [, u] of src.matchAll(/new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) see(from, dir, u);
    for (const [, name, root] of src.matchAll(/(\w+) = new URL\(\s*['"](\.{1,2}\/[^'"]+\/)['"]\s*,\s*import\.meta\.url\s*\)/g))
      for (const [, tail] of src.matchAll(new RegExp(`\\b${name} \\+ '([\\w./-]+)'`, 'g'))) see(from, dir, root + tail);
  };
  for (const f of all.filter(f => !f.startsWith('vendor/'))) {
    const src = /\.(?:html|js|css|webmanifest)$/.test(f) ? fs.readFileSync(path.join(PUB, f), 'utf8') : '', dir = path.posix.dirname(f);
    if (f.endsWith('.html')) {
      const h = plainHtml(src);
      for (const [, tag] of h.matchAll(/<([a-z][^<>]*)>/gi)) {
        for (const [, , u] of tag.matchAll(/\s(?:src|href|poster)=(["'])(.*?)\1/g)) see(f, dir, u);
        for (const [, , list] of tag.matchAll(/\s(?:srcset|imagesrcset)=(["'])(.*?)\1/g)) list.split(',').forEach(x => see(f, dir, x.trim().split(/\s+/)[0]));
        const card = tag.match(/\scontent=(["'])(.*?)\1/)?.[2]; if (card?.startsWith(HOME)) see(f, dir, card);
      }
      for (const [, js] of h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) scanJs(f, js, dir);
      for (const [, css] of h.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) for (const [, , u] of plainCss(css).matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) see(f, dir, u);
    } else if (f.endsWith('.css')) {
      const css = plainCss(src);
      for (const [, , u] of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) see(f, dir, u);
      for (const [, u] of css.matchAll(/@import\s+["']([^"']+)["']/g)) see(f, dir, u);
    } else if (f.endsWith('.webmanifest')) {
      const m = JSON.parse(src); for (const x of [...(m.icons || []), ...(m.screenshots || [])]) see(f, dir, x.src);
      for (const x of m.shortcuts || []) { see(f, dir, x.url); (x.icons || []).forEach(i => see(f, dir, i.src)); }
    } else if (f.endsWith('.js')) scanJs(f, src, dir);
  }
  errs.push(...gone);
}

warns.forEach(w => console.log('WARN', w));
errs.forEach(e => console.log('FAIL', e));
console.log(errs.length ? 'CHECK FAILED' : `CHECK OK (${files.length} modules)`);
process.exit(errs.length ? 1 : 0);
