// Analysis backup: a matching record ID is not proof of matching exam data.
// Preserve the current record and never attach another exam's note/cut.
import {cleanRecord,RECORD_ID_MAX,isKey} from './clean-record.js';
import {validExamAt,normAns,recordScoreEvidence,recordCountEvidence} from './exam-record.js';
import {validDay} from './calendar-day.js';
const obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const numeric=v=>['number','string'].includes(typeof v)&&String(v).trim()!==''&&Number.isFinite(+v);
const validId=r=>obj(r)&&isKey(r.id)&&String(r.id).length<=RECORD_ID_MAX;
const answer=v=>{const s=normAns(v);return /^[+-]?\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(+s)?String(+s):s;};
function identity(r){
  if(!validId(r)||!validDay(r.date)||['score','max','total'].some(k=>r[k]!=null&&r[k]!==''&&!numeric(r[k])))return null;
  const x=cleanRecord(r),wrong=new Map(),types=new Map();
  for(const w of x.wrong){const pair=JSON.stringify([answer(w.a),answer(w.k)]),set=wrong.get(w.q)||new Set();set.add(pair);wrong.set(w.q,set);}
  for(const w of Array.isArray(r.wrong)?r.wrong:[]){const q=Number(w?.q);if(wrong.has(q)&&typeof w?.s==='boolean'){const seen=types.get(q)||new Set();seen.add(w.s);types.set(q,seen);}}
  const body=JSON.stringify([x.id,x.date,x.type,x.title,x.subject,x.choice,x.sys??'',x.mathLayout??'',x.score,x.max,x.total,recordCountEvidence(r).total===null&&r.total!=null&&r.total!==''&&r.total!==0&&r.total!=='0'?r.total:null,[...wrong].sort(([a],[b])=>a-b).map(([q,v])=>[q,[...v].sort()])]);
  // Mutable memo/grade/coaching/edit timestamps are not exam identity.
  // Derived right counts and optional legacy timestamps/type flags may be
  // absent, but two different known values are not treated as a match.
  return {body,at:validExamAt(r.examAt)?r.examAt:null,wrong,types};
}
function matching(proofs){
  if(proofs.some(p=>!p)||proofs.some(p=>p.body!==proofs[0].body)||new Set(proofs.map(p=>p.at).filter(v=>v!==null)).size>1)return false;
  const kinds=new Map();for(const p of proofs)for(const [q,values] of p.types){const group=kinds.get(q)||new Set();for(const v of values)group.add(v);kinds.set(q,group);}
  return [...kinds.values()].every(s=>s.size<=1);
}
export function planAnalysisRecords(current,incoming){
  const existing=new Map(),groups=new Map(),blocked=new Set(),eligible=new Map(),add=[];let badDates=0,malformed=0,scoreInvalid=0,scoreUnknown=0,countUnknown=0,duplicates=0,conflicts=0;
  for(const r of current||[])if(validId(r)){const id=String(r.id),rows=existing.get(id)||[];rows.push(r);existing.set(id,rows);}
  for(const r of incoming||[]){
    if(!validId(r)){malformed++;continue;}const id=String(r.id);
    if(!validDay(r.date)){badDates++;blocked.add(id);continue;}
    if(recordScoreEvidence(r).status==='invalid'){scoreInvalid++;blocked.add(id);continue;}
    const proof=identity(r);if(!proof){malformed++;blocked.add(id);continue;}
    const rows=groups.get(id)||[];rows.push({raw:r,proof});groups.set(id,rows);
  }
  for(const [id,rows] of groups){
    const cur=existing.get(id)||[],first=rows[0],proofs=[...rows.map(r=>r.proof),...cur.map(identity)];
    if(blocked.has(id)||cur.length>1||!matching(proofs)){conflicts++;continue;}
    if(cur.length===1)duplicates+=rows.length;else{add.push(cleanRecord(first.raw));if(recordScoreEvidence(first.raw).status==='unknown')scoreUnknown++;if(recordCountEvidence(first.raw).status==='unknown')countUnknown++;duplicates+=rows.length-1;}
    // A malformed duplicate question with inconsistent answer/key pairs
    // cannot be a source for a note even when both copies preserve it.
    const wrong=new Set([...first.proof.wrong].filter(([,v])=>v.size===1).map(([q])=>q));eligible.set(id,{raw:first.raw,wrong});
  }
  return {add,eligible,badDates,malformed,scoreInvalid,scoreUnknown,countUnknown,duplicates,conflicts};
}
export function linkedAnalysisNote(eligible,key){
  if(typeof key!=='string'||key.length>80)return false;const sep=key.lastIndexOf(':'),suffix=key.slice(sep+1),q=Number(suffix);
  return sep>0&&suffix.trim()!==''&&Number.isInteger(q)&&q>=1&&q<=200&&!!eligible.get(key.slice(0,sep))?.wrong.has(q);
}
