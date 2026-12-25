import * as acct from '../lib/account.js';
import { hash, merge3, shape, SPEC } from '../lib/merge-kv.js';

export const store = {
  get: (k, d) => { if (hasMemory(k)) return mem[k] ?? d; try { return JSON.parse(localStorage.getItem('md.' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v, { durable = false } = {}) => {
    if((k==='notes'||k==='cards'&&normalizedCards(mem[k])||k==='records'&&validRecordList(mem[k]))&&Object.hasOwn(mem,k)){
      const before=mem[k];
      if(hasMemory(k)){
        if(before!==mem[k]){
          if(k==='records'){
            const merged=mergeLocalRecords(before,v,mem[k]);v=merged.value;
            if(merged.conflict)conflicts[k]=true;
            merged.deleted.forEach(id=>deletedRecordConflicts.add(id));
          }else v=merge3(SPEC[k],v,mem[k],shape(SPEC[k],before),true);
        }
        if(conflicts[k]){
          if(durable)return false;
          mem[k]=v;syncExitListener();changed(k);return;
        }
      }
    }
    try { localStorage.setItem('md.' + k, JSON.stringify(v)); delete mem[k]; delete was[k]; delete conflicts[k]; if(k==='records')deletedRecordConflicts.clear(); flush(); } catch {
      // 시험 기록은 임시 답안을 지우기 전에 기기에 썼는지 확인합니다.
      if (durable) return false;
      if (!hasMemory(k)) was[k] = seen(k);
      mem[k] = v; syncExitListener();
      if (Date.now() - warned > 30000) { // 한 번만 알리면 그 뒤에 적은 것이 사라지는 줄 몰라요
        warned = Date.now();
        import('./ui.js').then(m => m.toast('저장 공간이 부족해 이 기기에 저장할 수 없습니다. 기록 화면에서 백업을 받아 두세요')).catch(() => {});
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
        localStorage.setItem(k, raw);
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
    for (const [k] of all) { const name = k.slice(3); delete mem[name]; delete was[name]; delete conflicts[name]; if(name==='records')deletedRecordConflicts.clear(); changed(name); }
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
const was = Object.create(null), conflicts = Object.create(null), deletedRecordConflicts = new Set();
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
    const conflictKey=Object.keys(conflicts).find(k=>conflicts[k]), conflict=!!conflictKey;
    const status=banner.querySelector?.('[role=status]');
    if(status)status.textContent=conflict?`다른 탭에서도 같은 ${DATA_NAME[conflictKey]||'저장'} 항목을 수정했습니다. 이 탭의 변경은 보존 중입니다. 백업 또는 확인 후 저장해 주세요.`:'일부 변경사항을 기기에 저장하지 못했습니다. 탭을 열어 두고 저장 공간을 확보해 주세요.';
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
const uniqueIds = list => Array.isArray(list) && list.every(v=>v&&typeof v==='object'&&!Array.isArray(v)&&typeof v.id==='string'&&v.id) && new Set(list.map(v=>v.id)).size===list.length;
const normalizedCards = v => v && typeof v==='object'&&!Array.isArray(v)&&uniqueIds(v.decks)&&uniqueIds(v.cards);
function cardDeleteConflict(base,mine,remote) {
  for(const field of ['cards','decks']){
    const m=new Map(mine[field].map(x=>[x.id,x])),r=new Map(remote[field].map(x=>[x.id,x]));
    for(const old of base[field]){
      const a=m.get(old.id),b=r.get(old.id);
      if(!a&&b&&hash(b)!==hash(old)||!b&&a&&hash(a)!==hash(old))return true;
    }
  }
  return false;
}
// Merge only actual independently changed groups. Keep scoring fields distinct
// from a later memo, grade, and coach, and do not silently revive a deleted record.
const validRecordList = v => Array.isArray(v)&&v.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&(typeof r.id==='string'&&r.id||Number.isSafeInteger(r.id)))&&new Set(v.map(r=>String(r.id))).size===v.length;
const recordIndex = v => new Map(v.map(r=>[String(r.id),r]));
const groups = [['memo','memoAt'],['grade','editAt'],['coach']];
const fields = new Set(groups.flat());
const pickGroup=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r?.[k]]));
const rest=r=>Object.fromEntries(Object.entries(r||{}).filter(([k])=>!fields.has(k)));
function mergeLocalRecords(base,mine,remote){
  if(![base,mine,remote].every(validRecordList))return {value:mine,conflict:true,deleted:[]};
  const B=recordIndex(base),M=recordIndex(mine),R=recordIndex(remote),out=[],deleted=[];
  let conflict=false;
  for(const id of new Set([...R.keys(),...M.keys()])){
    const b=B.get(id),m=M.get(id),r=R.get(id);
    if(!m){ if(!b||hash(b)!==hash(r)){out.push(r);if(b)conflict=true;} continue; }
    if(!r){ if(!b)out.push(m);else if(hash(m)!==hash(b)){out.push(m);conflict=true;deleted.push(id);} continue; }
    const choose=(a,c,d)=>{
      const x=hash(a),y=hash(c),z=hash(d);
      if(x===y||y===z)return a;
      if(x===z)return c;
      conflict=true;return a;
    };
    const result={...choose(rest(m),rest(r),rest(b))};
    for(const keys of groups)Object.assign(result,choose(pickGroup(m,keys),pickGroup(r,keys),pickGroup(b,keys)));
    out.push(result);
  }
  return {value:out,conflict,deleted};
}
function hasMemory(k) {
  if (!Object.hasOwn(mem,k)) return false;
  const observed=seen(k);
  if(observed===was[k])return true;
  // An owner change is never merged across accounts.
  if(k==='notes'||k==='cards'&&normalizedCards(mem[k])||k==='records'&&validRecordList(mem[k])){
    let basePair,newPair;
    try{basePair=JSON.parse(was[k]);newPair=JSON.parse(observed);}catch{}
    if(Array.isArray(basePair)&&Array.isArray(newPair)&&basePair[1]===newPair[1]){
      // Keep independent changes to separate notes or separate fields. For
      // overlapping edits, retain this tab's version in memory but do not
      // overwrite the other tab without its owner's explicit choice.
      const readMap=raw=>{
        if(raw==null)return k==='cards'?{decks:[],cards:[]}:{};
        const v=JSON.parse(raw);
        if(k==='cards'?!normalizedCards(v):!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid stored shape');
        return v;
      };
      if(k==='records'){
        try{
          const base=basePair[0]==null?[]:JSON.parse(basePair[0]),remote=newPair[0]==null?[]:JSON.parse(newPair[0]),merged=mergeLocalRecords(base,mem[k],remote);
          mem[k]=merged.value;was[k]=observed;
          if(merged.conflict)conflicts[k]=true;
          merged.deleted.forEach(id=>deletedRecordConflicts.add(id));
        }catch{conflicts[k]=true;was[k]=observed;}
        syncExitListener();return true;
      }
      try{
        const base=readMap(basePair[0]),remote=readMap(newPair[0]),mine=mem[k],spec=SPEC[k],ancestor=shape(spec,base);
        const a=merge3(spec,mine,remote,ancestor,true),b=merge3(spec,mine,remote,ancestor,false);
        mem[k]=a;was[k]=observed;
        if(hash(a)!==hash(b)||k==='cards'&&(cardDeleteConflict(base,mine,remote)||a.cards.some(c=>c.deck&&!a.decks.some(d=>d.id===c.deck))))conflicts[k]=true;
      }catch{conflicts[k]=true;was[k]=observed;}

      syncExitListener();return true;
    }
  }
  delete mem[k];delete was[k];delete conflicts[k];if(k==='records')deletedRecordConflicts.clear();syncExitListener();return false;
}
async function retryLocal() {
  for(const k of Object.keys(conflicts))if(hasMemory(k)&&conflicts[k]){
    const revision=was[k],digest=hash(mem[k]),label=DATA_NAME[k]||'기록';
    const {ask,toast}=await import('./ui.js');
    const removed=k==='records'&&deletedRecordConflicts.size>0;
    const message=removed?'다른 탭에서 삭제한 시험 기록에 이 탭의 미저장 편집이 있습니다. 백업으로 먼저 보관할 수 있습니다. 삭제한 기록은 되살리지 않고 남은 편집만 저장하시겠습니까?':`같은 ${label} 항목을 다른 탭에서도 수정했습니다. 이 탭의 편집을 우선하여 저장하시겠습니까? 취소하면 현재 편집을 그대로 보관합니다.`;
    if(!await ask(message,'이 탭 편집 저장'))return;
    if(!hasMemory(k)||was[k]!==revision||seen(k)!==revision||hash(mem[k])!==digest){
      toast(`${label} 기록이 다시 변경되었습니다. 다시 확인해 주세요.`);return;
    }
    if(k==='cards'&&normalizedCards(mem[k])) {
      // Preserve added cards even if another tab removed their deck.
      const known=new Set(mem[k].decks.map(d=>d.id));
      mem[k]={...mem[k],cards:mem[k].cards.map(c=>c.deck&&!known.has(c.deck)?{...c,deck:''}:c)};
    }
    if(removed){
      let current;
      try{current=JSON.parse(localStorage.getItem('md.records'))??[];}catch{return;}
      if(!validRecordList(current))return;
      const ids=new Set(current.map(r=>String(r.id)));
      mem[k]=mem[k].filter(r=>!deletedRecordConflicts.has(String(r.id))||ids.has(String(r.id)));
      deletedRecordConflicts.clear();
    }
    delete conflicts[k];
  }
  flush();
}
function flush() {
  for(const k of Object.keys(mem))try{
    if(!hasMemory(k)||conflicts[k])continue;
    if(seen(k)!==was[k])continue;
    localStorage.setItem('md.'+k,JSON.stringify(mem[k]));
    delete mem[k];delete was[k];delete conflicts[k];if(k==='records')deletedRecordConflicts.clear();changed(k);
  }catch{}
  syncExitListener();
}
function clearMemory() {
  for (const k of Object.keys(mem)) { delete mem[k]; delete was[k]; delete conflicts[k]; }
  deletedRecordConflicts.clear();syncExitListener();
  clearTimeout(syncT); syncT = null; warned = 0; syncProblem = ''; // 앞 계정의 안내가 다음 계정에 보이지 않게 해요
}
acct.onLocalWipe(clearMemory);
for (const e of ['md-wipe', 'md-user']) globalThis.addEventListener?.(e, clearMemory);
