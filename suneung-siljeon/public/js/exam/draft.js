import {rawRecordLedger} from '../lib/exam-record.js';
import {gradeCommitState} from './grade-commit.js';
// 기기에만 남기는 시험 임시 저장본. 다른 계정이나 다른 탭의 답안을 덮어쓰지 않습니다.
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { ask, examFocusCover, toast } from '../core/ui.js';
import { required, userId } from '../lib/account.js';
import { putLocal } from '../lib/sync-kv.js';
import { accountOwnerTag } from '../lib/account-task.js';

const key = 'md.examRun';
let snapshot, lastSave = 0, lastWrittenAt = null, warned = false, unsaved = false, problem = false, exportable = false;
const HEARTBEAT_MS = 60000;

// 한 교시의 저장 ID는 임시 답안과 성적에 공통으로 남깁니다.
export const newRecordId = (stamp = Date.now()) => {
  const suffix = globalThis.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 24) ?? (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24);
  return stamp + '-' + suffix;
};
// Failed grading writes are independent from the shared active exam. Keep an
// exact, tab-local copy before a storage event can dispose of the stale form.
// Never resume/merge it automatically into another tab's newer exam.
const GRADE_RECOVERY_PREFIX='md.gradeRecovery-', gradeRecoveryMemory=new Map();
const gradeRecoveryKey=id=>GRADE_RECOVERY_PREFIX+id+'Draft';
const recoveryOwner=()=>required?JSON.stringify([userId(),accountOwnerTag()]):accountOwnerTag();
const validGradeRecovery=d=>d&&typeof d.id==='string'&&typeof d.subject==='string'&&typeof d.day==='string'&&typeof d.revision==='number'&&d.draft&&typeof d.draft==='object'&&(d.owner===null||typeof d.owner==='string');
function recoveryInTab(d){
  try{return sessionStorage.getItem(gradeRecoveryKey(d.id))===JSON.stringify(d);}catch{return false;}
}
export function gradeRecoveries(){
  const rows=new Map();
  try{for(let i=0;i<sessionStorage.length;i++){
    const k=sessionStorage.key(i);if(!k?.startsWith(GRADE_RECOVERY_PREFIX)||!k.endsWith('Draft'))continue;
    try{const d=JSON.parse(sessionStorage.getItem(k));if(validGradeRecovery(d)&&k===gradeRecoveryKey(d.id))rows.set(d.id,d);}catch{}
  }}catch{}
  for(const d of gradeRecoveryMemory.values())rows.set(d.id,d);
  return [...rows.values()].filter(d=>d.owner===recoveryOwner()&&(!required||!!userId()));
}
export function rememberGradeRecovery(id, details){
  const old=gradeRecoveries().find(d=>d.id===id);
  // Clone the live maps: later typing must never mutate an already archived revision.
  const d=JSON.parse(JSON.stringify({...details,id,owner:recoveryOwner(),revision:(old?.revision||0)+1}));
  gradeRecoveryMemory.set(id,d);
  try{sessionStorage.setItem(gradeRecoveryKey(id),JSON.stringify(d));if(recoveryInTab(d))gradeRecoveryMemory.delete(id);}catch{}
  paintGradeRecoveries();
}
export function clearGradeRecovery(id,expected){
  const d=gradeRecoveries().find(x=>x.id===id);
  if(!d||expected&&JSON.stringify(d)!==JSON.stringify(expected))return false;
  try{sessionStorage.removeItem(gradeRecoveryKey(id));if(sessionStorage.getItem(gradeRecoveryKey(id))!==null)return false;}catch{
    // A memory-only current revision can be discarded explicitly only if no
    // older copy is still readable. Otherwise retain visible recovery.
    try{if(sessionStorage.getItem(gradeRecoveryKey(id))!==null)return false;}catch{return false;}
  }
  gradeRecoveryMemory.delete(id);paintGradeRecoveries();return true;
}
const recoveryText=d=>JSON.stringify({subject:d.subject,day:d.day,system:d.system,recordId:d.recordId,gradeDraft:d.draft},null,2);
export function paintGradeRecoveries(){
  const doc=globalThis.document,root=doc?.getElementById('app');if(!root)return;
  let panel=doc.getElementById('grade-recovery');const rows=gradeRecoveries();
  if(!rows.length){panel?.remove();return;}
  if(!panel){panel=doc.createElement('aside');panel.id='grade-recovery';panel.className='local-save-warning';panel.setAttribute('aria-label','채점 입력 임시 복구');root.before(panel);}
  // Keep recovery details closed by default. No other account can read them.
  panel.replaceChildren();
  const heading=doc.createElement('span');heading.setAttribute('role','status');heading.textContent='시험에 저장하지 못한 채점 입력이 있습니다. 다른 탭의 답안과 합치지 않습니다. 탭을 닫기 전에 복사하거나 파일로 보관하세요.';panel.append(heading);
  for(const d of rows){
    const details=doc.createElement('details');details.style.width='100%';const summary=doc.createElement('summary');summary.textContent=`${d.day} ${d.subject} · ${recoveryInTab(d)?'이 탭에만 보관 (닫으면 사라짐)':'메모리에만 보관 (새로고침하면 사라짐)'}`;details.append(summary);
    const textarea=doc.createElement('textarea');textarea.readOnly=true;textarea.rows=6;textarea.style.width='100%';textarea.setAttribute('aria-label','복구 채점 입력 원본');textarea.value=recoveryText(d);details.append(textarea);
    const button=(label,action)=>{const b=doc.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.onclick=action;details.append(b);return b;};
    const current=()=>gradeRecoveries().some(x=>JSON.stringify(x)===JSON.stringify(d));
    button('복구 글 복사',async()=>{if(!current())return;try{await navigator.clipboard.writeText(recoveryText(d));if(current())toast('복구 글을 복사했습니다.');}catch{if(current()){textarea.focus();textarea.select();toast('복구 글을 선택했습니다. 복사한 뒤 보관하세요.');}}});
    button('복구 글 선택',()=>{if(current()){textarea.focus();textarea.select();}});
    button('복구 파일 저장',()=>{if(!current())return;const link=doc.createElement('a'),url=URL.createObjectURL(new Blob([recoveryText(d)],{type:'application/json'}));link.href=url;link.download='suneungsiljeon-grade-recovery.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    button('복구 글 버리기',async()=>{if(current()&&await ask('이 임시 복구 글을 버리시겠습니까? 다른 탭의 답안에는 반영되지 않으며 되돌릴 수 없습니다.','버리기')&&current()&&!clearGradeRecovery(d.id,d))toast('복구 글을 지우지 못했습니다.');});
    panel.append(details);
  }
}
globalThis.addEventListener?.('beforeunload',e=>{if(gradeRecoveries().length){e.preventDefault();e.returnValue='';}});
globalThis.addEventListener?.('storage',e=>{if(e.key==='md.owner'||e.key===null)paintGradeRecoveries();});
globalThis.addEventListener?.('md-user',paintGradeRecoveries);
globalThis.addEventListener?.('md-wipe',()=>{
  gradeRecoveryMemory.clear();try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(GRADE_RECOVERY_PREFIX)&&k.endsWith('Draft'))sessionStorage.removeItem(k);}}catch{}paintGradeRecoveries();
});

