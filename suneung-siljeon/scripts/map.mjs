// docs/ARCHITECTURE.md의 "모듈 지도" 구간을 실제 코드에서 다시 만들어요 (파일별 줄 수·export·의존).
// 쓰는 법: node suneung-siljeon/scripts/map.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS = path.join(ROOT, 'public', 'js');
const DOC = path.join(ROOT, 'docs', 'ARCHITECTURE.md');
const walk = d => fs.readdirSync(d).flatMap(f => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(JS).filter(f => f.endsWith('.js')).map(f => path.relative(JS, f).split(path.sep).join('/')).sort();
const rows = files.map(f => {
  const src = fs.readFileSync(path.join(JS, f), 'utf8');
  const ex = [...src.matchAll(/^export (?:async )?(?:function\*? |const |let |class )([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
  const dep = [...src.matchAll(/^import [^'"]*from ['"](\.[^'"]+)['"]/gm)].map(m => path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])).replace(/\.js$/, ''));
  return `| \`${f}\` | ${src.split('\n').length} | ${ex.join(', ') || '-'} | ${dep.join(', ') || '-'} |`;
});
const table = `<!-- map:start (node suneung-siljeon/scripts/map.mjs 로 다시 만듦. 손으로 고치지 말 것) -->\n| 파일 | 줄 | export | import |\n|---|---|---|---|\n${rows.join('\n')}\n<!-- map:end -->`;
let doc = fs.readFileSync(DOC, 'utf8');
// 함수로 넘겨요. 글자로 넘기면 export 이름 '$$'가 '$'로 바뀌어 적혀요
doc = doc.replace(/<!-- map:start[\s\S]*?<!-- map:end -->/, () => table);
fs.writeFileSync(DOC, doc);
console.log('map updated:', files.length, 'files');
