// node scripts/student-portable.mjs 새파일명.html
// 공통수학 공개 체험의 문항, 풀이 순서와 채점기를 그대로 묶고 외부 진입점은 넣지 않는다.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const source = async file => (await readFile(path.join(root, file), 'utf8')).replace(/\r\n?/g, '\n');
const hash = text => 'sha256-' + createHash('sha256').update(text).digest('base64');
const modules = ['intro/practice-items.js', 'js/lib/practice-items.js', 'js/lib/workbook.js', 'js/lib/calendar-day.js'];

// 원본 구조가 달라지면 외부 기능이 남은 채로 배포되지 않게 생성을 멈춘다.
function replaceOnce(text, pattern, replacement) {
  const parts = text.split(pattern);
  if (parts.length !== 2) throw new Error('미리 풀기 원본 구조가 바뀌었습니다. 오프라인 변환 범위를 확인하세요.');
  return parts[0] + replacement + parts[1];
}

function standaloneScript(text) {
  text = replaceOnce(text, "import { publicPage } from './public-page.js';", '');
  text = replaceOnce(text, 'publicPage(()=>started);', '');
  text = replaceOnce(text, ',started=false,', ',');
  text = text.replace(/^ *started=false;\n/gm, '');
  text = replaceOnce(text, /<div class="actions"><a class="primary" href="\.\/#workbook"[\s\S]*?(?=\n  <\/section>)/,
    '<div class="actions"><button type="button" class="primary" data-restart>처음부터 다시 풀기</button></div>');

  // 답은 현재 화면의 선택값만 읽는다. 전송할 수 있는 폼이나 제출 단추는 만들지 않는다.
  text = replaceOnce(text, '<form>', '<div class="responses">');
  text = replaceOnce(text, '</form>', '</div>');
  text = replaceOnce(text, '<button type="submit" data-mark',
    '<p role="alert" class="notice" hidden></p><button type="button" data-mark');
  text = replaceOnce(text, 'type="radio" name="mine"', 'type="radio" name="mine" autocomplete="off"');
  text = replaceOnce(text, /  const form=work\.querySelector\('form'\)[\s\S]*?    started=true;/,
    `  const panel=work.querySelector('.responses'),result=work.querySelector('[data-result]');
  const mark=panel.querySelector('[data-mark]'),notice=panel.querySelector('.notice');
  panel.oninput=()=>{notice.hidden=true;};
  panel.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input')){
      e.preventDefault();
      if(!e.repeat)mark.click();
    }
  };
  mark.onclick=()=>{
    if(panel.hidden||!panel.isConnected)return;
    const answer=panel.querySelector('input:checked,.short input');
    if(!answer||!answer.validity.valid){
      notice.hidden=false;
      notice.textContent=q.choices.length?'답을 하나 고르세요.':'0부터 9까지의 숫자로 정수를 입력하세요.';
      panel.querySelector('input').focus();
      return;
    }
    const value=answer.value;`);
  return replaceOnce(text, 'form.hidden=true;', 'panel.hidden=true;');
}

