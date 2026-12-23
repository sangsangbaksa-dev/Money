import * as acct from '../lib/account.js';

export const store = {
  get: (k, d) => { if (k in mem) return mem[k] ?? d; try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v, { durable = false } = {}) => {
    try { localStorage.setItem('md.' + k, JSON.stringify(v)); delete mem[k]; flush(); } catch {
      // 시험 기록은 임시 답안을 지우기 전에 기기에 썼는지 확인합니다.
      if (durable) return false;
      if (!(k in mem)) was[k] = seen(k);
      mem[k] = v;
      if (Date.now() - warned > 30000) { // 한 번만 알리면 그 뒤에 적은 것이 사라지는 줄 몰라요
        warned = Date.now();
        import('./ui.js').then(m => m.toast('저장 공간이 부족해 이 기기에 저장할 수 없습니다. 기록 화면에서 백업을 받아 두세요')).catch(() => {});
      }
    }
    if (k === 'records' || acct.SYNC_KEYS.includes(k)) {
      if (k !== 'records') { try { const st = JSON.parse(localStorage.getItem('md.kvStamp')) || {}; st[k] = Date.now(); localStorage.setItem('md.kvStamp', JSON.stringify(st)); } catch {} }
      syncSoon();
    }
    if (durable) return true;
  },
};
// 로그인했으면 바뀐 뒤 잠시 있다가 계정과 맞춰요 (계정 서버를 설정하지 않으면 아무 일도 안 해요)
export let syncT = null, syncing = false;
const pulledFns = new Set();
// 다른 기기에서 바뀐 데이터를 받아 왔을 때 부를 함수 (main.js가 화면을 다시 그려요)
export const onPulled = fn => pulledFns.add(fn);
export function syncSoon(ms = 1500) { if (!acct.configured || !acct.currentUser()) return; clearTimeout(syncT); syncT = setTimeout(() => (syncing ? syncSoon(ms) : runSync()), ms); }
// 성공하면 true. 실패(오프라인 등)면 false라서 로그아웃 전에 확인할 수 있어요
export async function runSync() {
  if (syncing) return false;
  syncing = true;
  try { const r = await Promise.race([acct.sync(store), new Promise((_, no) => setTimeout(() => no(new Error('sync timeout')), 60000))]); try { localStorage.setItem('md.lastSync', JSON.stringify(Date.now())); } catch {} if (r?.changed) pulledFns.forEach(f => { try { f(); } catch {} }); return !r?.skipped; }
  catch (e) { console.warn('sync', e); return false; } finally { syncing = false; }
}
let warned = 0;
const mem = {}, was = {}; // was: 메모리에 둘 때 기기에 있던 값과 주인
const seen = k => { try { return localStorage.getItem('md.' + k) + '|' + localStorage.getItem('md.owner'); } catch { return ''; } };
// 공간이 모자라 메모리에만 둔 값은, 공간이 생기면 다시 기기에 써요. 그사이 다른 탭이 새로 저장했거나 로그아웃했으면 옛 값이라 버려요
function flush() { for (const k in mem) try { if (seen(k) === was[k]) localStorage.setItem('md.' + k, JSON.stringify(mem[k])); delete mem[k]; } catch {} }
// 로그아웃하거나 계정이 바뀌어 기기를 비울 때는 메모리에 둔 것도 버려요(다음 사람에게 넘어가지 않게)
for (const e of ['md-wipe', 'md-user']) globalThis.addEventListener?.(e, () => { for (const k in mem) delete mem[k]; });
