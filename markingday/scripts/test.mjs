// 모든 검사를 한꺼번에(동시에) 돌려요: node markingday/scripts/test.mjs
// check(구조) · smoke(화면) · test-*.mjs. 하나라도 실패하면 그 출력만 보여 주고 exit 1
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
const dir = path.dirname(fileURLToPath(import.meta.url));
const jobs = ['check.mjs', 'smoke.mjs', ...readdirSync(dir).filter(f => /^test-.*\.mjs$/.test(f)).sort()];
// 오래 걸리는 것부터 시작해야 전체가 빨리 끝나요 (걸린 시간은 결과 옆에 나와요)
const SLOW = ['test-photo-ai.mjs', 'smoke.mjs'], order = [...jobs].sort((a, b) => SLOW.includes(b) - SLOW.includes(a));
const run = f => new Promise(res => {
  const t0 = Date.now();
  const p = spawn(process.execPath, [path.join(dir, f)]); let out = '';
  p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
  const t = setTimeout(() => { out += '\n(3분이 지나 멈춤)'; p.kill(); }, 180000);
  p.on('close', c => { clearTimeout(t); res({ f, ok: c === 0, out, sec: ((Date.now() - t0) / 1000).toFixed(0) }); });
});
// 한꺼번에 다 띄우면 컴퓨터가 버거워 멀쩡한 검사도 시간 초과가 나요. 코어 수의 두 배까지만 같이 돌려요
const done = new Map(), worker = async () => { while (order.length) { const f = order.shift(); done.set(f, await run(f)); } };
await Promise.all(Array.from({ length: Math.max(4, cpus().length * 2) }, worker));
const rs = jobs.map(f => done.get(f));
for (const r of rs) { console.log(r.ok ? 'OK  ' : 'FAIL', r.f, r.sec + '초'); if (!r.ok) console.log(r.out.trim().split('\n').slice(-25).join('\n')); }
const bad = rs.filter(r => !r.ok).length;
console.log(bad ? `TEST FAILED (${bad}/${rs.length})` : `TEST OK (${rs.length})`);
process.exit(bad ? 1 : 0);
