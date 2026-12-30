// 운영자 PC에서 예시 반만 시연합니다. 공개 앱의 판독·채점·리포트 구현을 그대로 씁니다.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path => readFile(resolve(root, 'public', path), 'utf8');
const offline = {
  'lib/account': "export const signedIn=()=>false, kind=()=>'', configured=false, currentUser=()=>null, db=()=>{throw Error('오프라인')};",
  'lib/account-task': 'export const accountGuard=()=>()=>false;',
  'views/photo': 'export const fileKeys=()=>{};',
  'views/academy-paste': 'export const draftOf=()=>({scan:[]}),keepDraft=()=>{};',
  // 파일로 여는 체험에는 원문과 6명분 출력 예시를 별도 PDF로 제공합니다.
  'views/academy-demo-packet': 'export const mountDemoPacket=()=>{};',
  'views/academy-clip': 'export const wireAcademyClip=()=>{};',
  'views/academy-original-clip': 'export const wireOriginalClip=()=>{};',
};

// 공개 화면의 구조가 달라지면 외부 동작이 남은 파일을 만들지 않고 멈춥니다.
function change(code, pattern, to) {
  const next = code.replace(pattern, () => to);
  if (next === code) throw Error(`체험판 원본 확인 필요 ${pattern}`);
  return next;
}
function standalone(b) {
  b.onLoad({filter: /[\\/]js[\\/](lib|views)[\\/][\w-]+\.js$/}, async ({path}) => {
    const name = path.replaceAll('\\', '/').split('/js/').pop().slice(0,-3);
    if (Object.hasOwn(offline, name)) return { contents: offline[name] };
    if (!['views/academy-demo','views/academy-parent'].includes(name)) return;
    let code = (await readFile(path,'utf8')).replace(/\r\n/g,'\n');
    if (name.endsWith('-demo')) {
      code = change(code, "show(requested && !followup ? asked : 'book', null, followup)", "show('scan')");
      code = change(code, "const action = start === back || kind() === 'academy' ? '학원 관리' : signedIn() ? '홈으로' : '내 반 만들기';", "const action='처음부터';");
      code = change(code, "$('#acdemoback').onclick = enter;", "$('#acdemoback').onclick = () => location.reload();");
      code = change(code, 'id="acback" aria-label="뒤로">${icon(\'back\')}', 'id="acback" aria-label="진행 안내" title="진행 안내"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.55 2.55 0 1 1 4 2.1c-1.1.8-1.5 1-1.5 2.1M12 16.5v.1"/></svg>');
      code = change(code, '예시 반을 나가면 원래 점수로 돌아갑니다.', '처음부터 다시 시작하면 원래 점수로 돌아갑니다.');
    } else {
      code = change(code, '문자·카톡으로 보내기', '학부모 안내문 예시');
      code = change(code, /<div class="acsendrow"><button class="btn pri" id="accopy"[\s\S]*?직접 보내 주세요\.<\/p>/, '<p class="muted small">이 화면에서는 안내문만 확인합니다. 실명이나 연락처는 적지 마세요.</p>');
      code = change(code, /const message = \$\('#acmsg'\)[\s\S]*?(?=const fill = )/, "const message = $('#acmsg');\n  $('#acback').onclick = back;\n  ");
      code = change(code, /const a = \$\('#acsmsgo'\)[^\n]+/, '};');
      code = change(code, /\$\('#accopy'\)\?\.addEventListener[\s\S]*?(?=\$\('#acprp'\)\.onclick)/, '');
      code = change(code, 'id="acnote"', 'id="acnote" autocomplete="off" spellcheck="false"');
    }
    return {contents:code};
  });
}

