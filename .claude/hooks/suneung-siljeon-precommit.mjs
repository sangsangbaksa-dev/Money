// 수능실전 커밋 전 검사 (PreToolUse · Bash)
// git commit 명령일 때만 돈다. suneung-siljeon에 바뀐 파일이 있으면
//  1) scripts/check.mjs 를 돌려 실패하면 커밋을 막고
//  2) 앱 파일(public/js·css·index.html)이 바뀌었는데 sw.js 의 V 가 그대로면 막는다.
// 막을 때는 exit 2 + stderr (Claude에게 이유가 전달됨).
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

let input = '';
try { input = readFileSync(0, 'utf8'); } catch {}
let cmd = '';
try { cmd = JSON.parse(input).tool_input?.command || ''; } catch {}
if (!/\bgit\b[^\n]*\bcommit\b/.test(cmd)) process.exit(0);

const sh = c => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let root;
try { root = sh(`git -C "${process.env.CLAUDE_PROJECT_DIR || '.'}" rev-parse --show-toplevel`); }
catch { process.exit(0); }

// 같은 명령 안에서 git add 하는 경우도 있어서, 스테이징 여부와 상관없이 HEAD 대비 바뀐 파일을 본다.
const changed = execSync(`git -C "${root}" status --porcelain -- suneung-siljeon`, { encoding: 'utf8' })
  .split('\n').filter(Boolean).map(l => l.slice(3).split(' -> ').pop());
if (!changed.length) process.exit(0);

const problems = [];

const r = spawnSync('node', ['suneung-siljeon/scripts/check.mjs'], { cwd: root, encoding: 'utf8' });
if (r.status !== 0) problems.push('구조 검사 실패 (node suneung-siljeon/scripts/check.mjs):\n' + (r.stdout + r.stderr).trim());

const app = changed.filter(f => /^suneung-siljeon\/public\/(js\/|css\/|index\.html$|styles\.css$)/.test(f));
if (app.length) {
  const ver = s => (s.match(/const V = '([^']+)'/) || [])[1];
  const now = ver(readFileSync(`${root}/suneung-siljeon/public/sw.js`, 'utf8'));
  let head;
  try { head = ver(sh(`git -C "${root}" show HEAD:suneung-siljeon/public/sw.js`)); } catch {}
  if (head && now === head) problems.push(
    `앱 파일이 바뀌었는데 sw.js 버전이 그대로예요 (${now}). public/sw.js 의 V 숫자를 +1 해 주세요.\n바뀐 파일: ${app.slice(0, 5).join(', ')}${app.length > 5 ? ' 외' : ''}`);
}

if (problems.length) {
  process.stderr.write('[수능실전 커밋 전 검사] 커밋을 막았어요.\n\n' + problems.join('\n\n') + '\n');
  process.exit(2);
}
process.exit(0);
