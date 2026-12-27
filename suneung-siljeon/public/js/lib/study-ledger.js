// A display projection must never replace the original history, especially
// after malformed JSON or conflicting cross-device timer recovery.
export function rawStudyLedger(source,key){
  try{
    if(typeof localStorage!=='undefined'){
      const raw=localStorage.getItem('md.'+key);
      // The missing key and a persisted JSON null are different evidence.
      // store.get() deliberately converts JSON null to its default value.
      if(raw!==null&&!Array.isArray(JSON.parse(raw)))return null;
    }
    if(typeof source.snapshot==='function'){
      const name='md.'+key,snapshot=source.snapshot(k=>k===name);
      if(Object.hasOwn(snapshot,name)){
        const exact=JSON.parse(snapshot[name]);return Array.isArray(exact)?exact:null;
      }
    }
    const live=source.get(key,[]);return Array.isArray(live)?live:null;
  }catch{return null;}
}
export const studyLedgerIdentity=r=>typeof r?.id==='string'&&r.id?r.id:Number.isSafeInteger(r?.id)?String(r.id):null;
export const studyLedgerShape=r=>JSON.stringify([r?.date,r?.subject??r?.subj??'',typeof r?.sec==='number'||typeof r?.sec==='string'&&r.sec.trim()?Number(r.sec):null,!!r?.manual,r?.full??null]);
// Preserve exact recovered aliases and metadata. A collision is not evidence
// that the earlier row is wrong; retain the existing ledger and pending timer.
export function appendStudyLedger(history,incoming,limit){
  if(!Array.isArray(history))return null;
  const next=history.slice(),byId=new Map();
  for(const r of history){const id=studyLedgerIdentity(r);if(id){const group=byId.get(id)||[];group.push(r);byId.set(id,group);}}
  for(const r of incoming){
    const id=studyLedgerIdentity(r),group=id?byId.get(id)||[]:[];
    if(group.some(x=>studyLedgerShape(x)!==studyLedgerShape(r)))return null;
    if(group.length)continue;
    next.push(r);if(id)byId.set(id,[r]);
  }
  return next.length>limit&&next.length>history.length?null:next;
}

export const validStudyLedgerRow=(r,isDay)=>r&&typeof r==='object'&&!Array.isArray(r)&&isDay(r.date)&&['number','string'].includes(typeof r.sec)&&String(r.sec).trim()&&Number.isFinite(+r.sec)&&+r.sec>0&&+r.sec<=86400&&(r.id==null||r.id===''||studyLedgerIdentity(r))&&(r.subject==null||typeof r.subject==='string')&&(r.subj==null||typeof r.subj==='string');

// Stable IDs identify one observation. Legacy rows without IDs are distinct.
// Conflicting revisions have no defensible total until their source is checked.
export function studyLedgerEvidence(raw,isDay){
  const rows=[],unknownDays=new Set(),groups=new Map();let allUnknown=raw===null;
  const source=Array.isArray(raw)?raw:[],valid=r=>validStudyLedgerRow(r,isDay);
  const unknown=r=>{if(isDay(r?.date))unknownDays.add(r.date);else allUnknown=true;};
  const add=r=>rows.push({...r,subject:r.subject||r.subj||'기타',sec:+r.sec});
  for(const r of source){const id=studyLedgerIdentity(r);if(!id){if(valid(r))add(r);else unknown(r);continue;}const g=groups.get(id)||[];g.push(r);groups.set(id,g);}
  for(const g of groups.values()){if(g.every(valid)&&g.every(r=>studyLedgerShape(r)===studyLedgerShape(g[0])))add(g[0]);else g.forEach(unknown);}
  return {rows,allUnknown,unknownDays};
}
