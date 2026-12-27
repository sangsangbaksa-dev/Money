import { offsetOf, prepSeconds } from '../lib/broadcast.js';
import {ID_DIGITS,hasForm} from './candidate.js';

// 탭이 오래 멈춰 있다가 깨어나도 현재 시각에 맞는 방송만 한 번 울립니다.
// 초 단위 타이머 지연은 허용하되, 몇 분 지난 '10분 전'이 뒤늦게 나오면 안 됩니다.
const GRACE = 5;
export function cueClock(sess, script, total, warm) {
  const before = sess.bc ??= {}, after = sess.said ??= {};
  const times = script
    .filter(x => (x.id !== 'w10' || total > 900) && (x.id !== 'w5' || total > 300))
    .map(entry => ({ entry, at: offsetOf(entry, total) }));
  let primed;
  return elapsed => {
    let cue;
    for (const { entry, at } of times) {
      const seen = at < 0 ? before : after;
      if (seen[entry.id]) continue;
      if (elapsed < at) {
        // 대본은 시각순입니다. 다음 방송 하나만 미리 읽고, 음소거를 풀면 다시 확인합니다.
        if (entry !== primed && at - elapsed <= 20 && warm?.(entry)) primed = entry;
        break;
      }
      seen[entry.id] = 1;
      if (elapsed - at < GRACE) cue = entry;
    }
    return cue;
  };
}

// 절전이나 화면 이탈 중 지나간 돌발 상황은 건너뜁니다.
export function eventDue(sess, elapsed) {
  let due = false;
  while (sess.evAt.length && sess.evAt[0] <= elapsed) due = elapsed - sess.evAt.shift() < GRACE;
  return due;
}

// 쉬는 시간에 다음 과목의 예비·준비 시간을 포함합니다. 자동 전환은 이전 종료령을
// 기준으로 삼고, 답안지를 일찍 제출했다면 제출한 때부터 쉬는 시간을 셉니다.
export function breakTimes(run, item, next, now = Date.now()) {
  const prev = run.queue[run.i - 1];
  const duration = prev?.spec?.min * 60000;
  // 기존 답안에는 used만 있고 새 답안에는 실제 제출 시각도 있습니다.
  // 초기 쉬는 시간 저장 직전 새로고침됐어도 다시 전체 휴식 시간을 부여하지 않습니다.
  const submitted = Number.isFinite(prev?.endedAt) && prev.endedAt >= 0 && prev.endedAt <= now ? prev.endedAt :
    Number.isFinite(prev?.used) && prev.used >= 0 && prev.used * 1000 <= duration ? prev.t0 + prev.used * 1000 : prev?.t0 + duration;
  const start = prev?.t0 == null ? now : Math.min(now, prev.t0 + duration, submitted);
  const lead = next ? prepSeconds(next.key, next.at && run.cfg.prep !== 'in' ? { ...run.cfg, prep: 'pre' } : run.cfg) * 1000 : 0;
  const end = item.end ??= next?.at ? next.at - lead : start + Math.max(0, item.min * 60000 - lead);
  return { end, nextStart: next?.at ?? end + lead };
}

