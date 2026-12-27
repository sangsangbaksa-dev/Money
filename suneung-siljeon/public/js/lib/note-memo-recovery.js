import { accountOwnerTag, accountGuard } from './account-task.js';
// One key per draft avoids overwriting another tab's recovery text. Draft
// keys are device-only; session/memory fallback keeps quota failures visible.
const PREFIX='md.noteMemoRecovery-',SUFFIX='Draft',memory=new Map();
const key=id=>PREFIX+id+SUFFIX,valid=d=>d&&typeof d.id==='string'&&typeof d.identity==='string'&&typeof d.text==='string'&&typeof d.recordId==='string'&&typeof d.noteId==='string'&&typeof d.label==='string'&&(d.field==null||d.field==='memo'||d.field==='unit')&&(d.owner===null||typeof d.owner==='string')&&Number.isSafeInteger(d.revision)&&d.revision>0;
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
  const sameSource=storage=>{const raw=storage.getItem(key(d.id));if(raw===null)return true;const prior=JSON.parse(raw);return valid(prior)&&prior.id===d.id&&prior.owner===d.owner&&prior.identity===d.identity&&(prior.field??'memo')===(d.field??'memo')&&prior.revision<=d.revision;};
  try{if(!sameSource(localStorage)||!sameSource(sessionStorage))return false;}catch{return false;}
  try{localStorage.removeItem(key(d.id));}catch{return false;}
  try{sessionStorage.removeItem(key(d.id));}catch{return false;}
  memory.delete(d.id);return true;
}
// Existing memo drafts and new unit drafts share the same local-only recovery
// tray, but their field is explicit. Old drafts default to memo.
export const draftField=d=>d?.field==='unit'?'unit':'memo';
export const noteEditValue=(w,field)=>typeof w?.[field]==='string'?w[field]:null;
const n=v=>v!==''&&['string','number'].includes(typeof v)&&Number.isFinite(+v)?+v:0;
export const noteEditIdentity=w=>w?JSON.stringify([String(w.rec.id),w.q,w.rec.subject||'기타',w.rec.type??'',w.rec.sys??'',w.rec.choice??'',w.rec.mathLayout??'',w.rec.date??'',w.rec.examAt??null,w.rec.title??'',Math.min(200,Math.max(0,Math.round(n(w.rec.total)))),String(w.a),String(w.k),!!w.short]):'';
// Both the result screen and note card use identical field/revision rules.
// Read and write are supplied by the caller, so this local recovery module
// remains independent of the app's rendering/store implementation.
export function bindUnitDraft(input,{item,recordId,noteId,read,write,update=()=>{},warn=()=>{}}){
  const owner=accountGuard(),identity=noteEditIdentity(item),label=`${item?.rec?.subject||'시험'} ${item?.q??''}번`,current=()=>owner()&&input.isConnected;
  let expected=noteEditValue(item,'unit'),activeDraft=null,composing=false;
  const commit=()=>{
    if(!current()||composing)return;
    const text=input.value.trim().slice(0,30),latest=read(),remote=noteEditValue(latest,'unit');
    if(identity&&noteEditIdentity(latest)===identity&&remote!==null&&(remote===text||remote===expected)){
      if(remote===text&&expected===text&&!activeDraft)return;
      if(write(text)){
        expected=text;
        if(activeDraft){const saved=memoDrafts().find(d=>d.id===activeDraft);if(saved)forgetMemoDraft(saved);activeDraft=null;}
        update('saved');return;
      }
    }
    const was=activeDraft;
    activeDraft=rememberMemoDraft(activeDraft,{field:'unit',identity,noteId,recordId,label,text});
    const draft=memoDrafts().find(d=>d.id===activeDraft),scope=memoDraftScope(draft);
    update('recovery',scope);
    if(!was)warn(scope==='device'?'단원을 덮어쓰지 않았습니다. 복구 글을 오답노트에 보관했습니다.':'단원을 덮어쓰지 않았습니다. 오답노트의 임시 복구 글을 닫기 전에 복사해 주세요.');
  };
  input.addEventListener('compositionstart',()=>{composing=true;});
  input.addEventListener('compositionend',()=>{composing=false;commit();});
  input.addEventListener('input',e=>{if(!e.isComposing)commit();});
}
globalThis.addEventListener?.('beforeunload',e=>{if(hasVolatileMemoDrafts()){e.preventDefault();e.returnValue='';}});
globalThis.addEventListener?.('md-wipe',()=>{memory.clear();try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(PREFIX)&&k.endsWith(SUFFIX))sessionStorage.removeItem(k);}}catch{}});