export async function buildAcademy(file) {
  if (typeof file !== 'string' || !/\.html$/i.test(file)) throw Error('새 파일 이름을 .html 확장자로 지정하세요.');
  const { build, transform } = createRequire(new URL('../hosting/package.json',import.meta.url))('esbuild');
  const built = await build({absWorkingDir: root, stdin:{resolveDir:root, contents:`
    import {academyDemo} from './public/js/views/academy-demo.js';
    const guide = document.querySelector('#guide');
    document.querySelector('#guide-close').onclick = () => guide.close();
    academyDemo(() => guide.showModal());
  `}, plugins:[{name:'offline',setup:standalone}], bundle:true, platform:'browser',format:'iife',
    target:'es2022',minify:true,charset:'utf8',metafile:true,write:false,logLevel:'silent'});
  const js = built.outputFiles[0].text.replace(/\r\n/g,'\n').replace(/<\/script/gi,'<\\/script');
  if (built.warnings.length || /(?:fetch\s*\(|sendBeacon|window\.open|navigator\.share|localStorage|sessionStorage|indexedDB|XMLHttpRequest)/.test(js))
    throw Error('외부 동작 또는 빌드 경고 확인 필요 ' + built.warnings.map(x=>x.text).join(' '));
  const hash = createHash('sha256').update(js).digest('base64');
  const cssFiles = ['styles.css','css/academy.css','css/academy-original.css','css/theme.css','css/access.css','css/notes.css','css/motion.css','css/tidy.css'];
  const css = (await transform((await Promise.all(cssFiles.map(source))).join('\n'), {loader:'css',minify:true,charset:'utf8'})).code;
  if (/@import|url\((?!["']?data:)|<\/style/i.test(css)) throw Error('외부 스타일 참조 확인 필요');
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>학원 채점 체험 · 수능실전</title><style>${css}
#portable-top{max-width:760px;margin:auto;padding:20px 16px 0;font-size:14px;display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;color:var(--ink2)}
#portable-top strong{color:var(--ink)}#app{padding-bottom:32px}#tabs{display:none}
.acdemo-head #acback{color:var(--ink2);background:transparent;display:grid;place-items:center}
#guide{border:none;padding:24px;border-radius:18px;background:var(--card);color:var(--ink);width:min(420px,92vw);margin:auto;line-height:1.65}
#guide h2{font-size:21px;margin:0}#guide ol{margin:16px 0;padding-left:1.45em}#guide li+li{margin-top:8px}#guide button{width:100%}
#guide::backdrop{background:rgba(10,24,46,.45)}
@media print{#portable-top,#guide{display:none!important}}
</style></head><body data-view="acdemo" class="guest">
<div id="portable-top"><strong>수능실전</strong><span>학원용 오프라인 체험</span></div>
<main id="app"></main><nav id="tabs" hidden></nav>
<dialog id="guide" aria-labelledby="guide-title"><h2 id="guide-title">답안지에서 상담까지</h2>
<ol><li>흐린 8번, 비어 있는 15번, 두 칸에 표시한 12번을 차례로 확인합니다.</li>
<li>답안지와 표시를 대조한 뒤 성적표에서 바뀐 점수를 확인합니다.</li>
<li>두 시험을 비교해 다시 틀린 유형과 복습할 문항을 확인합니다. 복습지를 나눠 줄 때는 대조 기호와 학생 번호를 함께 확인합니다.</li>
<li>‘여러 재시험 모아 보기’에서 1주차를 본시험으로 고르고 ‘전체 선택’을 누릅니다. 재시험 2개를 비교하면 3주차에 결시한 정우진 학생은 2주차 결과로 표시됩니다.</li>
<li>학생 이름을 눌러 학부모 리포트를 엽니다. 한마디를 덧붙여 한 장으로 인쇄할 수 있습니다.</li></ol>
<p>학생과 답안은 모두 가상입니다. 창을 닫으면 수정한 내용이 사라집니다.</p>
<button class="btn pri" id="guide-close" autofocus>계속하기</button></dialog>
<noscript>브라우저에서 자바스크립트를 켜고 다시 열어 주세요.</noscript><script>${js}</script></body></html>`;
  await writeFile(file, html, {flag:'wx'});
  return resolve(file);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error('저장할 새 HTML 파일명을 지정하세요.');
  await buildAcademy(process.argv[2]);
}