async function bundle(text) {
  const { build } = createRequire(new URL('../hosting/package.json', import.meta.url))('esbuild');
  const allowed = new Set(modules.map(file => path.resolve(root, file)));
  const result = await build({
    stdin: { contents: standaloneScript(text), resolveDir: path.join(root, 'intro'), sourcefile: 'practice.js' },
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2020', charset: 'utf8',
    minify: true, treeShaking: true, legalComments: 'none',
    plugins: [{
      name: 'practice-only',
      setup(ctx) {
        ctx.onLoad({ filter: /.*/ }, file => {
          if (!allowed.has(file.path)) throw new Error('허용한 문제 풀이 모듈 외의 의존성이 있습니다.');
        });
      }
    }]
  });
  if (result.outputFiles.length !== 1) throw new Error('추가 파일이 필요합니다.');
  const js = result.outputFiles[0].text.trim();
  if (/<\/script|https?:|localStorage|sessionStorage|indexedDB|serviceWorker|FormData|\.submit\(|fetch\(|XMLHttpRequest|navigator\.|window\.open|data-app|<a\s|<form\b/i.test(js)) {
    throw new Error('오프라인 범위 밖의 코드가 남았습니다.');
  }
  return js;
}

function standaloneStyle(text) {
  if (/@import|url\s*\(|<\/style/i.test(text)) throw new Error('스타일에 외부 자원 참조가 있습니다.');
  return text.replace(/\bform(?=,)/g, '.responses').trim() + `
.brand{display:inline-flex;align-items:center;gap:9px;max-width:100%}
.brand svg{width:31px;height:31px;flex:none}
.offline{display:inline-flex;align-items:center;gap:7px;background:var(--tint);color:var(--focus);font-size:14px;font-weight:680;border-radius:1rem;padding:4px 12px}
.offline::before{content:"";width:8px;height:8px;background:currentColor;border-radius:50%;flex:none}
.notice{margin-top:15px;color:var(--fail);font-weight:650}
.return{padding-bottom:30px}
@media(max-width:390px){nav{min-height:60px}.offline{font-size:13px;padding-inline:9px}}
@media(max-width:300px){[data-mark]{min-width:0}button{max-width:100%;padding-inline:8px}}`;
}

async function render() {
  const [page, originalStyle, originalScript, icon] = await Promise.all([
    source('practice.html'), source('intro/practice.css'), source('intro/practice.js'), source('icons/logo.svg')
  ]);
  const css = standaloneStyle(originalStyle), js = await bundle(originalScript);
  const csp = `default-src 'none'; script-src '${hash(js)}'; style-src '${hash(css)}'; base-uri 'none'; connect-src 'none'; form-action 'none'`;
  const logo = replaceOnce(icon.trim(), /<svg [^>]*>/, '<svg aria-hidden="true" viewBox="0 0 100 100" width="31" height="31">');
  let body = replaceOnce(page, /<head>[\s\S]*?<\/head>/, `<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>공통수학 6문제 · 오프라인 체험 · 수능실전</title>
<style>${css}</style>
</head>`);
  body = replaceOnce(body, /<header>[\s\S]*?<\/header>/, `<header><nav aria-label="수능실전">
  <span class="brand">${logo}수능실전</span><span class="offline">오프라인 체험</span>
</nav></header>`);
  body = replaceOnce(body, '미니 모의고사', '미니 모의고사 · 사설 예시');
  body = replaceOnce(body, /<noscript>[\s\S]*?<\/noscript>/,
    '<noscript>브라우저에서 자바스크립트를 켜고 이 파일을 다시 열어 주세요.</noscript>');
  body = replaceOnce(body, /<div class="return">[\s\S]*?<\/footer>/, `<div class="return">
    <p>연습용 사설 예시 6문제입니다. 틀린 문제는 변형 문제로 연습한 뒤 다시 풀 수 있습니다.<br>
    이 화면에서만 채점합니다. 새로고침하거나 파일을 닫으면 답안과 결과가 사라집니다.</p>
  </div>
</main>`);
  if (/<(?:form|link|script|iframe|object|img)\b|(?:src|action)=|href="(?!#main")|https?:|가입|로그인|PDF|data-app/i.test(body)) {
    throw new Error('오프라인 문서에 허용되지 않은 참조가 있습니다.');
  }
  return replaceOnce(body, '</body>', '<script>' + js + '</script>\n</body>');
}

export async function buildPractice(file) {
  if (typeof file !== 'string' || !file.trim() || path.extname(file).toLowerCase() !== '.html') {
    throw new Error('새 파일 이름을 .html 확장자로 지정하세요.');
  }
  const target = path.resolve(file);
  const html = await render();
  await writeFile(target, html, { flag: 'wx', encoding: 'utf8' });
  return target;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('node scripts/student-portable.mjs 새파일명.html');
    console.log('공통수학 오프라인 체험을 만들었습니다.', await buildPractice(process.argv[2]));
  } catch (error) {
    console.error(error.code === 'EEXIST' ? '같은 이름의 파일이 이미 있습니다. 새 이름을 지정하세요.' : error.message);
    process.exitCode = 1;
  }
}
