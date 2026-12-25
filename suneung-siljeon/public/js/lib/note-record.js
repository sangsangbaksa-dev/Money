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
const EMPTY={};
export function noteState(notes,id,aliases=[]){
  if(!obj(notes))return EMPTY;
  if(Object.hasOwn(notes,id)&&obj(notes[id]))return notes[id]; // newest canonical key wins
  const prefix=id.slice(0,id.lastIndexOf(':')+1);
  for(const a of aliases){const old=prefix+a;if(Object.hasOwn(notes,old)&&obj(notes[old]))return notes[old];}
  return EMPTY;
}
// Writes using a canonical key must merge the state that the user actually saw.
export function noteStateById(notes,id,records){
  const direct=noteState(notes,id);if(direct!==EMPTY)return direct;
  const sep=id.lastIndexOf(':'),rid=id.slice(0,sep),q=number(id.slice(sep+1));
  if(sep<0||!Number.isInteger(q)||q<1||q>200)return EMPTY;
  const record=(Array.isArray(records)?records:[]).find(r=>obj(r)&&String(r.id)===rid);
  let state=EMPTY;
  if(record)eachWrongNumber(record,(_,n,aliases)=>{if(n===q)state=noteState(notes,id,aliases);});
  return state;
}
