import * as acct from '../lib/account.js';
import { hash, merge3, shape, SPEC } from '../lib/merge-kv.js';

// 실전쌤 답 사본(aiCache)은 다시 받을 수 있어요. 저장 공간이 모자라면 이것부터 비우고 한 번 더 써서 기록·답안을 지켜요
const CACHE = 'md.aiCache';
const put = (key, raw) => {
  try { localStorage.setItem(key, raw); } catch (e) {
    if (localStorage.getItem(CACHE) === null) throw e;
    localStorage.removeItem(CACHE);
    if (key !== CACHE) localStorage.setItem(key, raw);
  }
};
export const store = {
  get: (k, d) => { if (hasMemory(k)) return mem[k] ?? d; try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v, { durable = false } = {}) => {
    if(k==='notes'&&Object.hasOwn(mem,k)){
      const before=mem[k];
      if(hasMemory(k)){
        if(before!==mem[k])v=merge3(SPEC.notes,v,mem[k],shape(SPEC.notes,before),true);
        if(conflicts[k]){
          if(durable)return false;
          mem[k]=v;syncExitListener();changed(k);return;
        }
      }
    }
    try { put('md.' + k, JSON.stringify(v)); delete mem[k]; delete was[k]; delete conflicts[k]; flush(); } catch {
      if ('md.' + k === CACHE) return !durable; // 사본은 못 남겨도 잃는 기록이 없으니 경고하지 않아요
      // 시험 기록은 임시 답안을 지우기 전에 기기에 썼는지 확인합니다.
      if (durable) return false;
      if (!hasMemory(k)) was[k] = seen(k);
      mem[k] = v; syncExitListener();
      if (Date.now() - warned > 30000) { // 한 번만 알리면 그 뒤에 적은 것이 사라지는 줄 몰라요
        warned = Date.now();
        import('./ui.js').then(m => m.toast('저장 공간이 부족해 이 기기에 저장할 수 없습니다. 도구의 데이터 관리에서 백업을 받아 두세요.')).catch(() => {});
      }
    }
    changed(k);
    if (durable) return true;
  },
  // 백업은 화면에서 읽는 최신 값과 같아야 합니다. 저장 실패 뒤 메모리에만 남은 값도 포함합니다.
  snapshot: (include = () => true) => {
    const data = Object.create(null);
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('md.') && include(k)) {
        const raw = localStorage.getItem(k);
        if (raw != null) data[k] = raw;
      }
    }
    for (const k of Object.keys(mem)) {
      if (!hasMemory(k)) continue;
      const value = mem[k], key = 'md.' + k;
      if (!include(key)) continue;
      const raw = JSON.stringify(value);
      if (raw === undefined) throw new Error('serialize backup');
      data[key] = raw;
    }
    return data;
  },
  // 모든 항목을 기기에 쓴 뒤에만 메모리와 동기화 상태를 갱신합니다.
  restore: (entries, { flushMemory = true } = {}) => {
    const before = new Map(), written = [], all = [...entries];
    try {
      // 백업에 없는 메모리 편집은 복원 뒤 새로고침해도 남아야 합니다.
      const touched = new Set(entries.map(([k]) => k));
      for (const k of Object.keys(mem)) if(hasMemory(k)){
        if(conflicts[k]&&(flushMemory||touched.has('md.'+k)))throw new Error('pending storage conflict');
        if(flushMemory&&!touched.has('md.'+k))all.push(['md.'+k,JSON.stringify(mem[k])]);
      }
      for (const [k, raw] of all) {
        if (!k.startsWith('md.') || typeof raw !== 'string' || before.has(k)) throw new Error('invalid key');
        JSON.parse(raw);
        before.set(k, localStorage.getItem(k));
      }
      for (const [k, raw] of all) {
        put(k, raw);
        written.push(k);
      }
    } catch {
      let rollback = true;
      for (const k of written.reverse()) {
        try { const old = before.get(k); old == null ? localStorage.removeItem(k) : localStorage.setItem(k, old); }
        catch { rollback = false; }
      }
      return { ok: false, rollback };
    }
    for (const [k] of all) { const name = k.slice(3); delete mem[name]; delete was[name]; delete conflicts[name]; changed(name); }
    syncExitListener();
    return { ok: true };
  },
};
function changed(k) {
  if (k === 'records' || acct.SYNC_KEYS.includes(k)) {
    if (k !== 'records') { try { const st = JSON.parse(localStorage.getItem('md.kvStamp')) || {}; Object.defineProperty(st, k, { value: Math.max(Date.now(), (Object.hasOwn(st, k) ? Number(st[k]) || 0 : 0) + 1), enumerable: true, configurable: true, writable: true }); localStorage.setItem('md.kvStamp', JSON.stringify(st)); } catch {} }
    syncSoon();
  }
}
// 로그인했으면 바뀐 뒤 잠시 있다가 계정과 맞춰요 (계정 서버를 설정하지 않으면 아무 일도 안 해요)
export let syncT = null, syncing = false;
const pulledFns = new Set();
// 다른 기기에서 바뀐 데이터를 받아 왔을 때 부를 함수 (main.js가 화면을 다시 그려요)
export const onPulled = fn => pulledFns.add(fn);
export function syncSoon(ms = 1500) { if (!acct.configured || !acct.currentUser()) return; clearTimeout(syncT); syncT = setTimeout(() => (syncing ? syncSoon(ms) : runSync()), ms); }
// 성공하면 true. 실패(오프라인 등)면 false라서 로그아웃 전에 확인할 수 있어요
const pendingAccount = () => Object.keys(mem).some(k => (k === 'records' || k === 'deleted' || k === 'revived' || acct.isSyncKey(k)) && hasMemory(k));
// 이미 맞추는 중이면 끝난 뒤에 한 번 더 맞춥니다. 그사이 적은 것까지 올라갔는지 확실하게 답해야
// 로그아웃 전 안내와 "지금 맞추기" 결과가 사실과 같습니다.
// 앞의 것이 서버가 답하지 않아 1분을 채우고 끝났으면, 1분을 또 기다리지 않고 바로 실패로 답합니다.
let running = null, noAnswer = false;
export async function runSync() {
  for (let i = 0; syncing && i < 2; i++) { await running; if (noAnswer) return false; }
  if (syncing) return false;
  return (running = syncOnce());
}
// 서버가 크기·개수 제한으로 받지 않은 자료가 있을 때의 안내 문구(없으면 '')
export let syncProblem = '';
const DATA_NAME = { records: '시험 기록', study: '공부 기록', cards: '암기 카드', notes: '오답노트' };
const problemOf = keys => {
  if (!keys?.length) return '';
  const names = [...new Set(keys.map(k => DATA_NAME[k] || ''))].filter(Boolean);
  return `${names.length ? names.join('·') : '일부 자료'}의 양이 많아 계정에 저장하지 못했습니다. 이 기기에는 그대로 있습니다. 분석 화면에서 백업을 받은 뒤 오래된 항목을 정리해 주세요.`;
};
async function syncOnce() {
  flush();
  // 기기 저장에 실패한 편집을 서버에서 온 옛 값으로 덮지 않고, 로그아웃에도 저장 실패를 전달합니다.
  if (pendingAccount()) return false;
  syncing = true; noAnswer = false;
  let active = true, timer;
  try {
    const r = await Promise.race([acct.sync(store, () => active && !pendingAccount()), new Promise((_, no) => { timer = setTimeout(() => { noAnswer = true; no(new Error('sync timeout')); }, 60000); })]);
    if (r?.skipped) return false;
    const told = syncProblem; syncProblem = problemOf(r?.refused);
    if (!syncProblem) try { localStorage.setItem('md.lastSync', JSON.stringify(Date.now())); } catch {}
    if (r?.changed) pulledFns.forEach(f => { try { f(); } catch {} });
    if (syncProblem && syncProblem !== told) import('./ui.js').then(m => m.toast(syncProblem)).catch(() => {});
    return !syncProblem;
  } catch (e) {
    console.warn('sync', e);
    if ((e?.recordSyncStorage || e?.kvSyncStorage) && (e.recordSyncStorage && !e.rollback || Date.now() - warned > 30000)) {
      warned = Date.now();
      const msg = e.kvSyncStorage ? '동기화 데이터를 기기에 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 동기화해 주세요.' : e.rollback ? '기기 저장 공간을 확인해 주세요. 시험 기록은 유지했고 동기화는 다시 시도할 수 있습니다.' : '동기화 저장과 일부 복구에 실패했습니다. 앱을 닫지 말고 백업을 확인하세요.';
      import('./ui.js').then(m => m.toast(msg)).catch(() => {});
    }
    return false;
  }
  finally { active = false; clearTimeout(timer); syncing = false; }
}
let warned = 0;
export const mem = Object.create(null);
export const localChangesPending = () => Object.keys(mem).some(hasMemory);
const was = Object.create(null), conflicts = Object.create(null);
// 시험 임시답안 외에 공부·암기 등도 공간 부족으로 메모리에 남을 수 있습니다.
// 저장이 해결되면 종료 경고를 즉시 해제하고 일반 탐색에는 영향을 주지 않습니다.
let exitListener = false;
function guardLocalExit(e) {
  flush();
  if (localChangesPending()) { e.preventDefault(); e.returnValue = ''; }
}
function syncExitListener() {
  const needed = Object.keys(mem).length > 0;
  const banner = globalThis.document?.getElementById?.('local-save-warning');
  const retry = globalThis.document?.getElementById?.('local-save-retry');
  if (banner) {
    const focused = retry && document.activeElement === retry;
    banner.hidden = !needed;
    const conflict=!!conflicts.notes;
    const status=banner.querySelector?.('[role=status]');
    if(status)status.textContent=conflict?'다른 탭에서도 같은 오답노트 항목을 수정했습니다. 이 탭의 변경은 보존 중입니다. 백업 또는 확인 후 저장해 주세요.':'일부 변경사항을 기기에 저장하지 못했습니다. 탭을 열어 두고 저장 공간을 확보해 주세요.';
    if (retry) { retry.textContent=conflict?'확인하고 다시 저장':'다시 저장'; retry.onclick = retryLocal; }
    if (!needed && focused) {
      const heading = document.querySelector('#app h1'); if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
    }
  }
  if (needed === exitListener) return;
  exitListener = needed;
  if (needed) globalThis.addEventListener?.('beforeunload', guardLocalExit);
  else {
    globalThis.removeEventListener?.('beforeunload', guardLocalExit);
    // 기다리던 업데이트는 모든 메모리 입력이 저장된 뒤 재확인합니다.
    if (globalThis.dispatchEvent && typeof Event === 'function') queueMicrotask(() => {
      if (!localChangesPending()) globalThis.dispatchEvent(new Event('md-local-saved'));
    });
  }
}
globalThis.document?.addEventListener?.('visibilitychange', () => {
  if (Object.keys(mem).length) flush();
});
const seen = k => { try { return JSON.stringify([localStorage.getItem('md.' + k), localStorage.getItem('md.owner')]); } catch { return ''; } };
function hasMemory(k) {
  if (!Object.hasOwn(mem,k)) return false;
  const observed=seen(k);
  if(observed===was[k])return true;
  // An owner change is never merged across accounts.
  if(k==='notes'){
    let basePair,newPair;
    try{basePair=JSON.parse(was[k]);newPair=JSON.parse(observed);}catch{}
    if(Array.isArray(basePair)&&Array.isArray(newPair)&&basePair[1]===newPair[1]){
      // Keep independent changes to separate notes or separate fields. For
      // overlapping edits, retain this tab's version in memory but do not
      // overwrite the other tab without its owner's explicit choice.
      const readMap=raw=>{if(raw==null)return {};const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid notes');return v;};
      try{
        const base=readMap(basePair[0]),remote=readMap(newPair[0]),mine=mem[k];
        const a=merge3(SPEC.notes,mine,remote,shape(SPEC.notes,base),true),b=merge3(SPEC.notes,mine,remote,shape(SPEC.notes,base),false);
        mem[k]=a;was[k]=observed;
        if(hash(a)!==hash(b))conflicts[k]=true;
      }catch{conflicts[k]=true;}
      syncExitListener();return true;
    }
  }
  delete mem[k];delete was[k];delete conflicts[k];syncExitListener();return false;
}
async function retryLocal() {
  if(hasMemory('notes')&&conflicts.notes){
    const revision=was.notes,digest=hash(mem.notes);
    const {ask,toast}=await import('./ui.js');
    if(!await ask('같은 오답노트 항목을 다른 탭에서도 수정했습니다. 이 탭의 편집을 우선하여 저장하시겠습니까? 취소하면 현재 편집을 그대로 보관합니다.','이 탭 편집 저장'))return;
    if(!hasMemory('notes')||was.notes!==revision||seen('notes')!==revision||hash(mem.notes)!==digest){
      toast('오답노트가 다시 변경되었습니다. 다시 확인해 주세요.');return;
    }
    delete conflicts.notes;
  }
  flush();
}
function flush() {
  for(const k of Object.keys(mem))try{
    if(!hasMemory(k)||conflicts[k])continue;
    if(seen(k)!==was[k])continue;
    put('md.'+k,JSON.stringify(mem[k]));
    delete mem[k];delete was[k];delete conflicts[k];changed(k);
  }catch{}
  syncExitListener();
}
function clearMemory() {
  for (const k of Object.keys(mem)) { delete mem[k]; delete was[k]; delete conflicts[k]; }
  syncExitListener();
  clearTimeout(syncT); syncT = null; warned = 0; syncProblem = ''; // 앞 계정의 안내가 다음 계정에 보이지 않게 해요
}
acct.onLocalWipe(clearMemory);
for (const e of ['md-wipe', 'md-user']) globalThis.addEventListener?.(e, clearMemory);
