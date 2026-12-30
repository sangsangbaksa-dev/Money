// 기록(records) 말고 나머지 md.* 데이터의 계정 동기화. 키 하나가 서버 user_data의 한 줄이에요
// md.kvStamp = 이 기기에서 마지막으로 저장한 때, md.kvBase = 서버와 마지막으로 맞춘 때(t)와 그때 모양(h)
import { hash, merge3, shape, shapeForBase, SPEC } from './merge-kv.js';

const read = k => { try { return JSON.parse(localStorage.getItem('md.' + k)); } catch { return null; } };
const readObj = k => { const v = read(k); return Object.assign(Object.create(null), v && typeof v === 'object' && !Array.isArray(v) ? v : {}); };
// 실전쌤 답 사본(aiCache)은 다시 받을 수 있어요. 저장 공간이 모자라면 이것부터 비우고 한 번 더 써서 기록·답안을 지켜요
export const CACHE_KEY = 'md.aiCache';
export function putLocal(key, raw) {
  try { localStorage.setItem(key, raw); } catch (e) {
    if (localStorage.getItem(CACHE_KEY) === null) throw e;
    localStorage.removeItem(CACHE_KEY);
    if (key !== CACHE_KEY) localStorage.setItem(key, raw);
  }
}
const write = (k, v) => {
  try { putLocal('md.' + k, JSON.stringify(v)); }
  catch { const error = new Error('kv sync local save failed'); error.kvSyncStorage = true; throw error; }
};

// 이 키를 어떻게 할지: 'take' 서버 것 받기 · 'give' 올리기 · 'merge' 합치기 · 'same' 이미 같음
export function decide({ has, remote, lt, rt, base, spec, mineChanged, theirsChanged }) {
  if (!remote) return has ? 'give' : 'same';
  if (!has) return 'take';
  if (!base) return rt > lt ? 'take' : lt > rt ? 'give' : 'same'; // 맞춘 적이 없으면(예전 버전) 나중에 저장한 쪽
  // 기기 시계가 틀려도 되게, 시각의 앞뒤가 아니라 맞춘 뒤에 바뀌었는지를 봐요
  const mine = mineChanged ?? (lt !== base.t), theirs = theirsChanged ?? (rt !== base.t);
  if (mine && theirs) return spec && base.h !== undefined ? 'merge' : rt > lt ? 'take' : 'give';
  return mine ? 'give' : theirs ? 'take' : 'same';
}
// 지금 저장된 stamp 위에 이번에 맞춘 키만 얹어요. 올리는 동안 이 기기에서 또 바뀐 키는 그대로 둬서 다음에 올라가게 해요
export function mergeStamp(cur, wrote, start = {}) {
  const out = new Map(Object.entries(cur));
  for (const k of Object.keys(wrote)) if ((Object.hasOwn(cur, k) ? cur[k] : 0) === (Object.hasOwn(start, k) ? start[k] : 0)) out.set(k, wrote[k]);
  return Object.fromEntries(out);
}

