// 앱 버전이 거꾸로 가지 않는지 봅니다: node suneung-siljeon/scripts/check-version.mjs [비교할 브랜치]
// 오래된 폴더를 그대로 올려 그 사이의 작업이 통째로 사라지는 일을 막으려고 둡니다.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const base = process.argv[2] || 'origin/main', file = 'suneung-siljeon/public/sw.js';
const ver = s => +(s.match(/const V = '[a-z-]+-v(\d+)'/) || [])[1];
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
let old = NaN; try { old = ver(git('show', `${base}:${file}`)); } catch {}
const now = ver(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'));
if (now < old) { console.error(`::error::sw 버전이 v${old}에서 v${now}(으)로 내려갔습니다. 오래된 사본을 올린 것이 아닌지 확인하세요.`); process.exit(1); }
console.log(`버전 확인: ${Number.isFinite(old) ? 'v' + old : '없음'} → v${now}`);
