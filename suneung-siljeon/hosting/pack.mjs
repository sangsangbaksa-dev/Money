// 후보 디렉터리만 변경한다. 원본 public과 기존 앱의 import 경로는 바꾸지 않는다.
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const textFile = f => /\.(?:css|html|js|webmanifest|xml|txt)$/.test(f);
const read = f => readFile(f,'utf8');
const hash = text => createHash('sha256').update(text).digest('hex').slice(0,12);
async function files(root, rel = '') {
  const result=[];
  for(const e of await readdir(path.join(root,rel), { withFileTypes:true })) {
    const name=rel+e.name;
    if(e.isSymbolicLink() || e.name.startsWith('.'))throw Error('공개 목록 밖의 파일이 있습니다.');
    if(e.isDirectory()) result.push(...await files(root,name+'/'));
    else if(e.isFile())result.push(name);
    else throw Error('일반 파일만 묶을 수 있습니다.');
  }
  return result.sort();
}

// 공개 소개, 인쇄, 시간표는 원래의 모듈을 사용하므로 그 하위 의존 파일도 보관한다.
async function secondaryPages(root,names) {
  const required=new Set(names.filter(f=>f.startsWith('intro/') || (f.endsWith('.html') && f!=='index.html')));
  for(const f of required) {
    if (!/\.(?:js|html|css)$/.test(f))continue;
    const body=await read(path.join(root,f));
    for(const [,link] of body.matchAll(/(?:from\s+|import\s*\(?\s*|(?:href|src)=)["']([^"'\s?#]+\.(?:js|css))(?:[?#][^"']*)?["']/g)){
      if(/^(?:[a-z]+:|\/\/)/i.test(link))continue;
      const target=path.posix.normalize(link.startsWith('/')?link.slice(1):path.posix.join(path.posix.dirname(f),link));
      if(names.includes(target)) required.add(target);
    }
  }
  return required;
}

// 계정이 필요한 배포판만 첫 화면을 로그인과 맞춘다. 로컬 연습판은 바로 앱을 연다.
export function entryDocument(html,version) {
  if(version!=='web' && version!=='netlify')return html;
  if(!html.includes('<html lang="ko">'))throw Error('앱의 첫 화면 표시를 확인하세요.');
  return html.replace('<html lang="ko">','<html lang="ko" data-member-app>');
}

// 소개로 이동하는 동안 브라우저가 시험 화면 전체를 미리 받지 않도록 한다.
// 스타일을 늦게 받는 브라우저에서도 서식 없는 로그인 화면을 먼저 보여 주지 않는다.
export function entryResources(combined,loaded) {
  const preload=[...loaded].map(f=>`<link rel="modulepreload" href="${f}">`).join('\n');
  return `<template id="app-files">
<link rel="stylesheet" href="${combined}" blocking="render">
${preload}
</template>
<style>
html[data-await-css]{background:#f5f7fd}
html[data-await-css][data-auth-start]{background:#fff}
@media(prefers-color-scheme:dark){
  html[data-await-css]:not([data-theme-mode=light]){background:#0d1324}
  html[data-await-css][data-auth-start]:not([data-theme-mode=light]){background:#171f34}
}
html[data-await-css][data-theme-mode=dark]{background:#0d1324}
html[data-await-css][data-auth-start][data-theme-mode=dark]{background:#171f34}
html[data-await-css] body{visibility:hidden}
</style>
<script>
  {
    const files = document.getElementById('app-files');
    if (!window.toIntro) {
      const root = document.documentElement, style = files.content.querySelector('link[rel=stylesheet]');
      root.dataset.awaitCss = '';
      style.onload = style.onerror = () => { delete root.dataset.awaitCss; };
      files.before(files.content);
    }
    files.remove();
  }
</script>`;
}

export async function packClient({source,output,transform=(file,value)=>value,version}) {
  const src=path.resolve(source), out=path.resolve(output);
  if (!/^[a-z0-9-]{2,26}$/.test(version) || src===out || out.startsWith(src+path.sep))throw Error('잘못된 배포 경로 또는 버전');
  const builder=createRequire(import.meta.url)('esbuild');
  if(builder.version!=='0.28.2')throw Error('esbuild 0.28.2가 필요합니다.');
  const names=await files(src);
  await mkdir(out);
  const folders=new Set(names.map(name=>path.dirname(path.join(out,name))));
  for(const folder of folders)await mkdir(folder,{recursive:true});
  for(const file of names) {
    const data=await readFile(path.join(src,file));
    const value=textFile(file) ? transform(file,data.toString('utf8')) : data;
    await writeFile(path.join(out,file),value,{flag:'wx'});
  }
  const index=path.join(out,'index.html');
  let html=entryDocument(await read(index),version);
  const swFile=path.join(out,'sw.js'), sw=await read(swFile);
  const list=sw.match(/^const FILES = (\[[^\n]+\]);/m);
  if(!list || !/<!-- preload .+?<!-- \/preload -->/.test(html) || !html.includes('src="js/main.js"'))throw Error('진입점이나 저장 목록이 바뀌었습니다.');
  const original=JSON.parse(list[1].replaceAll("'",'"'));
  if(!original.includes('js/main.js') || original.some(f=>!names.includes(f)))throw Error('기존 앱의 저장 목록에 없는 파일');
  const needed=await secondaryPages(out,names);
  const styles=[...html.matchAll(/<link rel="stylesheet" href="((?:css\/[\w-]+|styles)\.css)">/g)];
  if(!styles.length || styles.some(([,f])=>!original.includes(f)))throw Error('스타일 목록 확인 필요');
  const css=(await Promise.all(styles.map(([,f])=>read(path.join(out,f))))).join('\n');
  const combined='css/app-'+hash(css)+'.css';
  await writeFile(path.join(out,combined),css,{flag:'wx'});
  for(const [tag] of styles)html=html.replace(tag,'');

  // 모듈 기준 상대 경로가 두 단계인 PDF, 안내 방송, 배경음, 3D 모형의 위치를 유지한다.
  // 별도 페이지에서 불러도 로그인, 시험 답안, 동기화, 소리 상태가 하나씩만 있어야 한다.
  // 각 경로에서 같은 ESM 내보내기를 다시 제공해 독립 복사본을 만들지 않는다.
  const runtime=['core/state','core/store','core/router','core/ui','lib/account','lib/noise',
    'exam/session','exam/omr','exam/score','domain/model','services/ai'].map(name=>'js/'+name+'.js');
  const build=await builder.build({
    absWorkingDir:out, entryPoints:['js/main.js',...runtime], outdir:'js/app', entryNames:'[name]-[hash]',
    chunkNames:'part-[hash]', bundle:true, splitting:true, platform:'browser', format:'esm',
    target:['es2022'], charset:'utf8', minify:true, legalComments:'inline',
    external:['../../vendor/three/three.min.js','../config.js'], metafile:true, write:false, logLevel:'silent'
  });
  const chunks=Object.keys(build.metafile.outputs);
  const main=chunks.find(f=>build.metafile.outputs[f].entryPoint==='js/main.js');
  if(!main || !chunks.every(f=>/^js\/app\/[a-z]+-[A-Z0-9]+\.js$/.test(f)))throw Error('예상하지 않은 앱 묶음');
  await mkdir(path.join(out,'js','app'));
  for(const item of build.outputFiles) {
    if(!chunks.includes(path.relative(out,item.path).split(path.sep).join('/')))throw Error('묶음 경로 불일치');
    await writeFile(item.path,item.contents,{flag:'wx'});
  }
  for(const name of runtime) {
    const entry=chunks.find(chunk=>build.metafile.outputs[chunk].entryPoint===name);
    if(!entry || !names.includes(name))throw Error('공용 모듈 경로 확인 필요');
    const link=path.posix.relative(path.posix.dirname(name),entry);
    await writeFile(path.join(out,name),`export * from '${link}';\n`);
    needed.add(name);
  }
  // 이전 주소에 남은 진입점과 새 묶음을 모두 저장해야 다음 방문이 오프라인이어도 열린다.
  await writeFile(path.join(out,'js','main.js'),`import './${main.slice(3)}';\n`);
  needed.add('js/main.js');
  const loaded=new Set([main]);
  for(const chunk of loaded)for(const ref of build.metafile.outputs[chunk].imports) {
    if(!ref.external && ref.kind==='import-statement')loaded.add(ref.path);
  }
  html=html.replace(/<!-- preload .+?<!-- \/preload -->/,entryResources(combined,loaded));
  await writeFile(index,html);
  const replaced=new Set([...Object.keys(build.metafile.inputs),...styles.map(([,f])=>f)]);
  const cache=[...original.filter(f=>!replaced.has(f) || needed.has(f)),combined,...chunks];
  if(cache.some(f=>!names.includes(f) && !chunks.includes(f) && f!==combined))throw Error('저장 파일 검증 실패');
  const key=sw.match(/const V = '(suneung-siljeon-v\d+)'/)?.[1];
  if(!key || new Set(cache).size!==cache.length)throw Error('저장 버전 검증 실패');
  const revision=String(Number.parseInt(hash(version+'|'+html),16)).padStart(15,'0');
  await writeFile(swFile,sw.replace(list[0],'const FILES = '+JSON.stringify(cache)+';')
    .replace(key,key+revision));
  return {original:original.length,cache:cache.length,styles:styles.length,main,chunks:chunks.length,initial:loaded.size};
}
