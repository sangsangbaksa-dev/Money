// 기록(records) 말고 나머지 md.* 데이터의 계정 동기화. 키 하나가 서버 user_data의 한 줄이에요
// md.kvStamp = 이 기기에서 마지막으로 저장한 때, md.kvBase = 서버와 마지막으로 맞춘 때(t)와 그때 모양(h)
import { merge3, shape, SPEC } from './merge-kv.js';

const read = k => { try { return JSON.parse(localStorage.getItem('md.' + k)); } catch { return null; } };
const readObj = k => { const v = read(k); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const write = (k, v) => localStorage.setItem('md.' + k, JSON.stringify(v));

// 이 키를 어떻게 할지: 'take' 서버 것 받기 · 'give' 올리기 · 'merge' 합치기 · 'same' 이미 같음
export function decide({ has, remote, lt, rt, base, spec }) {
  if (!remote) return has ? 'give' : 'same';
  if (!has) return 'take';
  if (!base) return rt > lt ? 'take' : lt > rt ? 'give' : 'same'; // 맞춘 적이 없으면(예전 버전) 나중에 저장한 쪽
  // 기기 시계가 틀려도 되게, 시각의 앞뒤가 아니라 맞춘 뒤에 바뀌었는지를 봐요
  const mine = lt !== base.t, theirs = rt !== base.t;
  if (mine && theirs) return spec && base.h !== undefined ? 'merge' : rt > lt ? 'take' : 'give';
  return mine ? 'give' : theirs ? 'take' : 'same';
}
// 지금 저장된 stamp 위에 이번에 맞춘 키만 얹어요. 올리는 동안 이 기기에서 또 바뀐 키는 그대로 둬서 다음에 올라가게 해요
export function mergeStamp(cur, wrote, start = {}) {
  const out = { ...cur };
  for (const k in wrote) if ((cur[k] || 0) === (start[k] || 0)) out[k] = wrote[k];
  return out;
}

export async function syncKv({ rows, keys, uid, upsert }) {
  const start = readObj('kvStamp'), base = readObj('kvBase'), wrote = {}, push = [], now = Date.now(), byKey = new Map(rows.map(r => [r.key, r]));
  let pulled = 0;
  for (const k of keys) {
    const r = byKey.get(k), has = localStorage.getItem('md.' + k) !== null, spec = SPEC[k];
    const lt = start[k] || 0, rt = r ? Date.parse(r.updated_at) : 0, b = base[k], how = decide({ has, remote: !!r, lt, rt, base: b, spec });
    if (how === 'same') { if (r && has && !b) base[k] = { t: rt, ...(spec ? { h: shape(spec, r.value) } : {}) }; continue; }
    let v = r?.value, t = rt;
    if (how === 'take') { write(k, v); pulled++; }
    else {
      v = read(k); t = Math.max(lt || now, rt + 1);
      if (how === 'merge') { v = merge3(spec, v, r.value, b.h, lt >= rt); t = Math.max(now, t); write(k, v); pulled++; }
      push.push({ user_id: uid, key: k, value: v, updated_at: new Date(t).toISOString() });
    }
    wrote[k] = t; base[k] = { t, ...(spec ? { h: shape(spec, v) } : {}) };
  }
  for (let i = 0; i < push.length; i += 50) await upsert(push.slice(i, i + 50));
  // 여기까지 왔을 때만 "맞췄다"고 적어요. 중간에 끊기면 다음에 처음부터 다시 견줘요
  write('kvStamp', mergeStamp(readObj('kvStamp'), wrote, start));
  try { write('kvBase', base); } catch { localStorage.removeItem('md.kvBase'); } // 자리가 없으면 예전 방식(나중 것)으로
  return pulled > 0;
}