export const pendingRun = (r = S.run) =>
  !!r && (r.queue.slice(r.i).some(q => q && !q.brk) || r.done.some(q => !q.saved));

export function ownRun(r = S.run) {
  if (!required) return true;
  let local;
  try { local = JSON.parse(localStorage.getItem('md.owner')); } catch {}
  // 시험을 보는 중에 로그인만 풀리면, 이 화면에서 보던 시험은 기기 주인이 그대로인 동안 이어서 저장해요.
  const uid = userId() || (r && r === S.run && r.owner != null && r.owner === local ? local : '');
  if (!uid || (r?.owner != null && uid !== r.owner)) return false;
  return !local || local === uid;
}

export function readDraft() {
  problem = exportable = false; wiped = cleared = false; goneAt = null;
  try {
    snapshot = null; snapshot = localStorage.getItem(key);
    const x = JSON.parse(snapshot);
    if (x?.run && ownRun(x.run)) { exportable = true; return x; }
    if (x !== null && ownRun()) { problem = true; exportable = !required && !x?.run; }
    return null;
  } catch {
    // 손상된 JSON은 새 시험이 조용히 덮어쓰지 않도록 보호합니다.
    problem = !!snapshot && ownRun(); exportable = problem && !required;
    return null;
  }
}
export function flagDraftProblem() { if (exportable && ownRun()) problem = true; }
export const hasDraftProblem = () => problem && !!snapshot && isCurrent();
export const canExportDraftProblem = () => exportable && hasDraftProblem();
export function exportDraftProblem() {
  if (!canExportDraftProblem()) return false;
  const link = document.createElement('a'), url = URL.createObjectURL(new Blob([snapshot], { type: 'application/json' }));
  link.href = url; link.download = 'suneungsiljeon-exam-recovery.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); return true;
}

