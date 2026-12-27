import { validExamAt, normAns, sameAns, validMark, validPoints, pointCents, pointsTotal, gradeDraftIssue, foldNumeric, shortRecord } from '../lib/exam-record.js';
import { validDay } from '../lib/calendar-day.js';

const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const idOf=v=>typeof v==='string'&&v||Number.isSafeInteger(v)&&String(v)||'';
const number=v=>typeof v==='number'||typeof v==='string'&&v.trim()?Number(v):NaN;
const text=v=>typeof v==='string'?v:'';
const layout=v=>v==='sample28'?'sample28':'';
function answers(rows,q){
  if(!Array.isArray(rows))return null;
  const seen=new Set(),out=[];
  for(const w of rows){
    const n=number(w?.q);if(!object(w)||!Number.isInteger(n)||n<1||n>q||seen.has(n)||!['number','string'].includes(typeof w.a)||!['number','string'].includes(typeof w.k))return null;
    seen.add(n);out.push([n,normAns(w.a),normAns(w.k),typeof w.s==='boolean'?w.s:null]);
  }
  return out.sort((a,b)=>a[0]-b[0]);
}
const resultEvidence=(r)=>{
  const q=number(r?.total),score=number(r?.score),max=number(r?.max),right=number(r?.right);
  if(!Number.isInteger(q)||q<1||q>200||!Number.isFinite(score)||score<0||!Number.isFinite(max)||max<=0||max>q*1000||score>max||!Number.isInteger(right)||right<0||right>q)return null;
  const wrong=answers(r.wrong,q);if(!wrong||wrong.length!==q-right)return null;
  return [q,score,max,right,wrong];
};
// Exact immutable result evidence; excludes editable title, grade and memo.
// It contains no candidate details and is kept in the local pending draft.
export function gradeCommitReceipt(rec){
  const result=resultEvidence(rec);
  if(!result||!idOf(rec.id)||!validDay(rec.date)||!['naesin','suneung'].includes(rec.type)||!text(rec.subject))return null;
  return JSON.stringify([idOf(rec.id),rec.date,validExamAt(rec.examAt)?rec.examAt:null,rec.type,rec.subject,text(rec.choice),text(rec.sys),layout(rec.mathLayout),...result]);
}
function sameSession(r,run,q,legacy=false){
  if(!object(r)||!q||!run||r.type!==run.mode||r.subject!==q.title||number(r.total)!==q.spec?.q||text(r.choice)!==text(q.choice))return false;
  if(run.mode==='suneung'&&(r.sys!==(run.cfg?.sys==='y27'?'y27':'y28')||layout(r.mathLayout)!==layout(q.spec?.mathLayout)))return false;
  if(validDay(q.examDay)&&r.date!==q.examDay)return false;
  if(validExamAt(q.t0))return r.examAt===q.t0;
  return !legacy&&!validExamAt(r.examAt);
}
function legacyMatches(r,run,q){
  // Older cleanup gaps have no receipt. Require both the actual exam start
  // and exact score/wrong-question evidence from the saved grade inputs.
  if(!sameSession(r,run,q,true)||!object(q.gradeDraft)||!object(q.spec))return false;
  const g=q.gradeDraft,spec=q.spec,only=g.mode==='wrong';
  if(!object(g.pts)||!object(g.key)||!object(g.mine)||!Number.isInteger(spec.q)||spec.q<1||spec.q>200)return false;
  if(gradeDraftIssue({key:only?{}:g.key,mine:only?{}:g.mine,pts:g.pts},spec,!only&&run.cfg?.omr==='paper'))return false;
  if([...Object.values(g.key),...Object.values(g.mine)].some(v=>v!=null&&!['string','number'].includes(typeof v)))return false;
  const selected=Array.isArray(g.wrong)?g.wrong:[],picks=new Set(selected);
  if(only&&selected.some(n=>!Number.isInteger(n)||n<1||n>spec.q))return false;
  const max=pointsTotal(g.pts,spec.q);if(max<=0)return false;
  const own=only&&typeof g.fields?.ownscore==='string'?foldNumeric(g.fields.ownscore).trim():'';
  if(own&&(!validPoints(own)||+own>max||+own<max&&!picks.size||+own===max&&picks.size))return false;
  let cents=0,right=0;const wrong=[];
  for(let n=1;n<=spec.q;n++){
    const a=normAns(g.mine[n]),k=normAns(g.key[n]),ok=only?!picks.has(n):validMark(a,spec,n)&&validMark(k,spec,n)&&sameAns(a,k);
    if(ok){cents+=pointCents(g.pts[n]);right++;}
    else wrong.push({q:n,a:a||'-',k:(only&&sameAns(a,k)?'':k)||'?',s:(spec.short||[]).includes(n)});
  }
  if(own)cents=pointCents(own);
  const expected=resultEvidence({total:spec.q,score:cents/100,max,right,wrong}),actual=resultEvidence(r);
  // Legacy wrong rows may omit the short marker; derive it from the known layout.
  if(actual)for(const row of actual[4])if(row[3]===null)row[3]=shortRecord(r,row[0]);
  return !!expected&&!!actual&&JSON.stringify(expected)===JSON.stringify(actual);
}
export function gradeCommitState(run,q,ledger,deleted){
  if(q?.saved===true)return {kind:'done'};
  if(!ledger?.ok)return {kind:'unreadable'};
  const id=idOf(q?.recordId);
  if(!id)return {kind:'available'};
  const rows=ledger.rows.filter(r=>object(r)&&idOf(r.id)===id),tombstone=Array.isArray(deleted)&&deleted.some(v=>idOf(v)===id);
  if(rows.length===1){
    const record=rows[0],proof=gradeCommitReceipt(record);
    const matched=typeof q.gradeCommitReceipt==='string'?proof!==null&&q.gradeCommitReceipt===proof&&sameSession(record,run,q):q.gradeCommitReceipt==null&&legacyMatches(record,run,q);
    if(matched)return {kind:'committed',record};
  }
  return rows.length||tombstone?{kind:'collision',signature:JSON.stringify([rows,tombstone])}:{kind:'available'};
}
