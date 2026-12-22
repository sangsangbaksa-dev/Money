// 모든 검사를 한꺼번에(동시에) 돌려요: node markingday/scripts/test.mjs
// check(구조) · smoke(화면) · test-*.mjs. 하나라도 실패하면 그 출력만 보여 주고 exit 1
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const jobs = ['check.mjs', 'smoke.mjs', ...readdirSync(dir).filter(f => /^test-.*\.mjs$/.test(f)).sort()];
const run = f => new Promise(res => {
  const p = spawn(process.execPath, [path.join(dir, f)]); let out = '';
  p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
  const t = setTimeout(() => { out += '\n(3분이 지나 멈춤)'; p.kill(); }, 180000);
  p.on('close', c => { clearTimeout(t); res({ f, ok: c === 0, out }); });
});
const rs = await Promise.all(jobs.map(run));
for (const r of rs) { console.log(r.ok ? 'OK  ' : 'FAIL', r.f); if (!r.ok) console.log(r.out.trim().split('\n').slice(-25).join('\n')); }
const bad = rs.filter(r => !r.ok).length;
console.log(bad ? `TEST FAILED (${bad}/${rs.length})` : `TEST OK (${rs.length})`);
process.exit(bad ? 1 : 0);
