import {rawStudyLedger,studyLedgerEvidence,validStudyLedgerRow} from '../lib/study-ledger.js';
import { validDay as isDay } from '../lib/calendar-day.js';
import { store } from '../core/store.js';
import { addDays, today, ymd } from '../core/util.js';
import { PHOTO_MAX, cleanPhotoNotes } from './photo.js';
import { shortRecord, orderedRecords, recordScoreEvidence, hasVerifiedScore, recordCountEvidence, rawRecordLedger } from '../lib/exam-record.js';
import { eachWrongNumber, noteState, noteStateById, legacyNoteIndex } from '../lib/note-record.js';
import { pomoDays, pomoId, pomoLeft } from '../lib/pomo-clock.js';

// ───────── 데이터 도우미 ─────────
export { isDay };
export const num = v => (v !== '' && ['string', 'number'].includes(typeof v) && Number.isFinite(+v) ? +v : 0);
export const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
// 옛 기록·불러온 백업에 빠진 칸이 있어도 화면이 깨지지 않게 기본값을 채워요
export const recs = () => { const R = store.get('records', []); return orderedRecords((Array.isArray(R) ? R : []).filter(isObj).map(r => ({ ...r, subject: typeof r.subject === 'string' && r.subject.trim() ? r.subject : '기타', date: isDay(r.date) ? r.date : today(), wrong: Array.isArray(r.wrong) ? r.wrong.filter(w => isObj(w) && ['string', 'number'].includes(typeof w.q) && Number.isFinite(+w.q) && w.q !== '') : [], used: num(r.used), score:recordScoreEvidence(r).score??(r.score??null),max:recordScoreEvidence(r).max??(r.max??null), right:recordCountEvidence(r).right,total:recordCountEvidence(r).total??0, ...(!Array.isArray(r.flag) && isObj(r.conf) ? { flag: Object.keys(r.conf).filter(q => r.conf[q]).map(Number).filter(Number.isFinite) } : {}) }))); };
// 잠깐 눌러 보고 끝낸 시험처럼, 학생이 통계에서 빼기로 한 기록. 기록과 오답노트는 그대로 둬요
export const statSkip = () => { const m = store.get('statSkip', {}); return isObj(m) ? m : {}; };
export const isSkipped = r => { const m = statSkip(), id = String(r.id); return Object.hasOwn(m, id) && m[id] === true; };
export const statRecs = () => recs().filter(r=>!isSkipped(r)&&hasVerifiedScore(r));
export function setSkip(id, on) { const { [String(id)]: _, ...rest } = statSkip(); store.set('statSkip', on ? { ...rest, [String(id)]: true } : rest); }
export const goalsData = () => {
  const g = store.get('goals', null), d = isObj(g) && isObj(g.dday) ? g.dday : {}, t = isObj(g) && isObj(g.targets) ? g.targets : {};
  return { dday: { label: String(d.label ?? '수능').slice(0, 16), date: isDay(d.date) ? d.date : '' }, targets: Object.assign(Object.create(null), Object.fromEntries(Object.entries(t).filter(([, v]) => v !== '' && ['string', 'number'].includes(typeof v) && Number.isFinite(+v)).map(([k, v]) => [k, +v]))) };
};
// 공부 기록 한도. 하루 5번이면 3년 넘게 들어가요. 저장(views/study.js)과 백업 불러오기(views/records.js)가 같은 값을 써야 자료가 잘리지 않아요
// 가득 차면 이 기기에서 약 1.8MB(브라우저 한도 5MB), 계정에서 약 0.8MB(한 항목 한도 1MB)예요. 더 늘리면 동기화가 거절될 수 있어요
export const STUDY_MAX = 6000;
export const studyLog = () => { const l = store.get('study', []); return (Array.isArray(l) ? l : []).filter(x=>validStudyLedgerRow(x,isDay)).map(x=>({...x,sec:+x.sec})); };
// 기록마다 기본 복습일을 한 번만 계산하고 같은 번호가 겹친 옛 기록은 한 문항으로 봅니다.
const EMPTY_NOTE = {};
function eachWrong(records, visit, compact = false) {
  const st0 = store.get('notes', {}), st = isObj(st0) ? st0 : {}, now = today(), hasNotes = Object.keys(st).length > 0;
  const legacyIndex=hasNotes?legacyNoteIndex(st):null;
  // 예전 '오답 복습 큐' 일정(st.review)은 읽기만 해요. 오답노트에서 다시 정한 문항(own)은 오답노트를 따라요
  const q0 = store.get('st.review', {}), queue = isObj(q0) && Object.keys(q0).length ? q0 : null;
  for (const r of records) {
    const prefix = compact && !hasNotes && !queue ? '' : r.id + ':'; let defaultDue;
    eachWrongNumber(r,(w,q,aliases)=>{
      const id = prefix ? prefix+q : '';
      let s = hasNotes ? noteState(st,id,aliases,legacyIndex) : EMPTY_NOTE;
      let due = isDay(s.due) ? s.due : (defaultDue ??= addDays(isDay(r.date) ? r.date : now, 1));
      const old = queue && !s.own && s.status !== 'done' ? queue[id] : null;
      // 큐를 졸업한 문항(v 2가 없는 4단계 포함)은 해결로, 뒤로 미룬 문항은 그 날짜까지 기다려요
      if (isObj(old)) {
        if (num(old.s) > 4 || (num(old.s) === 4 && old.v !== 2)) s = { ...s, status: 'done' };
        else if (isDay(old.next) && old.next > due) due = old.next;
      }
      visit(r,w,q,id,s,due);
    },hasNotes);
  }
}
export function wrongItems(records = recs()) {
  const out = [];
  eachWrong(records, (r,w,q,id,s,due) => {
    const short = shortRecord(r, q, w.s);
    out.push({ id, rec: r, q, a: w.a, k: w.k, short, status: s.status === 'done' ? 'done' : 'open', unit: typeof s.unit === 'string' ? s.unit : '', memo: s.memo || '', tries: num(s.tries), ai: s.ai || '', sim: s.sim || '', tags: s.tags, due });
  });
  return out;
}
// An editor may outlive a record replacement, deletion or duplicate import.
// Bind it to exactly one readable current record rather than an ID alone.
export function currentWrongItem(recordId,id){
  const ledger=rawRecordLedger(store),matching=ledger.ok?ledger.rows.filter(r=>isObj(r)&&String(r.id)===String(recordId)):[];
  return matching.length===1?wrongItems(matching).find(w=>w.id===id):null;
}
// 홈과 리포트의 개수는 수만 개의 오답 카드 객체를 만들지 않고 직접 셉니다.
export function wrongSummary(records = recs(), groups = false, day = today(), onOpen) {
  const out = { total: 0, open: 0, done: 0, due: 0, units: Object.create(null), zones: Object.create(null) };
  eachWrong(records, (r,w,q,id,s,due) => {
    out.total++;
    if (s.status === 'done') { out.done++; return; }
    out.open++; if (due <= day) out.due++;
    onOpen?.(r, due);
    if (groups) {
      const k = r.subject + (typeof s.unit === 'string' && s.unit ? ' · ' + s.unit : ''), a = Math.floor((q - 1) / 5) * 5 + 1, z = `${r.subject} ${a}~${Math.min(a+4, num(r.total) > 0 ? Math.round(num(r.total)) : a+4)}번`;
      out.units[k] = (out.units[k] || 0) + 1; out.zones[z] = (out.zones[z] || 0) + 1;
    }
  }, true);
  return out;
}
// 저장된 오답노트 항목 하나를 그대로 읽고 써요(잘못 누른 복습 되돌리기)
export const readNote = id => noteStateById(store.get('notes', {}), id, store.get('records', []));
export const writeNote = (id, note) => { const st = store.get('notes', {}); store.set('notes', { ...(isObj(st) ? st : {}), [id]: note }); };
export function setNote(id,patch,{durable=false}={}){
  if(durable){
    try{const disk=localStorage.getItem('md.notes');if(disk!==null&&!isObj(JSON.parse(disk)))return false;const snapshot=store.snapshot(k=>k==='md.notes');if(Object.hasOwn(snapshot,'md.notes')&&!isObj(JSON.parse(snapshot['md.notes'])))return false;}catch{return false;}
  }
  const st0=store.get('notes',{}),st=isObj(st0)?{...st0}:{},own='status'in patch||'due'in patch||'tries'in patch;
  st[id]={...noteStateById(st,id,store.get('records',[])),...patch,...(own?{own:1}:{})};return store.set('notes',st,{durable});
}
// 지금 도는 공부 타이머를 날짜별 초로 나눠요 { '2026-12-23': 1800 }. 자정을 넘기면 그 시각에서 갈라요.
// r.days는 일시정지할 때까지 쌓은 날짜별 초예요. 없는 옛 타이머는 acc를 시작한 날에 넣어요. 집중 타이머는 정한 시간까지만 세요
export const FOCUS_SEC = 1500;
// 집중 타이머 길이(초). min이 없는 옛 타이머는 25분이에요
export const focusSec = r => (num(r?.min) > 0 ? num(r.min) * 60 : FOCUS_SEC);
export function runDays(r = store.get('studyRun', null), now = Date.now()) {
  if (!isObj(r)) return {};
  const m = {}, add = (k, s) => { if (s > 0) m[k] = (m[k] || 0) + s; }, st = +r.start, t0 = +r.t0;
  if (isObj(r.days)) { for (const k in r.days) if (isDay(k)) add(k, num(r.days[k])); }
  else add(ymd(new Date(t0 > 0 ? t0 : st > 0 ? st : now)), num(r.acc));
  if (!r.paused && st > 0) for (let a = st; a < now;) { const d = new Date(a), k = ymd(d); d.setHours(24, 0, 0, 0); const b = Math.min(now, d.getTime()); add(k, (b - a) / 1000); a = b; }
  if (r.focus) { let left = focusSec(r); for (const k of Object.keys(m).sort()) { m[k] = Math.min(m[k], left); left -= m[k]; if (!m[k]) delete m[k]; } }
  return m;
}
// 공부 화면을 떠나서 끝난 집중도 다른 타이머를 검사할 때 먼저 확정합니다.
// 보존 동작은 study.js가 등록하고, 이 데이터 모듈은 화면을 import하지 않습니다.
export const studyFocusExpired = (r, now = Date.now()) => isObj(r) && !!r.focus && !r.paused && !r.pendingSave &&
  Object.values(runDays(r, now)).reduce((a, s) => a+s, 0) >= focusSec(r);
