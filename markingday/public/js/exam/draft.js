// 기기에만 남기는 시험 임시 저장본. 다른 계정이나 다른 탭의 답안을 덮어쓰지 않습니다.
import { S } from '../core/state.js';
import { ask, toast } from '../core/ui.js';
import { required, userId } from '../lib/account.js';

const key = 'md.examRun';
let snapshot, lastSave = 0, warned = false, unsaved = false;

// 한 교시의 저장 ID는 임시 답안과 성적에 공통으로 남깁니다.
export const newRecordId = (stamp = Date.now()) => {
  const suffix = globalThis.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 24) ?? (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24);
  return stamp + '-' + suffix;
};
export const pendingRun = (r = S.run) =>
  !!r && (r.queue.slice(r.i).some(q => q && !q.brk) || r.done.some(q => !q.saved));

export function ownRun(r = S.run) {
  if (!required) return true;
  const uid = userId();
  if (!uid || (r?.owner != null && uid !== r.owner)) return false;
  let local;
  try { local = JSON.parse(localStorage.getItem('md.owner')); } catch {}
  return !local || local === uid;
}

export function readDraft() {
  try {
    snapshot = localStorage.getItem(key);
    const x = JSON.parse(snapshot);
    return x?.run && ownRun(x.run) ? x : null;
  } catch { return null; }
}

// 시험 설정과 맞춤 OMR 양쪽에서 이전 시험을 지우기 전에 확인합니다.
export async function canStart(trigger) {
  if (pendingRun() && !await ask('새 시험을 시작하면 진행 중인 시험과 채점하지 않은 답안이 사라집니다. 새 시험을 시작하시겠습니까?', '새 시험 시작')) return false;
  return trigger.isConnected && isCurrent();
}

export function startOwner() {
  try { snapshot = localStorage.getItem(key); } catch {}
  return userId();
}

// 이 탭에서 마지막으로 읽거나 쓴 값과 다르면 다른 탭이 이미 이어받은 시험입니다.
export function isCurrent() {
  if (!ownRun()) return false;
  try { return snapshot === undefined || snapshot === localStorage.getItem(key); } catch { return true; }
}

export const draftAtRisk = () => unsaved && pendingRun() && isCurrent();
// 용량 부족으로 답안 자체가 저장되지 않았을 때만 탭 종료 전 재시도하고 경고합니다.
globalThis.addEventListener?.('beforeunload', e => {
  if (!draftAtRisk()) return;
  saveRun(true);
  if (draftAtRisk()) { e.preventDefault(); e.returnValue = ''; }
});

export function saveRun(force) {
  const now = Date.now();
  if (!force && now - lastSave < 2000) return false;
  lastSave = now;
  if (!isCurrent()) return false;
  try {
    const pack = f => JSON.stringify(pendingRun() ? { at: now, run: { ...S.run, speaking: false } } : null, f);
    let value = pack(), full = false;
    // 화면 필기가 많아 다 못 담으면 답안만이라도 남겨요
    try { localStorage.setItem(key, value); } catch { full = true; value = pack((k, v) => (k === 'ink' ? undefined : v)); localStorage.setItem(key, value); }
    snapshot = value; unsaved = false;
    if (full && !warned) toast('저장 공간이 부족해 답안만 임시 저장합니다. 화면 필기는 새로고침하면 사라집니다.');
    warned = full;
    return true;
  } catch {
    unsaved = pendingRun();
    if (!warned) toast('시험을 임시 저장할 수 없습니다. 저장 공간을 확인하고 채점 전까지 탭을 열어 두세요.');
    warned = true;
    return false;
  }
}