// 시험 설정과 맞춤 OMR 양쪽에서 이전 시험을 지우기 전에 확인합니다.
export async function canStart(trigger) {
  const run = S.run, revision = snapshot;
  const current = () => trigger.isConnected && S.run === run && revision === snapshot && isCurrent();
  const changed = () => { toast('다른 탭에서 시험 답안이 변경되었습니다. 새 시험을 시작하기 전에 다시 확인해 주세요.'); return false; };
  if (!current()) return changed();
  if (hasDraftProblem() && !await ask('이전 임시 답안을 복원하지 못했습니다. 새 시험을 시작하면 보관 중인 원본이 교체됩니다. 새 시험을 시작하시겠습니까?', '새 시험 시작')) return false;
  if (!current()) return changed();
  let storedPending = false;
  try {
    const saved = JSON.parse(snapshot)?.run;
    if (saved && ownRun(saved) && Array.isArray(saved.queue) && Array.isArray(saved.done)) {
      // A bare record ID or deletion marker does not prove this answer
      // was graded; preserve the replacement confirmation for collisions.
      const ledger=rawRecordLedger(store),deleted=store.get('deleted',[]);
      storedPending=pendingRun({...saved,done:saved.done.filter(s=>gradeCommitState(saved,s,ledger,deleted).kind!=='committed')});
    }
  } catch {}
  // Defensive: even if a view lost its in-memory run, the durable pending
  // snapshot remains authoritative for destructive replacement confirmation.
  if (!hasDraftProblem() && (pendingRun() || storedPending) && !await ask('새 시험을 시작하면 진행 중인 시험과 채점하지 않은 답안이 사라집니다. 새 시험을 시작하시겠습니까?', '새 시험 시작')) return false;
  return current() || changed();
}

export function startOwner() {
  wiped = cleared = false; goneAt = null;
  try { snapshot = localStorage.getItem(key); } catch {}
  return userId();
}

// 이 탭에서 마지막으로 읽거나 쓴 값과 다르면 다른 탭이 이미 이어받은 시험입니다.
export function isCurrent() {
  if (!ownRun()) return false;
  try { const v = localStorage.getItem(key); return snapshot === undefined || snapshot === v || siteCleared(v); } catch { return true; }
}
// 시험 중에 브라우저가 사이트 자료를 지우면 저장 키가 통째로 사라집니다. 이때는 화면의 답안이 유일하므로 계속 저장·제출합니다.
// 다른 탭의 로그아웃도 키를 지우지만 그때는 md.* 키마다 storage 이벤트가 옵니다. 이벤트가 늦을 수 있어 5초를 기다리고,
// 이벤트를 놓쳤을 수 있는 화면(뒤로 가기로 되살린 탭)은 되살리지 않습니다. 새 시험·종료는 키를 지우지 않고 값을 바꿉니다.
const GONE_MS = 5000;
let goneAt = null, cleared = false, wiped = false;
function siteCleared(v) {
  if (v !== null) { goneAt = null; cleared = false; return false; }
  if (wiped || typeof snapshot !== 'string' || !pendingRun()) return false;
  const now = Date.now();
  if (goneAt === null || now < goneAt) goneAt = now;
  return cleared || now - goneAt >= GONE_MS;
}
globalThis.addEventListener?.('storage', e => {
  if (e.key === null) cleared = true; // 전체 지우기. 앱은 키를 하나씩만 지웁니다
  else if ((e.key === 'md.owner' || e.key === key) && e.newValue === null) wiped = true;
});
globalThis.addEventListener?.('pageshow', e => { if (e.persisted) wiped = true; });

