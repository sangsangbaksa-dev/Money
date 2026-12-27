// 모든 검사를 한꺼번에(동시에) 돌려요: node suneung-siljeon/scripts/test.mjs
// check(구조) · smoke(화면) · test-*.mjs. 하나라도 실패하면 그 출력만 보여 주고 exit 1
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
const dir = path.dirname(fileURLToPath(import.meta.url));
const all = ['check.mjs', 'smoke.mjs', ...readdirSync(dir).filter(f => /^test-.*\.mjs$/.test(f)).sort()];
// SUNEUNG_TEST_SHARD=2/6 처럼 주면 여섯 묶음 중 둘째 묶음만 돌려요 (GitHub 검사용)
const [part, parts] = (process.env.SUNEUNG_TEST_SHARD || '1/1').split('/').map(Number);
const jobs = all.filter((_, i) => i % parts === part - 1);
// 오래 걸리는 것부터 시작해야 전체가 빨리 끝나요 (걸린 시간은 결과 옆에 나와요)
const SLOW = ['test-photo-ai.mjs', 'smoke.mjs'];
// 실제 타종 시각을 재는 테스트는 다른 Chromium 인스턴스와 경쟁하지 않도록 합니다.
const realtime = jobs.filter(f => f === 'test-cold-opening.mjs');
const order = jobs.filter(f => !realtime.includes(f)).sort((a, b) => SLOW.includes(b) - SLOW.includes(a));
const run = f => new Promise(res => {
  const t0 = Date.now();
  const p = spawn(process.execPath, [path.join(dir, f)]); let out = '';
  p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
  const t = setTimeout(() => { out += '\n(3분이 지나 멈춤)'; p.kill(); }, 180000);
  p.on('close', c => { clearTimeout(t); res({ f, ok: c === 0, out, sec: ((Date.now() - t0) / 1000).toFixed(0) }); });
});
// 브라우저 검사 여러 개가 메모리를 많이 쓰므로 기본 최대 4개만 실행합니다. 필요하면 환경 변수로 1~8개를 고릅니다.
const done = new Map(), worker = async () => { while (order.length) { const f = order.shift(); done.set(f, await run(f)); } };
const parallel = Math.max(1, Math.min(8, Math.floor(Number(process.env.SUNEUNG_TEST_JOBS)) || Math.min(4, availableParallelism())));
for (const f of realtime) done.set(f, await run(f));
await Promise.all(Array.from({ length: parallel }, worker));
const rs = jobs.map(f => done.get(f));
for (const r of rs) { console.log(r.ok ? 'OK  ' : 'FAIL', r.f, r.sec + '초'); if (!r.ok) console.log(r.out.trim().split('\n').slice(-25).join('\n')); }
const bad = rs.filter(r => !r.ok).length;
// GitHub에서는 실패한 검사의 마지막 줄들을 PR 화면에 바로 보이게 남겨요
if (process.env.GITHUB_ACTIONS) for (const r of rs) if (!r.ok) console.log(`::error title=${r.f}::${r.out.trim().split('\n').slice(-30).join('\n').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').slice(0, 3800)}`);
console.log(bad ? `TEST FAILED (${bad}/${rs.length})` : `TEST OK (${rs.length})`);
process.exit(bad ? 1 : 0);