let settleStudyFocus;
export const setStudyFocusFinalizer = fn => { settleStudyFocus = fn; };
// 타이머 둘을 같이 켜면 같은 시간이 두 번 적혀요. 나(me: study·pomo·noise) 말고 지금 도는 것이 있으면 안내 문구를, 없으면 ''를 돌려줘요
export function otherTimer(me) {
  let s = store.get('studyRun', null);
  const p = store.get('st.pomoRun', null), f = store.get('focus', null), now = Date.now();
  if (me !== 'study' && studyFocusExpired(s, now)) { settleStudyFocus?.(); s = store.get('studyRun', null); }
  if (me !== 'study' && isObj(s) && !s.paused) return '공부 탭의 타이머가 실행 중입니다. 먼저 저장해 주세요.';
  if (me !== 'pomo' && isObj(p) && p.phase === 'focus' && !p.paused && pomoLeft(p, now) > 0) return '뽀모도로가 실행 중입니다. 먼저 종료해 주세요.';
  if (me !== 'noise' && isObj(f) && now < num(f.end)) return '시험장 소리의 집중 타이머가 실행 중입니다. 먼저 종료해 주세요.';
  return '';
}
export const newTimerId=()=>globalThis.crypto?.randomUUID?.().replaceAll('-','').slice(0,12)??(Date.now().toString(36)+Math.random().toString(36).slice(2)).slice(0,12);
export const timerRowId = (key, run, day) => `timer-${key}-${typeof run?.sid==='string'&&/^[a-z0-9]{12}$/i.test(run.sid)?run.sid:Math.round(num(run?.t0) || num(run?.start))}-${day}`;
// 저장 도중 일부 기록만 남은 경우도 실행 중 시간과 중복하지 않습니다.
export function unrecordedRunDays(r = store.get('studyRun', null), log = studyLog()) {
  const days = runDays(r);
  if (r && log.some(x => typeof x.id === 'string' && x.id.startsWith(timerRowId('studyRun', r, '')))) return {};
  return days;
}
// 시험장 소리 집중 타이머도 실제 날짜 경계로 시간을 나눕니다.
export function focusDays(f, now = Date.now()) {
  const out = {}, start = num(f?.start), end = Math.min(now, num(f?.pendingEnd) || num(f?.end), start + 100 * 60000);
  if (!(start > 0 && end > start)) return out;
  for (let a = start; a < end;) {
    const d = new Date(a), k = ymd(d); d.setHours(24, 0, 0, 0); const b = Math.min(end, d.getTime());
    out[k] = (out[k] || 0) + (b-a)/1000; a=b;
  }
  return out;
}
// 세 가지 타이머의 저장 전 시간도 홈·공부 탭·주간 리포트에서 같은 수치로 보입니다.
export function liveStudyRows(log = studyLog(), pomo = store.get('st.pomo', [])) {
  const out = [], s = store.get('studyRun', null), f = store.get('focus', null), p = store.get('st.pomoRun', null);
  const add = (days, subject, seen = new Set(), id = () => null) => {
    for (const [date, sec] of Object.entries(days)) if (sec > 0 && !seen.has(id(date))) out.push({ date, sec, subject: subject || '기타' });
  };
  add(unrecordedRunDays(s,log), s?.subject);
  if (isObj(f) && !log.some(r=>typeof r.id==='string'&&r.id.startsWith(timerRowId('focus',f,'')))) add(focusDays(f), f.sub);
  if (isObj(p) && p.phase === 'focus' && !(Array.isArray(pomo)?pomo:[]).some(r=>typeof r?.id==='string'&&r.id.startsWith('pomo-'+pomoId(p)+'-'))) add(pomoDays(p), p.subject);
  return out;
}
export const runningSec = () => Object.values(runDays()).reduce((a, s) => a + s, 0);
// 날짜별 공부 시간(초): 공부 탭 기록 + 뽀모도로 기록(st.pomo) + 지금 도는 타이머. 옛 기록도 빠진 칸을 걸러서 읽어요.
// 스터디방 순위와 공부 인증 챌린지가 같은 숫자를 써요. n일 전까지만 셉니다(오늘 포함).
// ranked: 순위용이면 '직접 추가'(manual) 기록은 빼요. 챌린지는 넣어요. 표시가 없는 옛 기록은 그대로 셉니다.
export function studyEvidence(){
  return ['study','st.pomo'].map(k=>studyLedgerEvidence(rawStudyLedger(store,k),isDay));
}
export function studyCoverage(from,to=today()){
  const evidence=studyEvidence(),allUnknown=evidence.some(e=>e.allUnknown),days=new Set(evidence.flatMap(e=>[...e.unknownDays]).filter(d=>d>=from&&d<=to));
  return {incomplete:allUnknown||days.size>0,unknown:d=>allUnknown||days.has(d)};
}
export function studyActivityRows({from='',to=today(),ranked=false}={}){
  const [study,pomo]=studyEvidence(),rows=[],groups=new Map();
  for(const x of [...study.rows,...pomo.rows,...liveStudyRows(studyLog(),store.get('st.pomo',[]))]){
    if(!isDay(x.date)||x.date<from||x.date>to||ranked&&x.manual||!Number.isFinite(x.sec)||x.sec<=0)continue;
    const l=groups.get(x.date)||[];l.push(x);groups.set(x.date,l);
  }
  for(const l of groups.values()){
    const sum=l.reduce((n,x)=>n+x.sec,0),target=Math.min(86400,Math.round(sum));let acc=0,done=0;
    for(const x of l){acc+=x.sec;const next=Math.round(acc/sum*target),sec=next-done;done=next;if(sec>0)rows.push({...x,subject:x.subject||'기타',sec});}
  }
  return rows;
}
export function dayTotals(n=8,{ranked=false}={}){
  const t=today(),from=addDays(t,-(n-1)),m={};
  for(const x of studyActivityRows({from,to:t,ranked}))m[x.date]=(m[x.date]||0)+x.sec;
  m[t]=m[t]||0;return m;
}
// 오늘 순공(초): dayTotals와 같은 기준이라 홈·공부 탭·챌린지·순위 숫자가 맞아요. 직접 추가도 넣어요.
export function studyToday() { return dayTotals(1)[today()] || 0; }
// 최근 7일(오래된 날부터) 날짜별 순공
export function week() {
  const m = dayTotals(7), out = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = ymd(d); out.push({ k, d, sec: m[k] || 0 }); }
  return out;
}
export const todos = () => { const t = store.get('todos', {}); return isObj(t) ? t : {}; };
export const todayTodos = (day = today()) => { const l = todos()[day]; return Array.isArray(l) ? l.filter(isObj) : []; };
export function setTodayTodos(list, day = today()) { const t = todos(); t[day] = list; const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; store.set('todos', t); }
// 지난 7일 안에 마지막으로 적은 날의 못 끝낸 일 (오늘 목록에 이미 있는 건 빼요). 그 앞 날짜의 일은 다시 권하지 않아요
export function carryTodos() {
  const t = todos(), now = today(), have = new Set(todayTodos().map(x => x.t));
  for (const d of Object.keys(t).filter(k => k < now && isDay(k) && (new Date(now) - new Date(k)) / 864e5 <= 7).sort().reverse()) {
    const l = (Array.isArray(t[d]) ? t[d] : []).filter(x => isObj(x) && x.t), left = l.filter(x => !x.done && !have.has(x.t));
    if (left.length) return { day: d, items: left.map(x => ({ t: String(x.t).slice(0, 60), done: false, ...(x.min ? { min: x.min } : {}) })) };
    if (l.length) break;
  }
  return { day: '', items: [] };
}
// 같은 과목 최근 기록의 문항별 시간으로 구간 목표 문구 만들기 (예: '10번 18분, 15번 27분')
export function lastPace(subject) {
  const r = recs().filter(x => x.subject === subject && isObj(x.qt) && Object.keys(x.qt).length >= 5).pop();
  if (!r) return '';
  const qs = Object.entries(r.qt).map(([q, s]) => [+q, num(s)]).filter(([q]) => q > 0).sort((a, b) => a[0] - b[0]);
  const n = r.total || qs[qs.length - 1][0], marks = [...new Set([Math.round(n / 2), Math.round(n * 3 / 4)])].filter(q => q > 0 && q < n);
  let acc = 0; const out = [];
  for (const [q, s] of qs) { acc += s; if (marks.includes(q)) out.push(`${q}번 ${Math.max(1, Math.ceil(acc / 60))}분`); }
  return out.join(', ');
}
// 시험 기록 메모 (컨디션·실수 원인) · 빈 글이면 칸을 비워요
export function setMemo(id, v, expected = null) {
  const R=store.get('records',[]);
  if(!Array.isArray(R))return {status:'missing'};
  const i=R.findIndex(x=>isObj(x)&&String(x.id)===String(id));if(i<0)return {status:'missing'};
  const r=R[i],before={memo:r.memo||'',memoAt:num(r.memoAt)};
  if(expected&&(expected.memo!==before.memo||expected.memoAt!==before.memoAt))return {status:'stale'};
  const text=String(v||'').trim().slice(0,120);
  const memoAt=text===before.memo?before.memoAt:Math.max(Date.now(),before.memoAt+1);
  const next=text===before.memo?R:R.map((x,j)=>i===j?{...x,memo:text||undefined,memoAt}:x);
  const onDisk=()=>{
    try {const raw=JSON.parse(localStorage.getItem('md.records'));const saved=Array.isArray(raw)?raw.find(x=>isObj(x)&&String(x.id)===String(id)):null;return !!saved&&(saved.memo||'')===text&&num(saved.memoAt)===memoAt;}catch{return false;}
  };
  if(!onDisk()&&!store.set('records',next,{durable:true}))store.set('records',next); // memory + existing exit protection
  return {status:onDisk()?'saved':'pending',memo:text,memoAt};
}
// 백업에서 되살린 기록: 지운 목록에서 빼고, 서버에서 지워졌더라도 다음 동기화 때 다시 올리게 적어 둬요
export function revive(ids, write = store.set) {
  const list = k => { const v = store.get(k, []); return Array.isArray(v) ? v : []; }, s = new Set(ids.map(String));
  if (!s.size) return;
  write('deleted', list('deleted').filter(id => !s.has(String(id)))); write('revived', [...new Set([...list('revived'), ...s])]);
}
export function setGrade(id, g) { const R = store.get('records', []); if (!Array.isArray(R)) return; const r = R.find(x => isObj(x) && String(x.id) === String(id)); if (r) { r.grade = g || null; r.editAt = Math.max(Date.now(), num(r.editAt) + 1); store.set('records', R); } }
// 실전쌤 문제 사진 풀이를 오답노트에 남긴 것 (시험 기록과 따로, 사진 없이 글만)
export const photoNotes = () => cleanPhotoNotes(store.get('photoNotes', []), today());
export function addPhotoNote(n) {
  const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const list = [...photoNotes(), { ...n, id, date: today(), due: addDays(today(), 1), status: 'open', tries: 0 }];
  // 가득 차면 해결한 것부터 오래된 순으로 빼요. 모두 아직 못 푼 문제면 지우지 않고 저장하지 않아요('')
  while (list.length > PHOTO_MAX) { const i = list.findIndex(x => x.status === 'done'); if (i < 0) return ''; list.splice(i, 1); }
  store.set('photoNotes', list); return id;
}
export function setPhotoNote(id, patch) { store.set('photoNotes', photoNotes().map(x => (x.id === id ? { ...x, ...patch } : x))); }
export function delPhotoNote(id) { store.set('photoNotes', photoNotes().filter(x => x.id !== id)); }

// 내신 연습은 나중에 엽니다. 그때까지 메뉴만 숨기고, 이미 남긴 내신 기록과 시험지로 만든 OMR은 그대로 쓸 수 있습니다.
export const naesinOpen = () => store.get('naesinPreview', false) === true;