export const draftAtRisk = () => unsaved && pendingRun() && isCurrent();
// 일시 알림이 사라져도 저장 장애가 해결되기 전에는 학생이 알 수 있게 합니다.
export const draftWarningMarkup = () => '<div id="draft-warning" class="wake-warning audio-warning" hidden><span role="status">답안 또는 일부 필기를 임시 저장하지 못했습니다. 탭을 열어 두고 저장 공간을 확보해 주세요.</span><button type="button" class="btn" id="draft-retry">다시 저장</button></div>';
export function paintDraftWarning() {
  const warning = globalThis.document?.getElementById?.('draft-warning');
  if (!warning) return;
  const show = !!draftAtRisk();
  if (warning.hidden === !show) return;
  const target = document.activeElement, header = warning.closest('.examtop');
  const old = header && examFocusCover(target, header), rect = target?.getBoundingClientRect?.();
  const visible = old && rect?.width && rect.height && rect.left < old.right && rect.right > old.left &&
    rect.top < innerHeight && rect.bottom > old.bottom;
  warning.hidden = !show;
  if (show && visible) requestAnimationFrame(() => {
    if (!header.isConnected || document.activeElement !== target) return;
    const h = examFocusCover(target, header), r = target.getBoundingClientRect();
    if (h && h.bottom > old.bottom + 1 && r.left < h.right && r.right > h.left && r.top < h.bottom + 8)
      window.scrollBy({top:r.top-h.bottom-8,behavior:'instant'});
  });
  if (!show && warning.contains(target)) (document.getElementById('paste') || document.getElementById('stop'))?.focus({preventScroll:true});
}
export function bindDraftWarning() {
  const button = globalThis.document?.getElementById?.('draft-retry');
  if (button) button.onclick = () => { saveRun(true); paintDraftWarning(); };
  paintDraftWarning();
}
// 답안 또는 일부 필기가 저장되지 않았으면 탭 종료 전 재시도하고 경고합니다.
globalThis.addEventListener?.('beforeunload', e => {
  if (!draftAtRisk()) return;
  saveRun(true);
  if (draftAtRisk()) { e.preventDefault(); e.returnValue = ''; }
});

