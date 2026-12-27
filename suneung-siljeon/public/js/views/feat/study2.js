import { accountGuard, accountOwnerTag } from '../../lib/account-task.js';
// 공부 흐름: 백지 복습 · 문제집 풀이 기록 · 하루 돌아보기
// 적던 글(기기에만): 'blankDraft'의 miss·score, 'reflectDraft' = { d, learn, stuck, next, base(적기 시작할 때 저장돼 있던 글), old: [{ d, learn, stuck, next }] }
// 저장: 'blank' = [{ id, d, subj, topic, text, score, miss }], 'blankDraft' = { subj, topic, t0, text, stage }
//       'psets' = { sets: [{ id, subj, name, total, logs: [{ d, n, ok }] }] }
//       'reflect' = { 'YYYY-MM-DD': { learn, stuck, next, moved } }
// A stale blank-sheet editor is never allowed to modify the primary draft.
// Keep its complete work under a unique local-only key, with tab/memory
// fallback and truthful warnings if device storage is unavailable.
const blankPrefix='md.blankRecovery-',blankMemory=new Map();
const blankKey=id=>blankPrefix+id+'Draft';
const validBlankRecovery=r=>r&&typeof r.id==='string'&&Number.isSafeInteger(r.revision)&&r.revision>0&&(r.owner===null||typeof r.owner==='string')&&r.draft&&typeof r.draft.topic==='string'&&typeof r.draft.text==='string';
const exactIn=(storage,r)=>{try{return storage.getItem(blankKey(r.id))===JSON.stringify(r);}catch{return false;}};
export function blankRecoveryRows(){
  const rows=new Map(),read=storage=>{try{for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(blankPrefix)||!k.endsWith('Draft'))continue;try{const r=JSON.parse(storage.getItem(k));if(validBlankRecovery(r)&&k===blankKey(r.id)&&(rows.get(r.id)?.revision||0)<=r.revision)rows.set(r.id,r);}catch{}}}catch{}};
  try{read(localStorage);}catch{}try{read(sessionStorage);}catch{}for(const r of blankMemory.values())if((rows.get(r.id)?.revision||0)<=r.revision)rows.set(r.id,r);
  return [...rows.values()].filter(r=>r.owner===accountOwnerTag());
}
const blankScope=r=>{try{if(exactIn(localStorage,r))return 'device';}catch{}try{if(exactIn(sessionStorage,r))return 'tab';}catch{}return 'memory';};
function keepBlankRecovery(id,draft){
  const previous=blankRecoveryRows().find(r=>r.id===id),r=JSON.parse(JSON.stringify({id,owner:accountOwnerTag(),revision:(previous?.revision||0)+1,draft}));
  blankMemory.set(id,r);let saved=false;try{localStorage.setItem(blankKey(id),JSON.stringify(r));saved=exactIn(localStorage,r);}catch{}
  if(!saved){try{sessionStorage.setItem(blankKey(id),JSON.stringify(r));saved=exactIn(sessionStorage,r);}catch{}}else{try{sessionStorage.removeItem(blankKey(id));}catch{}}
  if(saved)blankMemory.delete(id);return r;
}
function dropBlankRecovery(r){
  if(!r||r.owner!==accountOwnerTag()||JSON.stringify(blankRecoveryRows().find(x=>x.id===r.id))!==JSON.stringify(r))return false;
  try{for(const storage of [localStorage,sessionStorage]){const raw=storage.getItem(blankKey(r.id));if(raw!==null){const old=JSON.parse(raw);if(!validBlankRecovery(old)||old.id!==r.id||old.owner!==r.owner||old.revision>r.revision)return false;}}for(const storage of [localStorage,sessionStorage])storage.removeItem(blankKey(r.id));}catch{return false;}
  blankMemory.delete(r.id);return true;
}
globalThis.addEventListener?.('beforeunload',e=>{if(blankRecoveryRows().some(r=>blankScope(r)!=='device')){e.preventDefault();e.returnValue='';}});
globalThis.addEventListener?.('storage',e=>{if(e.key==='md.owner'||e.key===null){const panel=globalThis.document?.getElementById('s2brecovery');if(panel){panel.hidden=true;panel.replaceChildren();}}});
globalThis.addEventListener?.('md-wipe',()=>{blankMemory.clear();try{for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith(blankPrefix)&&k.endsWith('Draft'))sessionStorage.removeItem(k);}}catch{}});