// 서버가 내려 준 수정 시각과 같은 행만 바꿉니다. 다른 기기가 먼저 올렸다면
// 새 내용을 조회한 다음 다시 합쳐야지 덮어쓰면 안 됩니다. 기존 DB 스키마 그대로 동작해요.
export class SyncConflict extends Error {
  constructor(keys) { super('server data changed before upload'); this.name = 'SyncConflict'; this.keys = keys; }
}
// 서버가 크기·개수 제한으로 받지 않은 행인지. 이런 행 하나 때문에 나머지 자료까지 못 올라가면 안 됩니다.
const refusedRow = e => e?.code === '23514' || /violates check constraint|storage limit/i.test(String(e?.message || ''));
// 글자 수로 자르다 반쪽만 남은 그림 글자나 빈 글자(\0)가 한 곳이라도 있으면 서버(jsonb)가 묶음 전체를 거절해 동기화가 계속 멈춥니다.
// 화면에도 깨져 보이는 그 글자만 빼고 올립니다. 이 기기의 값은 다음 동기화에서 서버 값으로 맞춰집니다.
const tidy = v => typeof v === 'string' ? v.replace(/[\ud800-\udfff\0]/gu, '') : Array.isArray(v) ? v.map(tidy)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [tidy(k), tidy(x)])) : v;
// 받지 않은 행의 키를 돌려줍니다(없으면 빈 배열). 다른 오류는 그대로 던지되, 그 전에 이미 올라간 행의 키를 written에 적습니다.
async function writeVersionedRows(args) {
  const written = [];
  try { return await writeRows(args, written); } catch (e) { if (e && typeof e === 'object') e.written = written; throw e; }
}
async function writeRows({ client, table, key, rows: raw, remote, current = () => true }, done) {
  const refused = [], rows = raw.map(tidy);
  const known = new Map(remote.map(r => [String(r[key]), r.updated_at]));
  const inserts = rows.filter(r => !known.has(String(r[key]))), updates = rows.filter(r => known.has(String(r[key])));
  // 신규 행은 묶어서 넣되, 중간에 다른 기기가 만든 행은 덮어쓰지 않아요.
  const queue = [];
  for (let i = 0; i < inserts.length; i += 50) queue.push(inserts.slice(i, i + 50));
  while (queue.length) {
    if (!current()) return refused;
    const part = queue.shift(), { data, error } = await client.from(table).upsert(part, { onConflict: 'user_id,' + key, ignoreDuplicates: true }).select(key);
    if (!current()) return refused;
    if (error) {
      if (!refusedRow(error)) throw error;
      // 묶음은 한 행만 거절돼도 통째로 취소되므로 반씩 나눠 다시 올립니다.
      // 계정 전체 한도가 찬 것이면 남은 새 행도 거절되므로 하나씩 더 보내 보지 않습니다.
      if (part.length === 1) refused.push(...[part, ...(/storage limit/i.test(String(error.message)) ? queue.splice(0) : [])].flat().map(r => String(r[key])));
      else { const half = Math.ceil(part.length / 2); queue.unshift(part.slice(0, half), part.slice(half)); }
      continue;
    }
    const written = new Set((Array.isArray(data) ? data : []).map(r => String(r[key]))); done.push(...written);
    const missed = part.filter(r => !written.has(String(r[key]))).map(r => r[key]);
    if (missed.length) throw new SyncConflict(missed);
  }
  // 기존 행은 서로 다른 값으로 수정하므로 4개씩 조건부 UPDATE를 합니다.
  for (let i = 0; i < updates.length; i += 4) {
    if (!current()) return refused;
    const part = updates.slice(i, i + 4), results = await Promise.allSettled(part.map(r => {
      const { user_id, [key]: id, ...changes } = r;
      return client.from(table).update(changes).eq('user_id', user_id).eq(key, id).eq('updated_at', known.get(String(id))).select(key);
    }));
    if (!current()) return refused;
    const no = results.map(r => r.status === 'fulfilled' && refusedRow(r.value.error));
    part.forEach((r, n) => { if (results[n].value?.data?.some(x => String(x[key]) === String(r[key]))) done.push(String(r[key])); });
    const failed = results.find((r, n) => !no[n] && (r.status === 'rejected' || r.value.error));
    if (failed) throw failed.status === 'rejected' ? failed.reason : failed.value.error;
    part.forEach((r, n) => { if (no[n]) refused.push(String(r[key])); });
    const missed = part.filter((r, n) => !no[n] && !results[n].value.data?.some(x => String(x[key]) === String(r[key]))).map(r => r[key]);
    if (missed.length) throw new SyncConflict(missed);
  }
  return refused;
}
export const writeKvRows = args => writeVersionedRows({ ...args, table: 'user_data', key: 'key' });
export const writeRecordRows = args => writeVersionedRows({ ...args, table: 'records', key: 'id' });

