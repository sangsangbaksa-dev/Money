// Common wrong-question identity for notes and statistical widgets.
// Older backups may use raw question strings such as "01" in note keys.
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN;
export function eachWrongNumber(record,visit,withAliases=true){
  const source=Array.isArray(record?.wrong)?record.wrong:[],total=number(record?.total);
  const limit=total>0?Math.min(200,total):200,seen=new Set(),aliases=withAliases?new Map():null;
  const valid=q=>Number.isInteger(q)&&q>=1&&q<=limit;
  if(aliases)for(const w of source){
    const q=number(w?.q);
    if(valid(q)&&String(w.q)!==String(q)){
      const raw=aliases.get(q)??[];if(!raw.includes(String(w.q)))raw.push(String(w.q));aliases.set(q,raw);
    }
  }
  for(const w of source){
    const q=number(w?.q);if(!valid(q)||seen.has(q))continue;
    seen.add(q);visit(w,q,aliases?.get(q)??[]);
  }
}
// Read-only number presentation/export uses exactly the same identities as
// the wrong-note list, without rewriting the raw record.
export function recordWrongNumbers(record){
  const numbers=[];eachWrongNumber(record,(_,q)=>numbers.push(q),false);return numbers.sort((a,b)=>a-b);
}
const EMPTY={};
// Index legacy key suffixes once for bulk reads. A previously restored record
// may already have numeric q even while its saved note still uses '01'.
export function legacyNoteIndex(notes){
  const index=new Map();
  if(obj(notes))for(const [id,state] of Object.entries(notes)){
    const sep=id.lastIndexOf(':'),q=number(id.slice(sep+1));
    if(sep<0||!obj(state)||!Number.isInteger(q)||q<1||q>200||id.slice(sep+1)===String(q))continue;
    const canonical=id.slice(0,sep+1)+q;if(!index.has(canonical))index.set(canonical,id);
  }
  return index;
}
export function noteState(notes,id,aliases=[],legacyIndex){
  if(!obj(notes))return EMPTY;
  if(Object.hasOwn(notes,id)&&obj(notes[id]))return notes[id]; // newest canonical key wins
  const prefix=id.slice(0,id.lastIndexOf(':')+1);
  for(const a of aliases){const old=prefix+a;if(Object.hasOwn(notes,old)&&obj(notes[old]))return notes[old];}
  const old=(legacyIndex??legacyNoteIndex(notes)).get(id);
  return old!==undefined&&obj(notes[old])?notes[old]:EMPTY;
}
// Preserve existing canonical notes, and migrate only questions present in
// the records being restored. Keep aliases for older clients' backups.
export function canonicalNoteEntries(notes,records){
  const out={...notes},index=legacyNoteIndex(notes);
  if(!index.size)return out;
  for(const record of records)eachWrongNumber(record,(_,q,aliases)=>{
    const id=String(record.id)+':'+q;
    if(Object.hasOwn(out,id)&&obj(out[id]))return;
    const state=noteState(notes,id,aliases,index);
    if(state!==EMPTY)out[id]=state;
  });
  return out;
}
// Writes using a canonical key must merge the state that the user actually saw.
export function noteStateById(notes,id,records){
  const direct=noteState(notes,id,[],new Map());if(direct!==EMPTY)return direct;
  const sep=id.lastIndexOf(':'),rid=id.slice(0,sep),q=number(id.slice(sep+1));
  if(sep<0||!Number.isInteger(q)||q<1||q>200)return EMPTY;
  const record=(Array.isArray(records)?records:[]).find(r=>obj(r)&&String(r.id)===rid);
  let state=EMPTY;
  if(record)eachWrongNumber(record,(_,n,aliases)=>{if(n===q)state=noteState(notes,id,aliases);});
  return state;
}
