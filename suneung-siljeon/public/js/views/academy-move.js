// 반 편성: 고른 학생을 같은 학원의 다른 반에 복사해요. 이 반의 명단과 채점 결과는 그대로 남아요
import { toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { nameLabels } from '../domain/academy.js';
const {why}=A;
const safe=v=>String(v||'').replace(/[\s(]*\+?\d(?:[\s().-]*\d){7,}\)?/g,'').trim();
const rosterLabels=(st,allOrdinals=false)=>{const labels=nameLabels(st,true),key=s=>safe(s.name).replace(/\s+/g,'').toLowerCase(),counts=new Map();for(const s of st)counts.set(key(s),(counts.get(key(s))||0)+1);return new Map(st.map((s,i)=>[s.id,`${safe(labels[s.id])||'이름 확인 필요'}${safe(s.grade)?` · ${safe(s.grade)}`:''}${allOrdinals||counts.get(key(s))>1?` · 명단 ${i+1}번째`:''}`]));};
const pick=(attr,body)=>`<label class="acsel" style="min-height:44px;cursor:pointer"><input type="checkbox" ${attr} style="width:22px;height:22px;flex:none"><span>${body}</span></label>`;
export const moveHtml=st=>{if(!st.length)return '';const labels=rosterLabels(st);return `<details class="card" id="acmv"><summary><b>다른 반에 명단 복사</b> <small class="muted">새 학기 반 편성 시</small></summary>
  <p class="muted small">선택한 학생을 다른 반에 새로 등록합니다. 이 반의 명단과 채점 결과는 그대로 유지됩니다.</p>${pick('id="acmvall"','<b>모두 선택</b>')}
  <div class="aclist" role="group" aria-label="복사할 학생">${st.map(s=>pick(`data-mv="${esc(s.id)}"`,esc(labels.get(s.id)))).join('')}</div>
  <div id="acmvto" aria-live="polite"><p class="muted small">반 목록을 불러오는 중…</p></div><div id="acmvreviews" hidden></div>
  <p class="muted small" id="acmvmsg" role="status" tabindex="-1"></p><button class="btn pri" id="acmvgo" disabled>복사</button></details>`;};
export function wireMove({org,cls,st,current=()=>true}){
  const box=$('#acmv');if(!box)return;const all=$('#acmvall'),go=$('#acmvgo'),msg=$('#acmvmsg'),boxes=$$('#acmv [data-mv]'),reviewHost=$('#acmvreviews');
  const actor=A.rosterCopyActorGuard(),rawClass=structuredClone(cls),source=structuredClone(st),labels=rosterLabels(source,true),live=()=>actor()&&current()&&box.isConnected&&go.isConnected;
  let list=null,busy=false,pending=null;
  const picked=()=>boxes.filter(b=>b.checked).map(b=>source.find(s=>s.id===b.dataset.mv)).filter(Boolean),approved=()=>$$('#acmvreviews [data-mvreview]').filter(b=>b.checked).map(b=>b.dataset.mvreview);
  const clearReview=()=>{pending=null;msg.textContent='';if(reviewHost){reviewHost.hidden=true;reviewHost.innerHTML='';}};
  const label=()=>{const k=picked().length;go.textContent=pending?'확인한 학생 복사':k?`${k}명 복사`:'복사';all.checked=k>0&&k===boxes.length;};
  all.onchange=()=>{clearReview();boxes.forEach(b=>{b.checked=all.checked;});label();};boxes.forEach(b=>{b.onchange=()=>{clearReview();label();};});
  const load=async()=>{if(!live())return;const to=$('#acmvto');if(!to)return;to.innerHTML='<p class="muted small">반 목록을 불러오는 중…</p>';
    try{const rows=await A.classes(org.id);if(!live()||!to.isConnected)return;list=structuredClone(rows.filter(c=>c.id!==rawClass.id));}
    catch(e){list=null;if(!live()||!to.isConnected)return;to.innerHTML=`<p class="muted small">반 목록을 불러오지 못했습니다. ${esc(why(e))}</p><button type="button" class="btn" id="acmvre">다시 시도</button>`;$('#acmvre').onclick=load;return;}
    if(!live()||!to.isConnected)return;if(!list.length){to.innerHTML='<p class="muted">복사할 다른 반이 없습니다. 학원 화면에서 반을 추가하면 이곳에 표시됩니다.</p>';go.hidden=true;return;}
    to.innerHTML=`<label class="acsel"><span>등록할 반</span><select id="acmvsel"><option value="">반 선택</option>${list.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.grade?` (${esc(c.grade)})`:''}</option>`).join('')}</select></label>`;
    const dest=$('#acmvsel');if(dest)dest.onchange=()=>{clearReview();label();};go.disabled=false;
  };let asked=false;box.ontoggle=()=>{if(box.open&&!asked){asked=true;load();}};
  function showReview(r,c){if(!reviewHost){msg.textContent='같은 이름이 이미 있거나 겹칩니다. 명단을 다시 열어 확인해 주세요.';return;}pending=r;reviewHost.hidden=false;
    reviewHost.innerHTML=`<div class="card"><h3>같은 이름 학생 확인</h3><p class="muted small">${esc(safe(c.name))}의 기존 학생과 같은 사람인지 이름만으로는 알 수 없습니다. 대상 반 명단에서 다른 학생임을 직접 확인한 경우에만 아래에서 별도 등록을 선택하세요. 연락처는 이 확인 화면에 표시하지 않습니다.</p>${r.conflicts.map(o=>pick(`data-mvreview="${esc(o.id)}"`,`${esc(labels.get(o.id)||'학생')}${o.existing?` · 대상 반에 같은 이름 ${o.existing}명${o.targetGrades?.length?` (${o.targetGrades.slice(0,6).map(g=>esc(safe(g)||'학년 없음')).join(', ')}${o.targetGrades.length>6?' 등':''})`:''}`:''}${o.selected>1?` · 선택 목록에 같은 이름 ${o.selected}명`:''} <small class="muted">새 학생으로 별도 등록</small>`)).join('')}<p class="muted small">선택하지 않은 동명이인은 복사하지 않습니다. 이름이 겹치지 않는 ${r.unambiguous}명은 확인 후 복사합니다.</p></div>`;
    msg.textContent=r.changed?'대상 반 명단이 바뀌었습니다. 같은 이름 학생을 다시 확인해 주세요.':'같은 이름이 이미 있거나 선택 목록에 겹칩니다. 아직 아무 학생도 복사하지 않았습니다.';label();}
  go.onclick=async()=>{if(busy||!live())return;const sel=picked(),c=list?.find(x=>x.id===$('#acmvsel')?.value);if(!sel.length)return toast('복사할 학생을 선택해 주세요.');if(!c)return toast('등록할 반을 선택해 주세요.');
    const selected=JSON.stringify(sel.map(s=>s.id)),dest=c.id,decision=pending?{token:pending.token,approved:approved()}:undefined;
    if(pending&&!pending.unambiguous&&!decision.approved.length){msg.textContent='별도 등록할 동명이인을 선택하지 않았습니다. 복사하지 않았습니다.';return;}
    const still=()=>live()&&$('#acmvsel')?.value===dest&&JSON.stringify(picked().map(s=>s.id))===selected&&(!decision||pending?.token===decision.token&&JSON.stringify(approved())===JSON.stringify(decision.approved));
    busy=true;go.disabled=true;go.setAttribute('aria-busy','true');msg.textContent='';
    try{const r=await A.copyRosterRows({org:org.id,from:rawClass,to:c,students:sel,review:decision},{current:still});if(!still())return;if(r.needsReview){showReview(r.review,c);return;}const {list:add,skipped}=r;
      if(!add.length){msg.textContent='복사하기로 확인한 학생이 없습니다.';return;}if(r.capacity!==null){msg.textContent=`${c.name}에는 ${r.capacity}명까지 더 등록할 수 있습니다. 학생 수를 줄여서 다시 시도해 주세요.`;return;}
      const sent=new Set(r.insertedIds);clearReview();boxes.forEach(b=>{if(sent.has(b.dataset.mv))b.checked=false;});label();const out=sel.filter(s=>!sent.has(s.id)).map(s=>labels.get(s.id)||'학생');
      const skipTxt=skipped?` 이름이 겹치는 ${skipped}명(${out.slice(0,5).join(', ')}${out.length>5?' 등':''})은 제외했습니다. 확인하지 않은 학생은 선택 상태로 남겨 두었습니다.`:'';
      msg.textContent=`${c.name}에 ${r.added}명을 등록했습니다.${skipTxt} 이 반의 명단과 채점 결과는 그대로 유지됩니다. 학생 계정 연결은 새 반에서 다시 진행해야 합니다.`;toast(`${c.name}에 ${r.added}명이 등록되었습니다.`);
    }catch(e){if(live())msg.textContent=e?.copyMayHaveWritten?why(e):`복사하지 못했습니다. ${why(e)}`;}finally{busy=false;go.removeAttribute('aria-busy');if(live()){go.disabled=false;if(msg.textContent)msg.focus();}}};
}