export async function syncKv({ rows, keys, uid, upsert, current = () => true, mergeMissingBase = new Set(), refused = new Set() }) {
  if (!current()) return false;
  const start = readObj('kvStamp'), base = readObj('kvBase'), wrote = Object.create(null), push = [], now = Date.now(), byKey = new Map(rows.map(r => [r.key, r]));
  // 이 기기가 계정과 한 번도 맞춘 적이 없으면(가입 전에 쓰던 기기) 나중에 저장한 쪽이 통째로 이기지 않고 양쪽을 합칩니다.
  // 이긴 쪽만 남기면 다른 쪽의 공부 기록·카드·오답이 모두 사라집니다.
  // 맞춘 적은 있는데 이 키만 기준이 없으면, 지난번에는 양쪽 다 없던 자료를 두 기기에서 따로 처음 만든 것입니다. 이때도 합칩니다.
  // kvBase 자체가 없는 기기(kvBase를 쓰기 전 버전)는 지운 항목이 되살아나지 않게 예전 규칙을 따릅니다.
  // 빈 kvBase({})는 자료 없이 처음 맞춘 새 계정입니다. 옛 버전으로 보면 두 기기의 첫 자료 중 한쪽이 사라집니다.
  const before = new Map(Object.entries(base)), first = read('lastSync') === null || read('kvBase') !== null;
  // 이 기기가 이미 받아들인 서버 값. 올리다 끊기거나 다른 기기와 겹쳐도 남겨 둬야, 그 뒤에 지운 항목이 다음에 되살아나지 않습니다.
  const taken = new Map();
  let pulled = 0;
  for (const k of keys) {
    const r = byKey.get(k), spec = Object.hasOwn(SPEC, k) ? SPEC[k] : null;
    const raw = localStorage.getItem('md.' + k);
    let has = raw !== null, local = null;
    try { if (has) local = JSON.parse(raw); } catch { has = false; }
    const lt = start[k] || 0, rt = r ? Date.parse(r.updated_at) : 0, b = base[k];
    const lh = has ? hash(local) : null, rh = r ? hash(r.value) : null;
    // 시계가 같거나 저장 공간 부족으로 stamp를 못 적어도 데이터 자체의 변경을 찾습니다.
    const differs = (value, digest) => b?.d !== undefined ? digest !== b.d : b?.h !== undefined ? hash(shapeForBase(spec, value, b.h)) !== hash(b.h) : undefined;
    let how = has && r && lh === rh ? 'same' : decide({ has, remote: !!r, lt, rt, base: b, spec,
      mineChanged: has ? differs(local, lh) : undefined, theirsChanged: r ? differs(r.value, rh) : undefined });
    if (!b && spec && has && r && lh !== rh && (first || mergeMissingBase.has(k))) how = 'merge';
    // 예전 버전은 통째로 견주던 키라 항목별 기준(h)이 없고, 그 뒤 양쪽이 다 바뀐 경우입니다. 한쪽을 버리지 않고 합칩니다.
    if (spec && has && r && b?.d !== undefined && b.h === undefined && lh !== rh && lh !== b.d && rh !== b.d) how = 'merge';
    if (how === 'same' && has && r && lh !== rh) how = spec ? 'merge' : 'give';
    if (how === 'same') {
      if (r && has) { wrote[k] = rt; taken.set(k, base[k] = { t: rt, d: rh, ...(spec ? { h: shape(spec, r.value) } : {}) }); }
      continue;
    }
    let v = r?.value, t = rt;
    if (how === 'take' || how === 'merge') taken.set(k, { t: rt, d: rh, ...(spec ? { h: shape(spec, r.value) } : {}) });
    if (how === 'take') { write(k, v); pulled++; }
    else {
      v = local; t = Math.max(lt || now, rt + 1);
      if (how === 'merge') { v = merge3(spec, v, r.value, b?.h, lt >= rt); t = Math.max(now, t); write(k, v); if (hash(v) !== lh) pulled++; }
      push.push({ user_id: uid, key: k, value: v, updated_at: new Date(t).toISOString() });
    }
    wrote[k] = t; base[k] = { t, d: hash(v), ...(spec ? { h: shape(spec, v) } : {}) };
  }
  // 저장 공간이 모자라 못 적어도 올리기는 합니다.
  if (push.length && taken.size) try { write('kvBase', Object.fromEntries([...before, ...taken])); } catch {}
  for (let i = 0; i < push.length; i += 50) {
    if (!current()) return false;
    const part = push.slice(i, i + 50);
    try {
      const no = await upsert(part); if (Array.isArray(no)) no.forEach(k => refused.add(k));
      for (const r of part) if (!refused.has(r.key)) taken.set(r.key, base[r.key]);
    } catch (e) {
      // 일부만 올라가고 끊겼으면 올라간 것까지는 맞춘 것으로 적어 둡니다. 적지 못해도 원래 오류를 알립니다.
      for (const k of e?.written || []) if (base[k]) taken.set(k, base[k]);
      if (current()) try { write('kvBase', Object.fromEntries([...before, ...taken])); } catch {}
      throw e;
    }
  }
  if (!current()) return false;
  // 서버가 받지 않은 키는 맞춘 것으로 적지 않습니다. 이 기기의 자료는 그대로 두고 다음에 다시 올립니다.
  for (const k of refused) { delete wrote[k]; const b = taken.get(k) || before.get(k); if (b) base[k] = b; else delete base[k]; }
  // 여기까지 왔을 때만 "맞췄다"고 적어요. 중간에 끊기면 다음에 처음부터 다시 견줘요
  write('kvStamp', mergeStamp(readObj('kvStamp'), wrote, start));
  // 저장 공간이 부족해도 이전 비교 기준은 지우지 않습니다. 그 기준을 잃으면 다음
  // 동기화에서 두 기기의 다른 변경을 단순 최신값으로 덮어써 공부 기록이 사라질 수 있어요.
  write('kvBase', base);
  return pulled > 0;
}