export function register(api) {
  const { store, app, $, $$, esc, head, toast, ask, today, addDays, dayDiff, isObj, isDay, newId, fixIds, todayTodos, setTodayTodos, shortDay } = api;
  const SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
  const subOpts = sel => SUBS.map(s => `<option ${s === sel ? 'selected' : ''}>${s}</option>`).join('');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v) || 0));
  const lines = s => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);

  api.addIcon('s2-blank', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h4"/><path d="m14 17 1.5 1.5L19 15"/>');
  api.addIcon('s2-sets', '<path d="M4 6.5 12 3l8 3.5-8 3.5z"/><path d="M4 11.5l8 3.5 8-3.5"/><path d="M4 16.5 12 20l8-3.5"/>');
  api.addIcon('s2-note', '<path d="M5 4h11l3 3v13H5z"/><path d="M8 10h8M8 14h8M8 18h5"/>');

  // ───────── 백지 복습 ─────────
  const readExact=(name,valid,empty)=>{
    const key='md.'+name;
    try{const raw=localStorage.getItem(key),snap=store.snapshot(k=>k===key);if((Object.hasOwn(snap,key)?snap[key]:null)!==raw)return {ok:false};const value=raw===null?empty:JSON.parse(raw);return valid(value)?{ok:true,raw,value}:{ok:false};}catch{return {ok:false};}
  };
  const primary=()=>readExact('blankDraft',x=>x===null||isObj(x)&&typeof x.topic==='string'&&!!x.topic&&typeof (x.text??'')==='string',null);
  const rawBlank=()=>readExact('blank',Array.isArray,[]);
  const writeExact=(name,read,expected,value)=>{
    const latest=read();if(!latest.ok||latest.raw!==expected||!store.set(name,value,{durable:true}))return false;
    const after=read();return after.ok&&after.raw===JSON.stringify(value)?after.raw:false;
  };
  const blankLog = () => {
    const ledger=rawBlank(),v=ledger.ok?ledger.value:store.get('blank',[]);
    const indexed=(Array.isArray(v)?v:[]).map((x,i)=>({x,i})).filter(({x})=>isObj(x)&&isDay(x.d)&&x.topic);
    const log=indexed.map(({x})=>({...x,topic:String(x.topic).slice(0,60),subj:SUBS.includes(x.subj)?x.subj:'기타',score:clamp(x.score,0,100),miss:String(x.miss||''),text:String(x.text||'')}));
    if(fixIds(log)&&ledger.ok){const next=[...v];indexed.forEach(({x,i},j)=>{if(String(x.id??'')!==log[j].id)next[i]={...x,id:log[j].id};});writeExact('blank',rawBlank,ledger.raw,next);}
    return log;
  };
  const startTime = t0 => (Number.isFinite(+t0) && +t0 > 0 ? new Date(+t0).toTimeString().slice(0, 5) + ' 시작' : '쓰는 중');
  const unitTopics = () => {
    const d = store.get('syllabus', {}); const out = [];
    (isObj(d) && Array.isArray(d.books) ? d.books : []).forEach(b => isObj(b) && Array.isArray(b.units) && b.units.forEach(u => { if (isObj(u) && u.done && u.t) out.push(String(u.t).slice(0, 60)); }));
    return [...new Set(out)].slice(0, 80);
  };
  // 주제별 가장 최근 점수 → 70% 아래면 다시 써 볼 주제
  const retry = log => { const m = {}; log.forEach(x => { const k = `${x.subj}\n${x.topic}`; if (!m[k] || m[k].d <= x.d) m[k] = x; }); return Object.values(m).filter(x => x.score < 70).sort((a, b) => a.score - b.score); };

  const scoreOf = d => (d.score == null ? 60 : clamp(d.score, 0, 100));
  const blankRecord=d=>({id:d.id,d:d.savedDay,subj:SUBS.includes(d.subj)?d.subj:'기타',topic:d.topic,text:d.text,score:scoreOf(d),miss:String(d.miss||'')});
  const sameBlankRecord=(a,b)=>JSON.stringify(['id','d','subj','topic','text','score','miss'].map(k=>a?.[k]))===JSON.stringify(['id','d','subj','topic','text','score','miss'].map(k=>b?.[k]));
  function blankView() {
    const log=blankLog(),shownLedger=rawBlank(),loaded=primary(),dr=loaded.ok&&loaded.value?{...loaded.value,text:loaded.value.text||'',subj:String(loaded.value.subj||'기타')}:null,re=retry(log);
    const avg = log.length ? Math.round(log.slice(-10).reduce((a, x) => a + x.score, 0) / Math.min(10, log.length)) : 0;
    let main;
    if (!dr) main = `
    <section class="card"><div class="ch"><h3>새 백지</h3></div>
      <form class="ln-form" id="s2bstart">
        <div class="row"><label><span>과목</span><select name="subj">${subOpts('수학')}</select></label>
        <label><span>주제</span><input name="topic" maxlength="60" list="s2units" placeholder="예: 삼각함수의 그래프" required></label></div>
        <datalist id="s2units">${unitTopics().map(t => `<option value="${esc(t)}">`).join('')}</datalist>
        <button class="btn pri big">교재 덮고 시작</button>
      </form></section>`;
    else if (dr.stage !== 'check') main = `
    <section class="card"><div class="ch"><h3>${esc(dr.topic)}</h3><span class="muted">${esc(dr.subj)} · ${startTime(dr.t0)}</span></div>
      <p class="muted">교재를 보지 않고 떠오르는 대로 적으세요.</p>
      <textarea id="s2btext" class="s2-paper" rows="12" maxlength="4000" placeholder="아는 만큼 적기">${esc(dr.text || '')}</textarea>
      <p class="muted s2-count" id="s2bn">${(dr.text || '').length}/4000자</p>
      <div class="row"><button class="btn" id="s2bcancel">그만두기</button><button class="btn pri" id="s2bdone">작성 완료 · 교재와 맞춰 보기</button></div></section>`;
    else main = `
    <section class="card"><div class="ch"><h3>${esc(dr.topic)} · 맞춰 보기</h3></div>
      <p class="muted">교재를 펴고 내가 쓴 것과 비교하세요.</p>
      <div class="s2-mine">${esc(dr.text || '(비어 있음)').replace(/\n/g, '<br>')}</div>
      <form class="ln-form" id="s2bsave">
        <label><span>떠올린 정도 <b id="s2bsc">${scoreOf(dr)}%</b></span><input type="range" name="score" min="0" max="100" step="10" value="${scoreOf(dr)}"></label>
        <label><span>빠뜨린 것·틀린 것 <em class="muted">한 줄에 하나</em></span><textarea name="miss" rows="4" maxlength="1000" placeholder="예: 주기 공식에서 절댓값을 빠뜨림">${esc(dr.miss || '')}</textarea></label>
        <p class="muted s2-count" id="s2mn">${String(dr.miss || '').length}/1000자</p>
        <div class="row"><button type="button" class="btn" id="s2bcancel">그만두기</button><button class="btn pri big">저장</button></div>
      </form></section>`;

    app.innerHTML = head('백지 복습') + `
    ${log.length ? `<section class="grid4 ln-stats">
      <div class="card"><small>쓴 백지</small><strong>${log.length}<em>장</em></strong></div>
      <div class="card"><small>최근 10장 평균</small><strong>${avg}<em>%</em></strong></div>
      <div class="card"><small>다시 쓸 주제</small><strong>${re.length}<em>개</em></strong></div>
      <div class="card"><small>오늘 쓴 백지</small><strong>${log.filter(x => x.d === today()).length}<em>장</em></strong></div>
    </section>` : ''}
    ${main}
    <section class="card" id="s2bstatus" hidden><p role="status" id="s2bmsg"></p><button class="btn" id="s2brefresh">현재 저장된 백지 보기</button></section><section class="card" id="s2brecovery" hidden></section>
    ${re.length ? `<section class="card"><div class="ch"><h3>다시 써 볼 주제</h3></div><ul class="ln-list">${re.slice(0, 8).map(x => `<li><div><b>${esc(x.topic)}</b><span>${esc(x.subj)} · ${shortDay(x.d)} · ${x.score}%${x.miss ? ` · 빠뜨린 것 ${lines(x.miss).length}개` : ''}</span></div>
      <div class="ln-act"><button class="btn" data-again="${esc(x.id)}">다시 쓰기</button></div></li>`).join('')}</ul></section>` : ''}
    ${log.length ? `<section class="card"><div class="ch"><h3>지난 백지</h3></div><ul class="ln-list">${log.slice(-12).reverse().map(x => `<li><div><b>${esc(x.topic)} · ${x.score}%</b><span>${esc(x.subj)} · ${shortDay(x.d)}${x.miss ? ` · ${esc(lines(x.miss).slice(0, 2).join(', '))}` : ''}</span></div>
      <div class="ln-act"><button class="btn" data-bdel="${esc(x.id)}">지우기</button></div></li>`).join('')}</ul></section>` : ''}`;

    const marker=$('#s2bstatus'),owner=accountGuard();
    const live=()=>marker.isConnected&&owner();
    let expected=loaded.ok?loaded.raw:undefined,working=dr?{...dr,id:dr.id||newId()}:null,archiveId=newId(),archived=null;
    const message=text=>{if(live()){marker.hidden=!text;$('#s2bmsg').textContent=text;}};
    const clearArchive=()=>{if(archived&&dropBlankRecovery(archived))archived=null;};
    const recover=next=>{
      archived=keepBlankRecovery(archiveId,next);
      const scope=blankScope(archived),place=scope==='device'?'이 기기에 복구 글을 보관했습니다.':scope==='tab'?'이 탭에만 보관했습니다. 닫기 전에 복사하세요.':'메모리에만 보관했습니다. 새로고침하거나 닫기 전에 복사하세요.';
      message(`백지가 다른 화면에서 변경되었거나 저장하지 못했습니다. 현재 저장본은 덮어쓰지 않았습니다. ${place}`);renderRecoveries();
    };
    const persist=next=>{
      if(!live())return false;working=next;
      const raw=writeExact('blankDraft',primary,expected,next);
      if(raw===false){recover(next);return false;}
      expected=raw;clearArchive();message('');renderRecoveries();return true;
    };
    const clearPrimary=()=>{
      if(!live())return false;
      const raw=writeExact('blankDraft',primary,expected,null);if(raw===false)return false;
      expected=raw;clearArchive();return true;
    };
    function renderRecoveries(){
      if(!live())return;
      const box=$('#s2brecovery'),rows=blankRecoveryRows();box.hidden=!rows.length;
      box.innerHTML=rows.length?`<h3>저장하지 못한 백지</h3><p class="muted">현재 백지를 끝낸 뒤 복구 글을 이어서 쓸 수 있습니다. 다른 글과 자동으로 합치지 않습니다.</p>${rows.map((r,i)=>`<div class="card"><b>${esc(r.draft.subj||'기타')} · ${esc(r.draft.topic)}</b><p class="muted">${blankScope(r)==='device'?'이 기기에 보관':blankScope(r)==='tab'?'이 탭에만 보관 · 닫기 전 복사':'메모리에만 보관 · 새로고침 전 복사'}</p><textarea readonly rows="4" aria-label="복구 백지 글">${esc([`${r.draft.subj||'기타'} · ${r.draft.topic}`,r.draft.text,r.draft.stage==='check'?`검토 점수: ${scoreOf(r.draft)}%`:'',r.draft.miss?`빠뜨린 것: ${r.draft.miss}`:''].filter(Boolean).join('\n'))}</textarea><div class="row"><button class="btn" data-blank-copy="${i}">복사할 글 선택</button><button class="btn" data-blank-use="${i}">이 백지 이어 쓰기</button><button class="link" data-blank-drop="${i}">버리기</button></div></div>`).join('')}`:'';
      const exact=r=>live()&&JSON.stringify(blankRecoveryRows().find(x=>x.id===r?.id))===JSON.stringify(r);
      $$('[data-blank-copy]',box).forEach(b=>b.onclick=()=>{const r=rows[+b.dataset.blankCopy],t=b.closest('.card').querySelector('textarea');if(exact(r)){t.focus();t.select();}});
      $$('[data-blank-use]',box).forEach(b=>b.onclick=async()=>{
        const r=rows[+b.dataset.blankUse];let latest=primary();if(!exact(r))return toast('복구 글이 변경되었습니다. 다시 확인해 주세요.');
        if(!latest.ok||latest.value!==null)return toast('현재 저장된 백지를 먼저 끝내 주세요. 복구 글은 유지됩니다.');
        let draft={...r.draft},ledger=rawBlank();if(!ledger.ok)return toast('백지 기록 원본을 확인할 수 없습니다. 복구 글은 유지됩니다.');
        const matches=ledger.value.filter(x=>x&&String(x.id)===String(draft.id));
        if(matches.length&&!(matches.length===1&&draft.savedDay&&sameBlankRecord(matches[0],blankRecord(draft)))){
          if(!await ask('이전 백지는 이미 기록으로 저장되었습니다. 복구 글은 기존 기록을 바꾸지 않고 새 백지로 이어 쓰시겠습니까?','새 백지로 이어 쓰기'))return;
          if(!exact(r))return toast('복구 글이 변경되었습니다. 다시 확인해 주세요.');
          latest=primary();ledger=rawBlank();if(!latest.ok||latest.value!==null||!ledger.ok)return toast('다른 백지가 변경되었습니다. 복구 글은 유지됩니다.');
          let fresh=null;for(let i=0;i<8;i++){const id=newId();if(!ledger.value.some(x=>x&&String(x.id)===String(id))){fresh=id;break;}}if(!fresh)return toast('새 백지 번호를 만들지 못했습니다. 복구 글은 유지됩니다.');draft.id=fresh;delete draft.savedDay;
        }
        if(!writeExact('blankDraft',primary,latest.raw,draft))return toast('복구 글을 옮기지 못했습니다. 원본은 유지됩니다.');
        dropBlankRecovery(r);blankView();
      });
      $$('[data-blank-drop]',box).forEach(b=>b.onclick=async()=>{const r=rows[+b.dataset.blankDrop];if(exact(r)&&await ask('이 복구 백지만 버리시겠습니까?','버리기')&&exact(r)){if(!dropBlankRecovery(r))toast('복구 글을 지우지 못했습니다.');if(archived?.id===r.id)archived=null;renderRecoveries();}});
    }
    $('#s2brefresh').onclick=()=>{if(live())blankView();};renderRecoveries();if(!loaded.ok)message('현재 임시 백지 원본을 확인할 수 없습니다. 기존 원본을 덮어쓰지 않습니다.');
    const start=(subj,topic)=>{const d={id:newId(),subj,topic:topic.slice(0,60),t0:Date.now(),text:'',stage:'write'};if(persist(d))blankView();};
    const f=$('#s2bstart');
    if(f)f.onsubmit=e=>{e.preventDefault();const topic=f.elements.topic.value.trim();if(topic)start(f.elements.subj.value,topic);};
    const ta=$('#s2btext');
    if(ta){
      ta.oninput=()=>{if(!live())return;$('#s2bn').textContent=`${ta.value.length}/4000자`;persist({...working,text:ta.value.slice(0,4000)});};
      $('#s2bdone').onclick=()=>{if(!live())return;const next={...working,text:ta.value.slice(0,4000),stage:'check'};if(!next.text.trim())return toast('한 줄이라도 적어 주세요');if(persist(next))blankView();};
    }
    const cancel=$('#s2bcancel');if(cancel)cancel.onclick=async()=>{const raw=expected,shown=JSON.stringify(working);if(!await ask('이 백지를 그만두시겠습니까? 임시 내용은 지워지고 이미 저장한 기록은 유지됩니다.')||!live())return;if(raw!==expected||shown!==JSON.stringify(working))return toast('확인 중 백지가 변경되었습니다.');if(!clearPrimary()){recover(working);return;}blankView();};
    const sv=$('#s2bsave');
    if(sv){
      const checked=()=>({...working,stage:'check',miss:sv.elements.miss.value.slice(0,1000),score:clamp(sv.elements.score.value,0,100)});
      sv.oninput=()=>{if(!live())return;const next=checked();$('#s2bsc').textContent=next.score+'%';$('#s2mn').textContent=`${next.miss.length}/1000자`;persist(next);};
      sv.onsubmit=e=>{
        e.preventDefault();if(!live())return;
        const next={...checked(),savedDay:working.savedDay||today()};if(!persist(next))return;
        const rec=blankRecord(next),ledger=rawBlank();
        const matches=ledger.ok?ledger.value.filter(r=>r&&String(r.id)===String(rec.id)):[];
        if(!ledger.ok||matches.length>1||matches.length===1&&!sameBlankRecord(matches[0],rec)||matches.length===0&&!writeExact('blank',rawBlank,ledger.raw,[...ledger.value,rec]))return message('백지 기록을 저장하지 못했습니다. 작성한 글은 임시 저장본에 유지합니다. 다시 시도해 주세요.');
        if(!clearPrimary())return message('기록은 저장했습니다. 임시 백지를 정리하지 못했습니다. 다시 저장해도 같은 기록을 중복 추가하지 않습니다.');
        toast(rec.score<70?'저장했습니다. 다시 써 볼 주제에 넣어 둡니다.':'저장했습니다.');blankView();
      };
    }
    $$('[data-again]').forEach(b=>b.onclick=()=>{const latest=primary();if(!live()||!latest.ok||latest.value)return toast('쓰던 백지를 먼저 끝내 주세요');const x=blankLog().find(y=>y.id===b.dataset.again);if(x)start(x.subj,x.topic);});
    $$('[data-bdel]').forEach(b=>b.onclick=async()=>{const rows=shownLedger.ok?shownLedger.value.filter(x=>x&&String(x.id)===b.dataset.bdel):[];if(rows.length!==1||!await ask('이 백지 기록을 삭제하시겠습니까?')||!live())return;const cur=rawBlank(),matches=cur.ok?cur.value.filter(x=>x&&String(x.id)===b.dataset.bdel):[];if(matches.length!==1||JSON.stringify(matches[0])!==JSON.stringify(rows[0])||!writeExact('blank',rawBlank,cur.raw,cur.value.filter(x=>x!==matches[0])))return toast('기록이 변경되었거나 저장하지 못했습니다.');blankView();});
  }

  // ───────── 문제집 풀이 기록 ─────────
  const loadSets = () => {
    const d = store.get('psets', {});
    const sets = (isObj(d) && Array.isArray(d.sets) ? d.sets : []).filter(isObj).map(s => ({ id: s.id, subj: SUBS.includes(s.subj) ? s.subj : '기타', name: String(s.name || '문제집').slice(0, 40), total: clamp(s.total, 0, 9999),
      logs: (Array.isArray(s.logs) ? s.logs : []).filter(l => isObj(l) && isDay(l.d)).map(l => { const n = clamp(l.n, 0, 999); return { d: l.d, n, ok: clamp(l.ok, 0, n) }; }) }));
    if (fixIds(sets)) store.set('psets', { sets });
    return { sets };
  };
  const saveSets = d => store.set('psets', d);
  const sum = (logs, k) => logs.reduce((a, l) => a + l[k], 0);
  const rate = logs => { const n = sum(logs, 'n'); return n ? Math.round(sum(logs, 'ok') / n * 100) : null; };

  let undoAt = -Infinity; // 마지막 기록을 지운 때
  function setsView() {
    const d = loadSets(), wk = addDays(today(), -6);
    const wl = d.sets.flatMap(s => s.logs.filter(l => l.d >= wk));
    const todayN = sum(d.sets.flatMap(s => s.logs.filter(l => l.d === today())), 'n');
    app.innerHTML = head('문제집 풀이 기록') + `
    ${d.sets.some(s => s.logs.length) ? `<section class="grid4 ln-stats">
      <div class="card"><small>오늘 푼 문항</small><strong>${todayN}<em>문항</em></strong></div>
      <div class="card"><small>7일 동안</small><strong>${sum(wl, 'n')}<em>문항</em></strong></div>
      <div class="card"><small>7일 정답률</small><strong>${rate(wl) ?? '-'}<em>${rate(wl) == null ? '' : '%'}</em></strong></div>
      <div class="card"><small>문제집</small><strong>${d.sets.length}<em>권</em></strong></div>
    </section>` : ''}
    ${d.sets.length ? `<section class="card"><div class="ch"><h3>문제집</h3></div><ul class="s2-sets">${d.sets.map(s => {
      const solved = sum(s.logs, 'n'), r = rate(s.logs), last = s.logs.slice(-6), r3 = rate(s.logs.slice(-3));
      return `<li>
        <div class="s2-sh"><span class="ln-sub">${esc(s.subj)}</span><b>${esc(s.name)}</b><em>${s.total ? `${Math.min(solved, s.total)}/${s.total}문항` : `${solved}문항`}${r != null ? ` · 정답률 ${r}%` : ''}</em>
          ${s.total ? `<span class="ln-prog"><i style="width:${Math.min(100, Math.round(solved / s.total * 100))}%"></i></span>` : ''}</div>
        ${last.length ? `<div class="s2-bars" aria-label="최근 풀이 정답률">${last.map(l => { const p = l.n ? Math.round(l.ok / l.n * 100) : 0; return `<span title="${shortDay(l.d)} · ${l.ok}/${l.n}"><i style="height:${Math.max(4, p)}%"></i><small>${p}</small></span>`; }).join('')}</div>` : ''}
        ${r3 != null && r3 < 60 && s.logs.length >= 3 ? `<p class="s2-warn">최근 세 번 정답률이 ${r3}%입니다. 틀린 문항을 먼저 다시 푸세요.</p>` : ''}
        <form class="s2-log" data-log="${esc(s.id)}"><input name="n" type="number" min="1" max="999" inputmode="numeric" placeholder="푼 문항" aria-label="푼 문항" required><input name="ok" type="number" min="0" max="999" inputmode="numeric" placeholder="맞은 문항" aria-label="맞은 문항" required><button class="btn pri">기록</button></form>
        <div class="row ln-bact">${s.logs.length ? `<button class="btn" data-undo="${esc(s.id)}">마지막 기록 지우기</button>` : ''}<button class="btn" data-sdel="${esc(s.id)}">문제집 지우기</button></div>
      </li>`; }).join('')}</ul></section>` : ''}
    <section class="card"><div class="ch"><h3>문제집 더하기</h3></div>
      <form class="ln-form" id="s2sadd">
        <div class="row"><label><span>과목</span><select name="subj">${subOpts('수학')}</select></label>
        <label><span>이름</span><input name="name" maxlength="40" placeholder="예: 수학 기출 N제" required></label></div>
        <div class="row"><label><span>전체 문항 수 (선택)</span><input name="total" type="number" min="0" max="9999" inputmode="numeric" placeholder="예: 320"></label><button class="btn pri">더하기</button></div>
      </form></section>`;

    $('#s2sadd').onsubmit = e => { e.preventDefault(); const el = e.target.elements; const name = el.name.value.trim(); if (!name) return; const dd = loadSets(); dd.sets.push({ id: newId(), subj: el.subj.value, name: name.slice(0, 40), total: clamp(el.total.value, 0, 9999), logs: [] }); saveSets(dd); toast('문제집을 더했습니다.'); setsView(); };
    $$('[data-log]').forEach(f => f.onsubmit = e => {
      e.preventDefault(); const n = clamp(f.elements.n.value, 0, 999), ok = clamp(f.elements.ok.value, 0, 999);
      if (!n) return toast('푼 문항 수를 적어 주세요'); if (ok > n) return toast('맞은 문항이 푼 문항보다 많습니다.');
      const dd = loadSets(), s = dd.sets.find(x => x.id === f.dataset.log); if (!s) return;
      s.logs.push({ d: today(), n, ok }); s.logs = s.logs.slice(-300); saveSets(dd); toast(`${n}문항 중 ${ok}문항 정답 · ${Math.round(ok / n * 100)}%`); setsView();
    });
    $$('[data-undo]').forEach(b => b.onclick = e => {
      if (e.detail && performance.now() - undoAt < 400) return; // 두 번 누르면 기록이 두 개 지워져요
      const dd = loadSets(), s = dd.sets.find(x => x.id === b.dataset.undo); if (!s || !s.logs.length) return;
      const same = accountGuard(), log = s.logs.pop(), at = s.logs.length; saveSets(dd); setsView(); undoAt = performance.now();
      toast('마지막 기록을 지웠습니다.', 'undo', () => {
        const d2 = loadSets(), s2 = d2.sets.find(x => x.id === s.id), now = s2?.logs[at]; if (!same() || !s2) return;
        if (!now || now.d !== log.d || now.n !== log.n || now.ok !== log.ok) { s2.logs.splice(at, 0, log); saveSets(d2); } // 그사이 같은 기록을 다시 적었으면 또 넣지 않아요
        if (document.body.dataset.view === 'st-sets') setsView();
      });
    });
    $$('[data-sdel]').forEach(b => b.onclick = () => ask('이 문제집과 풀이 기록을 삭제하시겠습니까?').then(ok => { if (!ok) return; const dd = loadSets(); dd.sets = dd.sets.filter(x => x.id !== b.dataset.sdel); saveSets(dd); setsView(); }));
  }

  // ───────── 하루 돌아보기 ─────────
  const loadRef = () => { const v = store.get('reflect', {}); return isObj(v) ? v : {}; };
  // 최근 120일은 늘 남기고, 그 앞은 글이 아주 많지 않으면(30만 자) 400일까지 남겨요. 120일에서 자르면 이어 쓴 날수도 120에서 멈춰요
  const saveRef = r => {
    const out = {}; let left = 3e5;
    Object.keys(r).filter(isDay).sort().slice(-400).reverse().every((k, i) => { left -= JSON.stringify(r[k]).length; if (i >= 120 && left < 0) return false; out[k] = r[k]; return true; });
    store.set('reflect', out);
  };
  const refStreak = r => { let n = 0, d = today(); if (!r[d]) d = addDays(d, -1); while (isObj(r[d])) { n++; d = addDays(d, -1); } return n; };

  const REF = ['learn', 'stuck', 'next'], refText = v => JSON.stringify(REF.map(k => String(v?.[k] ?? '')));
  // 적던 글. 날이 바뀌었거나 다른 기기에서 오늘 글이 바뀌었으면 칸에 넣지 않고 old로 옮겨 따로 보여 줘요
  const refDraft = (saved, t) => {
    const v = store.get('reflectDraft', null); if (!isObj(v)) return { old: [] };
    const old = (Array.isArray(v.old) ? v.old : []).filter(x => isObj(x) && isDay(x.d));
    if (!isDay(v.d)) return { old };
    if (v.d === t && v.base === refText(saved)) return { ...v, old };
    if (REF.some(k => String(v[k] ?? '').trim())) old.push({ d: v.d, learn: v.learn, stuck: v.stuck, next: v.next });
    const next = { old: old.slice(-7) }; store.set('reflectDraft', next); return next;
  };
  // 두 글을 이어 붙여요. 한 칸이라도 600자를 넘으면 잘라 내지 않고 null
  const refJoin = (a, b) => {
    const out = {}; for (const k of REF) { const x = String(a?.[k] ?? '').trim(), y = String(b?.[k] ?? '').trim(); out[k] = !y || x.includes(y) ? x : x ? x + '\n' + y : y; }
    return REF.some(k => out[k].length > 600) ? null : out;
  };

  function reflectView() {
    const r = loadRef(), t = today(), cur = isObj(r[t]) ? r[t] : {};
    const draft = refDraft(cur, t), left = draft.old[0];
    const yk = Object.keys(r).filter(k => isDay(k) && k < t).sort().pop();
    const y = yk && isObj(r[yk]) && dayDiff(yk) >= -3 ? r[yk] : null;
    const carry = y && !y.moved ? lines(y.next) : [];
    const month = Object.keys(r).filter(k => k.slice(0, 7) === t.slice(0, 7)).length;
    const past = Object.keys(r).filter(k => isDay(k) && k < t).sort().reverse().slice(0, 14);
    app.innerHTML = head('하루 돌아보기') + `
    ${Object.keys(r).length ? `<section class="grid4 ln-stats">
      <div class="card"><small>연속 돌아본 날</small><strong>${refStreak(r)}<em>일</em></strong></div>
      <div class="card"><small>이번 달</small><strong>${month}<em>일</em></strong></div>
      <div class="card"><small>헷갈린 것 (7일)</small><strong>${Object.keys(r).filter(k => isDay(k) && k >= addDays(t, -6)).reduce((a, k) => a + lines(r[k]?.stuck).length, 0)}<em>개</em></strong></div>
      <div class="card"><small>오늘</small><strong>${r[t] ? '적음' : '아직'}<em></em></strong></div>
    </section>` : ''}
    ${carry.length ? `<section class="card"><div class="ch"><h3>${shortDay(yk)}에 적은 내일 할 것</h3></div>
      <ul class="s2-carry">${carry.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <button class="btn pri" id="s2carry">오늘 할 일에 넣기</button></section>` : ''}
    ${left ? `<section class="card" id="s2left"><div class="ch"><h3>${shortDay(left.d)}에 적다 만 글</h3></div>
      ${REF.map((k, i) => String(left[k] ?? '').trim() ? `<p><b>${['알게 된 것', '헷갈린 것', '다음 날 할 것'][i]}</b> ${esc(left[k]).replace(/\n/g, '<br>')}</p>` : '').join('')}
      <div class="row"><button class="btn" id="s2lkeep">${left.d === t ? '오늘 칸에 이어 붙이기' : `${shortDay(left.d)} 기록에 저장`}</button><button class="link danger" id="s2ldrop">버리기</button></div></section>` : ''}
    <section class="card"><div class="ch"><h3>오늘 (${shortDay(t)})</h3></div>
      <form class="ln-form" id="s2ref">
        <label><span>오늘 새로 알게 된 것</span><textarea name="learn" rows="3" maxlength="600" placeholder="예: 로그함수 그래프는 밑이 1보다 작으면 감소">${esc(cur.learn || '')}</textarea></label>
        <label><span>아직 헷갈리는 것</span><textarea name="stuck" rows="2" maxlength="600" placeholder="예: 조건부확률과 독립 구분">${esc(cur.stuck || '')}</textarea></label>
        <label><span>내일 할 것 <em class="muted">한 줄에 하나</em></span><textarea name="next" rows="3" maxlength="600" placeholder="예: 수학 기출 20문항&#10;영어 단어 50개">${esc(cur.next || '')}</textarea></label>
        <button class="btn pri big">${r[t] ? '고쳐 저장' : '저장'}</button>
      </form></section>
    ${past.length ? `<section class="card"><div class="ch"><h3>지난 돌아보기</h3></div><div class="s2-past">${past.map(k => { const x = isObj(r[k]) ? r[k] : {}; return `<details><summary>${shortDay(k)}${x.stuck ? ` · 헷갈림 ${lines(x.stuck).length}` : ''}</summary>
      ${x.learn ? `<p><b>알게 된 것</b> ${esc(x.learn).replace(/\n/g, '<br>')}</p>` : ''}${x.stuck ? `<p><b>헷갈린 것</b> ${esc(x.stuck).replace(/\n/g, '<br>')}</p>` : ''}${x.next ? `<p><b>다음 날 할 것</b> ${esc(x.next).replace(/\n/g, '<br>')}</p>` : ''}</details>`; }).join('')}</div></section>` : ''}`;

    // 저장 전에 다른 화면에 다녀와도 적던 글이 남게 기기에만 담아 둬요
    const rf = $('#s2ref'), oldNow = () => { const v = store.get('reflectDraft', null); return isObj(v) && Array.isArray(v.old) ? v.old : []; };
    const typed = () => Object.fromEntries(REF.map(k => [k, rf.elements[k].value]));
    if (draft.d) REF.forEach(k => { rf.elements[k].value = String(draft[k] ?? ''); });
    rf.oninput = () => store.set('reflectDraft', { d: t, ...typed(), base: refText(cur), old: oldNow() });
    if (left) {
      const done = () => { const v = store.get('reflectDraft', null); store.set('reflectDraft', { ...(isObj(v) ? v : {}), old: oldNow().slice(1) }); reflectView(); };
      $('#s2lkeep').onclick = () => {
        const rr = loadRef(), v = refJoin(left.d === t ? typed() : rr[left.d], left);
        if (!v) return toast('한 칸이 600자를 넘어 합칠 수 없습니다. 필요한 부분만 옮겨 적어 주세요');
        if (left.d === t) { REF.forEach(k => { rf.elements[k].value = v[k]; }); rf.oninput(); }
        else { rr[left.d] = { ...(isObj(rr[left.d]) ? rr[left.d] : {}), ...v }; saveRef(rr); toast(`${shortDay(left.d)} 기록에 저장했습니다`); }
        done();
      };
      $('#s2ldrop').onclick = async () => { if (await ask('적다 만 글을 버리시겠습니까?', '버리기')) done(); };
    }
    rf.onsubmit = e => {
      e.preventDefault(); const el = e.target.elements;
      const v = { learn: el.learn.value.trim().slice(0, 600), stuck: el.stuck.value.trim().slice(0, 600), next: el.next.value.trim().slice(0, 600) };
      if (!v.learn && !v.stuck && !v.next) return toast('한 칸이라도 적어 주세요');
      const rr = loadRef(); rr[t] = { ...(isObj(rr[t]) ? rr[t] : {}), ...v }; saveRef(rr); store.set('reflectDraft', oldNow().length ? { old: oldNow() } : null); toast('오늘 돌아보기를 저장했습니다.'); reflectView();
    };
    const cb = $('#s2carry');
    if (cb) cb.onclick = () => {
      const have = new Set(todayTodos().map(x => x.t));
      const add = carry.filter(x => !have.has(x.slice(0, 60))).map(x => ({ t: x.slice(0, 60), done: false }));
      setTodayTodos([...todayTodos(), ...add]);
      const rr = loadRef(); if (isObj(rr[yk])) { rr[yk].moved = true; saveRef(rr); }
      toast(add.length ? `오늘 할 일에 ${add.length}개 넣었습니다.` : '이미 오늘 할 일에 있습니다.'); reflectView();
    };
  }

  api.addView('st-blank', blankView, 'study');
  api.addView('st-sets', setsView, 'study');
  api.addView('st-reflect', reflectView, 'study');
  api.addTool({ id: 'st-blank', view: 'st-blank', group: 'study', icon: 's2-blank', title: '백지 복습', sub: '교재를 덮고 써 본 뒤 빠뜨린 것 채우기' });
  api.addTool({ id: 'st-sets', view: 'st-sets', group: 'study', icon: 's2-sets', title: '문제집 풀이 기록', sub: '문제집별 푼 문항, 진도, 정답률 흐름' });
  api.addTool({ id: 'st-reflect', view: 'st-reflect', group: 'study', icon: 's2-note', title: '하루 돌아보기', sub: '알게 된 것, 헷갈린 것, 내일 할 것' });
}
