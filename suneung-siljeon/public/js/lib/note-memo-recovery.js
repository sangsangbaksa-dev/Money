import { accountOwnerTag } from './account-task.js';
// One key per draft avoids overwriting another tab's recovery text. Draft
// keys are device-only; session/memory fallback keeps quota failures visible.
const PREFIX='md.noteMemoRecovery-',SUFFIX='Draft',memory=new Map();
const key=id=>PREFIX+id+SUFFIX,valid=d=>d&&typeof d.id==='string'&&typeof d.identity==='string'&&typeof d.text==='string'&&typeof d.recordId==='string'&&typeof d.noteId==='string'&&typeof d.label==='string'&&(d.owner===null||typeof d.owner==='string')&&Number.isSafeInteger(d.revision)&&d.revision>0;
const add=(map,d)=>{if(valid(d)&&(!map.has(d.id)||d.revision>=map.get(d.id).revision))map.set(d.id,d);};
const diskEntries=(storage,map)=>{
  try{for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(PREFIX)||!k.endsWith(SUFFIX))continue;try{const d=JSON.parse(storage.getItem(k));if(valid(d)&&k===key(d.id))add(map,d);}catch{}}}catch{}
};
export function memoDrafts(){
  const map=new Map();try{diskEntries(globalThis.localStorage,map);}catch{}try{diskEntries(globalThis.sessionStorage,map);}catch{}for(const d of memory.values())add(map,d);
  return [...map.values()].filter(d=>d.owner===accountOwnerTag()).sort((a,b)=>a.at-b.at);
}
// Report the location of the displayed revision, not merely a key with the
// same ID: an older durable copy must not make newer tab text look durable.
const exactIn=(storage,d)=>{try{const raw=storage.getItem(key(d.id));return raw!==null&&JSON.stringify(JSON.parse(raw))===JSON.stringify(d);}catch{return false;}};
export function memoDraftScope(d){
  if(!valid(d))return 'memory';
  try{if(exactIn(globalThis.localStorage,d))return 'device';}catch{}
  try{if(exactIn(globalThis.sessionStorage,d))return 'tab';}catch{}
  return 'memory';
}
export const hasVolatileMemoDrafts=()=>memoDrafts().some(d=>memoDraftScope(d)!=='device');
export function rememberMemoDraft(id,details){
  id=id||globalThis.crypto?.randomUUID?.()||(Date.now().toString(36)+Math.random().toString(36).slice(2));
  const prev=memoDrafts().find(d=>d.id===id),d={...details,id,owner:accountOwnerTag(),at:Date.now(),revision:(prev?.revision||0)+1};
  memory.set(id,d);let saved=false;
  try{localStorage.setItem(key(id),JSON.stringify(d));saved=exactIn(localStorage,d);}catch{}
  if(saved){try{sessionStorage.removeItem(key(id));}catch{}}
  else{try{sessionStorage.setItem(key(id),JSON.stringify(d));saved=exactIn(sessionStorage,d);}catch{}}
  if(saved)memory.delete(id);return id;
}
export function forgetMemoDraft(d){
  if(!d||d.owner!==accountOwnerTag()||JSON.stringify(memoDrafts().find(x=>x.id===d.id))!==JSON.stringify(d))return false;
  const sameSource=storage=>{const raw=storage.getItem(key(d.id));if(raw===null)return true;const prior=JSON.parse(raw);return valid(prior)&&prior.id===d.id&&prior.owner===d.owner&&prior.identity===d.identity&&prior.revision<=d.revision;};
  try{if(!sameSource(localStorage)||!sameSource(sessionStorage))return false;}catch{return false;}
  try{localStorage.removeItem(key(d.id));}catch{return false;}
  try{sessionStorage.removeItem(key(d.id));}catch{return false;}
  memory.delete(d.id);return true;
}
globalThis.addEventListener?.('beforeunload',e=>{if(hasVolatileMemoDrafts()){e.preventDefault();e.returnValue='';}});
globalThis.addEventListener?.('md-wipe',()=>{memory.clear();try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(PREFIX)&&k.endsWith(SUFFIX))sessionStorage.removeItem(k);}}catch{}});