// 새 필기까지 저장하지 못해도, 같은 교시에서 지우지 않은 기존 저장 획은
// 유지합니다. 예전 교시/다른 시험의 획이나 이미 지운 획을 가져오지는 않습니다.
function retainedInk(previous, id, k, value) {
  if (typeof id !== 'string' || !id || value == null || !previous.has(id)) return undefined;
  const old = previous.get(id)[k];
  if (k === 'inkRecovery') return old != null && JSON.stringify(old) === JSON.stringify(value) ? value : undefined;
  if (!old || typeof old !== 'object' || typeof value !== 'object') return undefined;
  const pages = {};
  for (const [page, strokes] of Object.entries(value)) {
    if (!Array.isArray(strokes) || !Array.isArray(old[page])) continue;
    const counts = new Map();
    for (const stroke of old[page]) { const token = JSON.stringify(stroke); counts.set(token, (counts.get(token) || 0) + 1); }
    const kept = strokes.filter(stroke => {
      const token = JSON.stringify(stroke), count = counts.get(token) || 0;
      if (!count) return false;
      counts.set(token, count - 1); return true;
    });
    if (kept.length) pages[page] = kept;
  }
  return Object.keys(pages).length ? pages : undefined;
}
// 'at'만 바뀐 타이머 틱은 생존 확인 주기까지 다시 쓰지 않습니다.
// 마지막에 실제 기록한 본문과 비교하므로 답안·방송 상태·필기 등 변경은 이전처럼 보존합니다.
function sameRunBody(a, b) {
  if (a === b) return true;
  const prefix = /^\{\"at\":\d+,\"run\":/;
  return typeof a === 'string' && typeof b === 'string' && prefix.test(a) && prefix.test(b) &&
    a.slice(a.indexOf(',\"run\":')) === b.slice(b.indexOf(',\"run\":'));
}
export function saveRun(force) {
  const now = Date.now();
  if (!force && now >= lastSave && now - lastSave < 2000) return false;
  lastSave = now;
  if (!isCurrent() || (hasDraftProblem() && !pendingRun())) return false;
  try {
    // 두 탭에서 같은 시각에 같은 답안을 복원해도 강제 인계 저장이 동일 문자열이면
    // 브라우저는 storage 이벤트를 내지 않습니다. 실제 시각과 1ms만 구분해 기존 탭을 중지시킵니다.
    const previousAt = typeof snapshot === 'string' ? /^\{"at":(\d+),"run":/.exec(snapshot)?.[1] : null;
    const stamp = force && previousAt != null && Number(previousAt) === now ? now + 1 : now;
    // 끝낸 교시는 queue와 done에 같은 답안이 두 번 들어갑니다. 되살릴 때는 queue의 답안과 done의 개수만 쓰므로
    // 공간이 모자라면 done에는 교시 ID만 남깁니다.
    const brief = () => ({ ...S.run, speaking: false, done: S.run.done.map(q => ({ recordId: q.recordId, saved: q.saved })) });
    const pack = (f, short) => JSON.stringify(pendingRun() ? { at: stamp, run: short ? brief() : { ...S.run, speaking: false } } : null, f);
    let value = pack(), warning = false;
    if (!force && !unsaved && lastWrittenAt != null && now >= lastWrittenAt && now - lastWrittenAt < HEARTBEAT_MS && (sameRunBody(snapshot, value) || sameRunBody(snapshot, pack(null, true)))) {
      // 읽기가 막혔다면 기존 저장본이 있는지 확신할 수 없어 이번 저장을 시도합니다.
      try { if (localStorage.getItem(key) === snapshot) return true; } catch {}
    }
    // 먼저 최신 답안과 그동안 보존한 필기를 함께 남기고, 그것도 못 담으면 답안은 우선 보존합니다.
    const put = v => { try { localStorage.setItem(key, v); return true; } catch { return false; } };
    // 사이트 자료와 함께 기기 주인 표시도 지워졌습니다. 답안만 되살리면 다음에 로그인한 사람의 자료로 들어가므로 주인부터 다시 적습니다.
    if (goneAt !== null && required && S.run?.owner && localStorage.getItem('md.owner') === null) localStorage.setItem('md.owner', JSON.stringify(S.run.owner));
    try { putLocal(key, value); } catch {
      value = pack(null, true);
      if (!put(value)) {
        const previous = new Map(); let retained = false;
        try {
          for (const q of JSON.parse(snapshot)?.run?.queue || []) if (q?.recordId) previous.set(q.recordId, q);
        } catch {}
        value = pack(function(k, v) {
          if (k !== 'ink' && k !== 'inkRecovery') return v;
          const kept = retainedInk(previous, this.recordId, k, v);
          if (kept !== undefined) retained = true;
          return kept;
        }, true);
        if (put(value)) warning = retained ? 'partial' : 'answers';
        else {
          warning = 'answers';
          value = pack((k, v) => ((k === 'ink' || k === 'inkRecovery') ? undefined : v), true);
          if (!put(value)) {
            // 성명·필적 손글씨도 답안보다 클 수 있습니다. 끝까지 자리가 없으면 손글씨를 빼고 답안을 남깁니다.
            value = pack((k, v) => (/^(ink|inkRecovery|idInk|idInkRecovery)$/.test(k) ? undefined : v), true);
            localStorage.setItem(key, value);
          }
        }
      }
    }
    if (goneAt !== null && S.run) toast('브라우저에서 사이트 자료가 지워져 화면의 답안을 다시 저장했습니다.');
    snapshot = value; lastWrittenAt = now; unsaved = !!warning; problem = exportable = false; goneAt = null; cleared = false;
    if (warning && warned !== warning) toast(warning === 'partial'
      ? '저장 공간이 부족해 답안과 이전에 저장한 일부 필기를 남겼습니다. 새 필기는 저장되지 않았습니다. 공간을 확보하고 탭을 열어 두세요.'
      : '저장 공간이 부족해 답안만 임시 저장합니다. 화면 필기를 유지하려면 공간을 확보하고 탭을 열어 두세요.', 'exam-draft-space');
    warned = warning; paintDraftWarning();
    return true;
  } catch {
    unsaved = pendingRun();
    if (warned !== 'failed') toast('시험을 임시 저장할 수 없습니다. 저장 공간을 확인하고 채점 전까지 탭을 열어 두세요.', 'exam-draft-space');
    warned = 'failed'; paintDraftWarning();
    return false;
  }
}
