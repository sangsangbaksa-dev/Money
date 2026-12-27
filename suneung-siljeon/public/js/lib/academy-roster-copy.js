// A name collision is not identity evidence; no source row is automatically
// selected when another chosen/source or destination row has the same name.
const norm=s=>String(s||'').replace(/\s+/g,'').toLowerCase();
export function reviewRosterCopy(picked,target,approved=[]){
  const counts=rows=>{const m=new Map();for(const s of rows||[]){const k=norm(s?.name);if(k)m.set(k,(m.get(k)||0)+1);}return m;};
  const from=counts(picked),to=counts(target),grades=new Map(),yes=new Set(approved),entries=[],conflicts=[];let skipped=0;
  for(const s of target||[]){const k=norm(s?.name);if(!k)continue;const g=grades.get(k)||new Set();g.add(typeof s.grade==='string'?s.grade:'');grades.set(k,g);}
  for(const s of picked||[]){const k=norm(s?.name);if(!k)continue;const existing=to.get(k)||0,selected=from.get(k)||0,ambiguous=existing>0||selected>1;
    if(ambiguous){conflicts.push({id:s.id,existing,selected,targetGrades:[...(grades.get(k)||[])]});if(!yes.has(s.id)){skipped++;continue;}}
    entries.push({id:s.id,name:String(s.name).trim(),grade:s.grade||'',contact:s.parent_contact||''});
  }
  return {entries,conflicts,skipped};
}
// Exact loaded row revision, including creation/owner linkage, not display label.
const fields={class:['id','org_id','name','grade','teacher_id','created_at'],student:['id','org_id','class_id','name','grade','parent_contact','user_id','created_at']};
export function rosterCopyProof(kind,row){const keys=fields[kind];if(!keys||!row||!keys.every(k=>Object.hasOwn(row,k)&&row[k]!==undefined))return null;if(!['id','org_id','name','grade','created_at'].every(k=>typeof row[k]==='string')||!row.id||!row.org_id||!Number.isFinite(Date.parse(row.created_at)))return null;if(kind==='student'&&(typeof row.class_id!=='string'||!row.class_id||typeof row.parent_contact!=='string'||row.user_id!==null&&typeof row.user_id!=='string'))return null;if(kind==='class'&&row.teacher_id!==null&&typeof row.teacher_id!=='string')return null;return Object.fromEntries(keys.map(k=>[k,row[k]]));}
export const stableCopy=v=>Array.isArray(v)?`[${v.map(stableCopy).join(',')}]`:v&&typeof v==='object'?`{${Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableCopy(v[k])).join(',')}}`:JSON.stringify(v)??'null';