// 직접 시작한 하루 시험도 저장된 본령 또는 쉬는 시간 끝 시각이 있으면
// 같은 일정의 남은 교시 종료 시각을 복원할 수 있습니다. 저장본에는 손대지 않습니다.
export function relativeScheduleEnd(run, savedAt) {
  const q = run.queue, initial = run.i;
  if (run.mode !== 'suneung' || run.real || !['day', 'day5', 'fourth'].includes(run.cfg.scope) ||
      q.length > 13 || !q[initial] || q.slice(initial).some(x => x.at != null || x.saved)) return null;
  const stamp = v => typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  const valid = v => Number.isFinite(v) && v >= 0 && v <= 8640000000000000;
  const minutes = x => Number.isFinite(x?.spec?.min) && x.spec.min > 0 && x.spec.min <= 300 ? x.spec.min : null;
  if(!valid(savedAt))return null;
  let prev, start, last;
  if (!q[initial].brk) {
    const active=q[initial];
    start=stamp(active.t0);
    if(!valid(start))return null;
    if(start>savedAt){
      // A real preparation screen stores the already planned bell time.
      // Accept that exact future anchor only within its configured lead;
      // never calculate a replacement start from the current clock.
      const prep=run.cfg.prep,knownPrep=['60','300','pre','in'].includes(prep)||prep===60||prep===300;
      const knownSubject=['kor','math','eng','hist','tam1','tam2','lang2'].includes(active.key)&&['y27','y28'].includes(run.cfg.sys);
      const lead=knownPrep&&knownSubject?prepSeconds(active.key,run.cfg)*1000:0;
      const values=x=>x!=null&&Object.values(x).some(v=>Array.isArray(v)?v.length>0:v!=null&&v!=='');
      const marks=active.marks;
      // Candidate number/form are explicitly editable before the bell. Their
      // physical digit positions are the same as the real OMR rendering.
      // Actual answer keys (even empty), unknown keys and malformed candidate
      // values cannot prove a preparation-only anchor.
      const candidateMark=(key,v)=>{
        const id=/^id([0-7])$/.exec(key),allowed=id?ID_DIGITS[+id[1]]:key==='form'&&hasForm(active)?'12':'';
        if(!allowed||!Array.isArray(v)||v.length>1)return false;
        if(!v.length)return true;
        const digit=v[0],normalized=typeof digit==='number'&&Number.isInteger(digit)?String(digit):typeof digit==='string'&&/^[0-9０-９]$/.test(digit)?digit.normalize('NFKC'):'';
        return normalized.length===1&&allowed.includes(normalized);
      };
      const work=active.said?.start||active.endedAt!=null||active.tx!=null||Number(active.used)>0||Number(active.edits)>0||Number(active.events)>0||
        marks!=null&&(typeof marks!=='object'||Array.isArray(marks)||Object.entries(marks).some(([key,v])=>!candidateMark(key,v)))||
        values(active.strip)||values(active.ink)||values(active.laps)||values(active.tapes)||values(active.tm)||values(active.tf);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(savedAt)||!Number.isFinite(lead)||lead<=0||start-savedAt>lead||work)return null;
    }
  }
  for (let i = initial; i < q.length; i++) {
    const item = q[i];
    if (item.brk) {
      const next = q[i + 1];
      if (!next || next.brk || !Number.isFinite(item.min) || item.min < 0 || item.min > 300) return null;
      // 이미 들어온 쉬는 시간만 저장된 끝 시각을 씁니다. 앞으로의 휴식은
      // 직전 교시가 원래 종료되는 시각으로 계산해 지금 시각에서 새 시간을 만들지 않습니다.
      const entered = i === initial, savedEnd = stamp(item.end);
      if (item.end != null && (!entered || !valid(savedEnd) || savedEnd > savedAt + item.min * 60000)) return null;
      if (entered) {
        const p = q[i - 1], t0 = stamp(p?.t0), min = minutes(p);
        const known = valid(t0) && t0 <= savedAt && min != null;
        if (!known && item.end == null) return null;
        if (known && item.end != null && savedEnd < t0) return null;
        if (known) {
          // 초기 쉬는 시간 화면이 아직 저장되지 않았다면 실제 제출 시각/사용 시간,
          // 또는 이미 끝난 본령만 정확한 기준이 될 수 있습니다.
          const submitted = valid(p.endedAt) && p.endedAt >= t0 && p.endedAt <= savedAt;
          const used = Number.isFinite(p.used) && p.used >= 0 && p.used <= min * 60 && t0 + p.used * 1000 <= savedAt;
          if (item.end == null && !submitted && !used && t0 + min * 60000 > savedAt) return null;
          prev = { t0, spec: { min }, ...(submitted ? { endedAt: p.endedAt } : used ? { used: p.used } : {}) };
        }
      } else if (!prev) return null;
      const copy = { ...item, ...(item.end != null ? { end: savedEnd } : {}) };
      const anchorNow = entered ? savedAt : prev.t0 + prev.spec.min * 60000;
      ({ nextStart: start } = breakTimes({ ...run, queue: [prev, copy, next], i: 1 }, copy, next, anchorNow));
      if (!valid(start)) return null;
      prev = null;
    } else {
      const min = minutes(item);
      if (!valid(start) || min == null || (i !== initial && item.t0 != null)) return null;
      last = start + min * 60000;
      if (!valid(last)) return null;
      prev = { t0: start, spec: { min } };
      start = undefined;
    }
  }
  return last ?? null;
}

// 구간 시간은 실제로 누른 두 시각 사이입니다. 시작 번호는 직전 구간의
// 번호가 확인된 경우에만 표현합니다. 번호 없이 누른 랩을 건너뛰어
// 이전의 번호로 새 구간 범위를 추정하지 않습니다.
export function lapLabels(laps) {
  let previous=0,seenNumber=false; // only the actual start of the exam has a known zero boundary
  return laps.map((lap,i)=>{
    if(lap?.end)return seenNumber?'나머지 시간':'마지막';
    const raw=lap?.q,q=typeof raw==='number'||typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):NaN;
    const known=Number.isSafeInteger(q)&&q>0;
    const name=!known?`구간 ${i+1}`:previous!==null&&q>previous?`${previous+1}~${q}번`:`${q}번까지`;
    previous=known?q:null;
    if(known)seenNumber=true;
    return name;
  });
}
