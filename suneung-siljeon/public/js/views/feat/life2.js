import {hasVerifiedScore,invalidRecordScoreCount,recordCountEvidence} from '../../lib/exam-record.js';
import { validBackupEntry } from '../../lib/backup-data.js';
import { accountGuard } from '../../lib/account-task.js';
import {recordWrongNumbers} from '../../lib/note-record.js';
import { csvText } from '../../core/csv.js';
// 수능실전 기능 모듈: life 두 번째 묶음 (마음·생활). 아이콘은 life.js에서 등록해요.
// 한 줄 다짐·회고, 성장 카드, 데이터 관리
export function register(api) {
  const { store, app, $, $$, esc, head, toast, ask, recs, goalsData, today, ymd, shortDay, longDay, dayText, addDays, dayDiff, hm, num, isObj, isDay, revive } = api;

  const V = (name, fn, ic, title, sub) => {
    api.addView(name, fn, 'home');
    api.addTool({ id: name, view: name, group: 'life', icon: ic, title, sub });
  };
  V('lf-diary', diaryView, 'lf-book', '한 줄 다짐·회고', '하루 한 줄, 지난달·작년의 나와 비교');
  V('lf-share', shareView, 'lf-share', '성장 카드', '점수 변화·공부 시간을 이미지로 저장');
  V('lf-backup', backupView, 'lf-db', '데이터 관리', '백업·복원, 시험 기록 CSV 내보내기');

  // ───────── 공통 도우미 ─────────
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const lastDays = n => { const t = today(); return Array.from({ length: n }, (_, i) => addDays(t, i - n + 1)); };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const wd = d => { const [y, m, dd] = d.split('-').map(Number); return WD[new Date(y, m - 1, dd).getDay()]; };
  const r1 = x => Math.round(x * 10) / 10;
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const shiftMonth = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(y, m - 1 + n, 1); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return ymd(new Date(t.getFullYear(), t.getMonth(), Math.min(dd, last))); };
  const empty = text => `<div class="empty lf-empty"><p>${text}</p></div>`;
  const dayTitle = d => d === today() ? '오늘' : `${dayText(d)} (${wd(d)})`;

  // ───────── 4. 한 줄 다짐·회고 ─────────
  const diaryData = () => { const o = obj('lf.diary'); const r = {}; Object.keys(o).forEach(k => { if (isDay(k) && isObj(o[k]) && (o[k].p || o[k].r)) r[k] = { p: String(o[k].p || ''), r: String(o[k].r || '') }; }); return r; };
  // 원문에서 찾은 뒤 조각마다 esc해요. esc한 글에서 찾으면 &#39; 같은 글자 안쪽이 갈라져요
  const hl = (s, q) => {
    if (!q) return esc(s); let out = '', i = 0;
    for (const m of String(s).matchAll(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'))) { out += `${esc(s.slice(i, m.index))}<mark>${esc(m[0])}</mark>`; i = m.index + m[0].length; }
    return out + esc(s.slice(i));
  };
  const dState = { q: '', n: 20 };
  // Each writer has its own local-only key (Draft suffix excludes sync and
  // backup). A reopened form can read another writer's draft but forks on edit.
  const draftPrefix='md.diary.',draftSuffix='Draft',draftMemory=new Map(),draftSelected=new Map();
  for(const event of ['md-user','md-wipe'])globalThis.addEventListener?.(event,()=>{draftMemory.clear();draftSelected.clear();});
  const draftKey=day=>draftPrefix+day+'.'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))+draftSuffix;
  const draftText=d=>JSON.stringify([String(d?.p??''),String(d?.r??'')]);
  const draftHasText=d=>isObj(d)&&[d.p,d.r].some(v=>typeof v==='string'&&v.trim());
  const draftRaw=key=>localStorage.getItem(key);
  const draftRows=owner=>{
    const rows=[];
    try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(draftPrefix)||!key.endsWith(draftSuffix))continue;
      try{const raw=draftRaw(key),d=JSON.parse(raw);if(isObj(d)&&d.v===1&&d.owner===owner&&isDay(d.day)&&typeof d.p==='string'&&typeof d.r==='string')rows.push({key,raw,d});}catch{}
    }}catch{}
    for(const [key,row] of draftMemory)if(row.d.owner===owner){const i=rows.findIndex(x=>x.key===key);if(i>=0)rows.splice(i,1);rows.push(row);}
    return rows.sort((a,b)=>(b.d.at||0)-(a.d.at||0)||a.key.localeCompare(b.key));
  };
  const putDraftRow=(key,d,expected)=>{
    const raw=JSON.stringify(d);
    try{if(draftRaw(key)!==expected)return null;localStorage.setItem(key,raw);if(draftRaw(key)!==raw)return null;draftMemory.delete(key);return {key,raw,d,owned:true};}
    catch{return null;}
  };
  const removeDraftRow=row=>{
    try{if(draftRaw(row.key)!==row.raw||draftMemory.has(row.key)&&draftMemory.get(row.key).d!==row.d)return false;if(row.raw!==null)localStorage.removeItem(row.key);if(draftRaw(row.key)!==null)return false;draftMemory.delete(row.key);return true;}catch{return false;}
  };
  // Legacy date slots may contain both an edited and a stale recovery text.
  // Do not delete the old source until each independent copy is durable.
  const migrateDiaryDrafts=owner=>{
    try{
      const key='md.diaryDraft',raw=localStorage.getItem(key),legacy=raw===null?{}:JSON.parse(raw);
      if(!isObj(legacy))return false;
      const next={...legacy};let complete=true;
      for(const [day,d] of Object.entries(legacy)){
        const part=(x,keys)=>isObj(x)&&Object.keys(x).every(k=>keys.includes(k))&&[x.p,x.r].every(v=>v==null||typeof v==='string');
        if(!isDay(day)||!part(d,['p','r','base','was'])||d.base!=null&&typeof d.base!=='string'||d.was!=null&&!part(d.was,['p','r'])){complete=false;continue;}
        const entries=[...(draftHasText(d)?[{p:d.p,r:d.r,base:typeof d.base==='string'?d.base:null}]:[]),...(draftHasText(d.was)?[{p:d.was.p,r:d.was.r,base:null}]:[])];
        let copied=true;
        for(const e of entries){
          const body={v:1,owner,day,p:String(e.p??''),r:String(e.r??''),base:e.base,at:Date.now()};
          const existing=draftRows(owner).find(row=>row.raw!==null&&!draftMemory.has(row.key)&&row.d.day===day&&row.d.base===body.base&&draftText(row.d)===draftText(body));
          if(!existing&&!putDraftRow(draftKey(day),body,null)){copied=false;break;}
        }
        if(copied)delete next[day];else complete=false;
      }
      if(raw!==null&&Object.keys(next).length!==Object.keys(legacy).length&&localStorage.getItem(key)===raw)localStorage.setItem(key,JSON.stringify(next));
      return complete;
    }catch{return false;}
  };

  function diaryView(arg) {
    const data = diaryData();
    const day = isDay(arg) && dayDiff(arg) <= 0 ? arg : today();
    const cur = data[day] || {};
    const back = [['지난주', addDays(day, -7)], ['지난달', shiftMonth(day, -1)], ['작년', shiftMonth(day, -12)]].filter(([, d]) => data[d]);
    let streak = 0; for (let d = data[today()] ? today() : addDays(today(), -1); data[d]; d = addDays(d, -1)) streak++;
    const count = Object.keys(data).length;
    app.innerHTML = head('한 줄 다짐·회고', 'tools') + `
      <section class="card lf-form">
        <div class="ch"><h3>${dayTitle(day)}의 한 줄</h3><input type="date" id="lfdDay" class="lf-date" value="${day}" max="${today()}" aria-label="날짜"></div>
        <label class="lf-field"><span>다짐 · 오늘 꼭 할 한 가지</span><input id="lfdP" maxlength="100" value="${esc(cur.p || '')}" placeholder="예: 수학 21번 유형 3문제는 끝까지 풀기"></label>
        <label class="lf-field"><span>회고 · 오늘 하루 돌아보기</span><input id="lfdR" maxlength="100" value="${esc(cur.r || '')}" placeholder="예: 시간 배분은 좋았고, 계산 실수가 두 번 있었습니다."></label>
        <div class="lf-actions">${data[day] ? '<button class="btn" id="lfdDel">지우기</button>' : ''}<button class="btn pri" id="lfdSave">저장하기</button></div>
        ${streak > 1 ? `<p class="muted lf-small">${streak}일째 이어서 쓰고 있습니다.</p>` : ''}
      </section>
      ${back.length ? `<section class="card"><div class="ch"><h3>그때의 나</h3></div><div class="lf-back">${back.map(([l, d]) => `<button class="lf-li" data-dday="${d}"><b>${l} · ${dayText(d)}</b>${data[d].p ? `<span>다짐: ${esc(data[d].p)}</span>` : ''}${data[d].r ? `<span>회고: ${esc(data[d].r)}</span>` : ''}</button>`).join('')}</div></section>` : ''}
      <section class="card">
        <div class="ch"><h3>지난 기록 <span class="lf-count">${count}개</span></h3></div>
        ${count ? `<input type="search" id="lfdQ" value="${esc(dState.q)}" placeholder="검색 (예: 수학, 실수)" aria-label="지난 기록 검색"><div id="lfdList" class="lf-dlist"></div>`
        : empty('한 달 뒤 같은 날짜에 이 글이 다시 나옵니다.')}
      </section>`;
    // The saved diary remains separate from independent local drafts.
    const base=JSON.stringify([cur.p||'',cur.r||'']),form=$('.lf-form'),owner=accountGuard();
    let ownerTag;try{ownerTag=localStorage.getItem('md.owner');}catch{ownerTag=undefined;}
    const live=()=>{try{return form.isConnected&&owner()&&ownerTag!==undefined&&localStorage.getItem('md.owner')===ownerTag;}catch{return false;}};
    const value=()=>[$('#lfdP').value,$('#lfdR').value],savedBase=()=>{const d=diaryData()[day]||{};return JSON.stringify([d.p||'',d.r||'']);};
    const writable=()=>{try{const disk=localStorage.getItem('md.lf.diary');if(disk!==null&&!isObj(JSON.parse(disk)))return false;const snap=store.snapshot(k=>k==='md.lf.diary');return !Object.hasOwn(snap,'md.lf.diary')||isObj(JSON.parse(snap['md.lf.diary']));}catch{return false;}};
    const selectedKey=JSON.stringify([ownerTag,day]),migrated=live()&&migrateDiaryDrafts(ownerTag);
    let selected=null,storageWarned=false;
    const forDay=()=>live()?draftRows(ownerTag).filter(row=>row.d.day===day):[];
    const choose=row=>{
      selected=row;$('#lfdP').value=row.d.p;$('#lfdR').value=row.d.r;
      draftSelected.set(selectedKey,row);
    };
    const kept=draftSelected.get(selectedKey),sameBase=forDay().filter(row=>row.d.base===base);
    if(kept&&kept.d.base===base&&forDay().some(row=>row.key===kept.key&&draftText(row.d)===draftText(kept.d)&&row.raw===kept.raw))choose(kept);
    else if(sameBase.length===1&&forDay().length===1)choose({...sameBase[0],owned:false});
    else draftSelected.delete(selectedKey);
    form.insertAdjacentHTML('beforeend','<div id="lfdRecovery"></div><p id="lfdDraftStatus" class="muted lf-small" role="status"></p>');
    const warnDraft=()=>{$('#lfdDraftStatus').textContent='이 글을 기기에 임시 저장하지 못했습니다. 탭을 닫지 말고 저장 공간을 확인해 주세요.';if(!storageWarned){storageWarned=true;toast('임시 글을 기기에 저장하지 못했습니다. 탭을 닫지 마세요.');}};
    const exact=row=>{try{return live()&&draftRaw(row.key)===row.raw&&(!draftMemory.has(row.key)||draftMemory.get(row.key).d===row.d);}catch{return false;}};
    const keep=()=>{
      if(!live())return;
      const [p,r]=value(),body={v:1,owner:ownerTag,day,p,r,base,at:Date.now()};
      // Another tab may have saved/discarded the formerly selected snapshot.
      // Never write to a key owned by another page or changed elsewhere.
      const old=selected,ours=old?.owned&&exact(old),key=ours?old.key:draftKey(day),expected=ours?old.raw:null;
      const saved=putDraftRow(key,body,expected);
      selected=saved||{key,raw:expected,d:body,owned:true};
      if(!saved){draftMemory.set(key,selected);warnDraft();}else{$('#lfdDraftStatus').textContent='';storageWarned=false;}
      draftSelected.set(selectedKey,selected);
      if(!old||old.key!==selected.key)renderDrafts();
    };
    const dropDraft=()=>{
      if(!live()||!selected)return false;
      const row=selected;
      if(draftText(row.d)!==JSON.stringify(value()))return false;
      if(!removeDraftRow(row)){toast('다른 화면에서 임시 글이 바뀌었습니다. 원본을 남겨 두었습니다.');return false;}
      draftSelected.delete(selectedKey);selected=null;return true;
    };
    const renderDrafts=()=>{
      if(!live())return;
      const box=$('#lfdRecovery'),others=forDay().filter(row=>row.key!==selected?.key&&draftHasText(row.d));
      const other=draftRows(ownerTag).filter(row=>row.d.day!==day&&dayDiff(row.d.day)<=0&&draftHasText(row.d)).map(row=>row.d.day).sort().pop();
      box.innerHTML=(others.length?`<div id="lfdWas"><p class="muted lf-small">적다 만 다른 글 ${others.length}개가 있습니다. 선택해 이어 쓰거나 따로 버릴 수 있습니다.</p>${others.map((row,i)=>`<div><p class="muted lf-small">${draftMemory.has(row.key)?'이 탭에서만 보관 중 · ':''}${esc([row.d.p,row.d.r].filter(Boolean).join(' / '))}</p><div class="lf-actions"><button class="btn" data-diary-drop="${i}" ${i===0?'id="lfdWdrop"':''}>버리기</button><button class="btn" data-diary-use="${i}" ${i===0?'id="lfdWuse"':''}>이 글로 바꾸기</button></div></div>`).join('')}</div>`:'')+(other?`<button class="link" id="lfdOther">${dayText(other)}에 적다 만 글이 있습니다</button>`:'')+'<button class="link" id="lfdRefresh">적다 만 글 새로 확인</button>';
      $$('[data-diary-use]',box).forEach(b=>b.onclick=()=>{const row=others[+b.dataset.diaryUse];if(!row||!exact(row))return toast('임시 글이 바뀌었습니다. 새로 확인해 주세요.');choose({...row,owned:false});if(draftMemory.has(row.key))warnDraft();else if(migrated)$('#lfdDraftStatus').textContent='';renderDrafts();$('#lfdP').focus();});
      $$('[data-diary-drop]',box).forEach(b=>b.onclick=async()=>{const row=others[+b.dataset.diaryDrop];if(!row||!await ask('이 적다 만 글만 버리시겠습니까?','버리기')||!live())return;if(!exact(row)||!removeDraftRow(row))toast('임시 글이 바뀌어 버리지 않았습니다.');renderDrafts();});
      $('#lfdRefresh').onclick=renderDrafts;
      if($('#lfdOther'))$('#lfdOther').onclick=()=>open(other);
    };
    $$('#lfdP, #lfdR').forEach(x=>{x.oninput=keep;});
    // Switch dates only after an explicit decision about this selected draft.
    const open=async d=>{
      if(!live())return;
      const original=selected,typed=JSON.stringify(value());
      if((selected||$$('#lfdP, #lfdR').some(x=>x.value!==x.defaultValue))&&!await ask('지금 선택한 저장하지 않은 글을 버리고 넘어가시겠습니까?','버리기')){const i=$('#lfdDay');if(live()&&i)i.value=day;return;}
      if(!live())return;
      if(original!==selected||typed!==JSON.stringify(value())){const i=$('#lfdDay');if(i)i.value=day;return toast('확인하는 동안 임시 글이 바뀌어 버리지 않았습니다.');}
      if(selected&&!dropDraft()){const i=$('#lfdDay');if(i)i.value=day;return;}
      diaryView(d);window.scrollTo({top:0});
    };
    renderDrafts();
    if(!migrated)$('#lfdDraftStatus').textContent='이전 임시 글 원본을 확인하거나 옮기지 못했습니다. 원본은 유지합니다. 저장 공간을 확인해 주세요.';
    if(selected&&draftMemory.has(selected.key))warnDraft();
    const list = () => {
      const box = $('#lfdList'); if (!box) return;
      const q = dState.q.trim(), ql = q.toLowerCase();
      const keys = Object.keys(data).sort().reverse().filter(d => !q || data[d].p.toLowerCase().includes(ql) || data[d].r.toLowerCase().includes(ql));
      box.innerHTML = keys.length ? `<ul class="lf-list">${keys.slice(0, dState.n).map(d => `<li><button class="lf-li" data-dday="${d}"><b>${dayText(d)} ${wd(d)}</b>${data[d].p ? `<span>다짐: ${hl(data[d].p, q)}</span>` : ''}${data[d].r ? `<span>회고: ${hl(data[d].r, q)}</span>` : ''}</button></li>`).join('')}</ul>
        ${keys.length > dState.n ? '<button class="btn lf-more" id="lfdMore">더 보기</button>' : ''}` : `<p class="muted">'${esc(q)}'가 들어간 기록이 없습니다.</p>`;
      $$('[data-dday]', box).forEach(b => b.onclick = () => open(b.dataset.dday));
      const more = $('#lfdMore'); if (more) more.onclick = () => { dState.n += 30; list(); };
    };
    list();
    $('#lfdDay').onchange = e => { if (isDay(e.target.value)) open(e.target.value); };
    let editing=false;
    const failed=()=>toast('다짐·회고를 저장하지 못했습니다. 입력한 글을 유지합니다. 저장 공간 또는 데이터 상태를 확인해 주세요.');
    $('#lfdSave').onclick = async () => {
      if(editing||!live())return;
      editing=true;
      try{
        const original=value(),p=original[0].trim().slice(0,100),r=original[1].trim().slice(0,100);
        if(!p&&!r)return toast('다짐이나 회고 중 하나는 적어 주세요');
        const shown=savedBase(),desired=JSON.stringify([p,r]);
        if(shown!==base&&shown!==desired){
          if(!selected||draftText(selected.d)!==JSON.stringify(original)||!exact(selected))keep(); // retain this editor independently
          if(!await ask('다른 화면에서 오늘 글이 바뀌었습니다. 이 화면의 다짐·회고로 바꾸시겠습니까?','바꾸기'))return;
        }
        if(!live())return;
        if(savedBase()!==shown||JSON.stringify(value())!==JSON.stringify(original))return toast('확인하는 동안 글이 바뀌었습니다. 작성한 글은 남아 있으니 다시 확인해 주세요.');
        const all={...obj('lf.diary'),[day]:{p,r,at:Date.now()}};
        if(!writable()||!store.set('lf.diary',all,{durable:true}))return failed();
        dropDraft();toast('저장했습니다.');diaryView(day);
      }finally{editing=false;}
    };
    ['#lfdP', '#lfdR'].forEach(s => $(s).onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('#lfdSave').click(); });
    const del = $('#lfdDel');
    if(del)del.onclick=async()=>{
      if(editing||!live())return;
      editing=true;
      try{
        const seen=savedBase();if(seen!==base)return toast('다른 화면에서 글이 바뀌었습니다. 기록을 다시 열어 주세요.');
        if(!await ask(`${dayText(day)}의 글을 삭제하시겠습니까?`,'지우기')||!live())return;
        if(savedBase()!==seen)return toast('다른 화면에서 글이 바뀌어 삭제하지 않았습니다.');
        const all={...obj('lf.diary')};delete all[day];
        if(!writable()||!store.set('lf.diary',all,{durable:true}))return failed();
        diaryView(day); // committed-entry deletion does not discard independent drafts
      }finally{editing=false;}
    };
    const qi = $('#lfdQ'); if (qi) qi.oninput = () => { dState.q = qi.value; dState.n = 20; list(); };
    $$('.lf-back [data-dday]').forEach(b => b.onclick = () => open(b.dataset.dday));
  }

  // ───────── 5. 성장 카드 ─────────
  function streakDays(R) {
    // 공부 시간은 홈과 같은 기준(공부 탭 + 뽀모도로 + 도는 타이머)
    const set = new Set(Object.entries(api.dayTotals(3650)).filter(([, s]) => s > 0).map(([d]) => d)); R.forEach(r=>{if(isDay(r.date)&&r.date<=today())set.add(r.date);});
    let d=today();const coverage=api.studyCoverage?.(addDays(d,-3649),d);
    if(!set.has(d)){if(coverage?.unknown(d))return null;d=addDays(d,-1);}
    let n=0;while(set.has(d)){n++;d=addDays(d,-1);}
    // Known active days prove continuity; an uncertain gap does not prove
    // that the streak ended there.
    return coverage?.unknown(d)?null:n;
  }
  const cardRecords=()=>recs().filter(hasVerifiedScore).sort((a,b)=>a.date.localeCompare(b.date));
  function studyCardSnapshot(R){
    const days=lastDays(7),sb=api.dayTotals(7),raw=days.map(d=>num(sb[d])),coverage=api.studyCoverage?.(days[0],days.at(-1));
    return {days,secs:raw.map(s=>Math.round(s/60)*60),total:Math.round(raw.reduce((a,b)=>a+b,0)/60)*60,
      unknown:days.filter(d=>coverage?.unknown(d)),streak:streakDays(R)};
  }
  function shareView() {
    const owner=accountGuard(),day=today(),R=cardRecords(),recordsSnapshot=JSON.stringify(R);
    const subs = [...new Set(R.map(r => r.subject).filter(Boolean))];
    const saved = obj('lf.share');
    const cfg = { name: String(saved.name || '').slice(0, 12), showName: !!saved.showName, theme: saved.theme === 'dark' ? 'dark' : 'light', subj: String(saved.subj || ''), dday: !!saved.dday };
    if (!subs.includes(cfg.subj)) cfg.subj = R.length ? R[R.length - 1].subject : '';
    const G = goalsData(),goalSnapshot=JSON.stringify(G?.dday); const hasD = isObj(G?.dday) && isDay(G.dday.date) && dayDiff(G.dday.date) >= 0;
    const canShare = typeof navigator.share === 'function';
    app.innerHTML = head('성장 카드', 'tools') + `
      <div class="lf-sharegrid">
      <section class="card lf-sharewrap">
        <canvas id="lfCv" width="1080" height="1080" class="lf-canvas" role="img" aria-label="성장 카드 미리보기"></canvas>
      </section>
      <section class="card lf-form">
        <div class="ch"><h3>카드에 담을 것</h3></div>
        ${subs.length ? `<label class="lf-field"><span>점수 변화를 보여 줄 과목</span><select id="lfcSub">${subs.map(s => `<option value="${esc(s)}" ${s === cfg.subj ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : '<p class="muted">시험 기록이 생기면 점수 변화도 카드에 담을 수 있습니다. 지금은 공부 시간과 연속일만 보입니다.</p>'}
        <div class="seg" role="tablist" aria-label="카드 색">${[['light', '밝게'], ['dark', '어둡게']].map(([k, l]) => `<button role="tab" aria-selected="${cfg.theme === k}" class="${cfg.theme === k ? 'on' : ''}" data-theme="${k}">${l}</button>`).join('')}</div>
        <label class="lf-check"><input type="checkbox" id="lfcShow" ${cfg.showName ? 'checked' : ''}><span>이름(별명) 넣기</span></label>
        <input id="lfcName" maxlength="12" value="${esc(cfg.name)}" placeholder="별명 추천 (실명은 피해 주세요)" aria-label="카드에 넣을 별명" ${cfg.showName ? '' : 'hidden'}>
        ${hasD ? `<label class="lf-check"><input type="checkbox" id="lfcD" ${cfg.dday ? 'checked' : ''}><span>D-day 넣기 (${esc(G.dday.label || '목표일')})</span></label>` : ''}
        <p class="muted lf-small">카드는 이 기기 안에서만 만들어집니다. 이름을 켜지 않으면 개인정보는 들어가지 않습니다.</p>
        <div class="lf-actions"><button class="btn" id="lfcSave">PNG 저장</button>${canShare ? '<button class="btn pri" id="lfcShare">공유하기</button>' : ''}</div>
      </section>
      </div>`;
    const cv = $('#lfCv'),current=()=>owner()&&cv.isConnected&&document.body.dataset.view==='lf-share';
    let revision=0,drawn=false,studySnapshot=null;
    const fresh=()=>current()&&today()===day&&JSON.stringify(cardRecords())===recordsSnapshot&&JSON.stringify(goalsData()?.dday)===goalSnapshot&&JSON.stringify(studyCardSnapshot(R))===studySnapshot;
    const read = () => {
      const c = { ...cfg, subj: $('#lfcSub')?.value || cfg.subj, showName: $('#lfcShow').checked, name: $('#lfcName').value.trim().slice(0, 12), dday: !!$('#lfcD')?.checked };
      store.set('lf.share', c); return c;
    };
    const draw = () => {if(!current())return;revision++;drawn=false;try{const evidence=studyCardSnapshot(R);studySnapshot=JSON.stringify(evidence);drawn=drawCard(cv,read(),R,hasD?G.dday:null,evidence)===true;}catch(e){console.warn('lf-share',e);}};
    const sub = $('#lfcSub'); if (sub) sub.onchange = draw;
    $('#lfcShow').onchange = () => { $('#lfcName').hidden = !$('#lfcShow').checked; draw(); };
    $('#lfcName').oninput = draw;
    const dd = $('#lfcD'); if (dd) dd.onchange = draw;
    $$('[data-theme]').forEach(b => b.onclick = () => { cfg.theme = b.dataset.theme; $$('[data-theme]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); draw(); });
    const blob = () => new Promise(res => { try { cv.toBlob(res, 'image/png'); } catch { res(null); } });
    const fname = () => `suneungsiljeon-${today()}.png`;
    const prepared=async()=>{
      if(!fresh()){if(current()){shareView();toast('공부·시험 기록 또는 날짜가 바뀌었습니다. 새 카드를 확인해 주세요.');}return null;}
      if(!drawn){toast('이미지를 만들지 못했습니다.');return null;}
      const rev=revision,b=await blob();
      if(!current())return null;
      if(!fresh()||rev!==revision){if(!fresh())shareView();toast('카드가 바뀌었습니다. 확인한 뒤 다시 눌러 주세요.');return null;}
      if(!b){toast('이미지를 만들지 못했습니다.');return null;}return b;
    };
    $('#lfcSave').onclick = async () => { const b=await prepared();if(!b)return; download(b, fname()); toast('이미지를 저장했습니다.'); };
    const sh = $('#lfcShare');
    if (sh) sh.onclick = async () => {
      const b=await prepared();if(!b)return;
      const file = new File([b], fname(), { type: 'image/png' });
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: '수능실전 성장 카드' });
        else { download(b, fname()); toast('이 기기에서는 바로 공유할 수 없어 저장했습니다.'); }
      } catch (e) { if (e?.name !== 'AbortError') toast('공유하지 못했습니다.'); }
    };
    draw();
    document.fonts?.ready?.then(() => { if (document.body.contains(cv)) draw(); });
  }

  function drawCard(cv, cfg, R, dday,evidence) {
    const x = cv.getContext('2d'); if (!x) return;
    const C = cfg.theme === 'dark'
      ? { bg: '#0d111c', card: '#161c2b', ink: '#eef1f7', ink2: '#a6aec0', line: '#262e42', acc: '#ff8a5c', ok: '#3ccb8f', soft: '#1d2436' }
      : { bg: '#f5f6fa', card: '#ffffff', ink: '#121a2e', ink2: '#5b6478', line: '#e6e8ef', acc: '#e0582b', ok: '#137a50', soft: '#eef0f6' };
    const F = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const font = (w, s) => { x.font = `${w} ${s}px ${F}`; };
    const rr = (X, Y, W, H, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); };
    const text = (s, X, Y, col, align = 'left') => { x.fillStyle = col; x.textAlign = align; x.fillText(s, X, Y); x.textAlign = 'left'; };
    x.textBaseline = 'alphabetic';
    x.fillStyle = C.bg; x.fillRect(0, 0, 1080, 1080);
    // 머리
    x.fillStyle = C.acc; rr(80, 86, 12, 52, 6); x.fill();
    font(800, 54); text('수능실전 성장 기록', 116, 132, C.ink);
    font(600, 30); text(`${longDay(today())} 기준${cfg.showName && cfg.name ? ' · ' + cfg.name : ''}`, 116, 182, C.ink2);
    if (cfg.dday && dday) { const n = dayDiff(dday.date); font(800, 46); text(n === 0 ? 'D-DAY' : `D-${n}`, 1000, 132, C.acc, 'right'); }
    // 점수 변화
    const list = R.filter(r => r.subject === cfg.subj && r.max > 0).slice(-6);
    x.fillStyle = C.card; rr(80, 230, 920, 420, 32); x.fill();
    font(700, 30); text(list.length ? `${cfg.subj} 최근 ${list.length}회` : '점수 변화', 128, 292, C.ink2);
    if (list.length) {
      const pcts = list.map(r => Math.round(r.score / r.max * 100));
      const first = list[0], last = list[list.length - 1];
      const diff = pcts[pcts.length - 1] - pcts[0];
      font(800, 88); text(String(last.score), 128, 392, C.ink);
      const w = x.measureText(String(last.score)).width;
      font(700, 34); text(`/ ${last.max}점`, 142 + w, 392, C.ink2);
      if (list.length > 1) {
        font(600, 26); text(`첫 기록 ${first.score}점보다`, 952, 292, C.ink2, 'right');
        font(800, 44); text(diff === 0 ? '그대로' : `${diff > 0 ? '+' : ''}${diff}%p`, 952, 392, diff >= 0 ? C.ok : C.acc, 'right');
      }
      const X0 = 150, X1 = 930, Y0 = 590, Y1 = 440;
      const lo = Math.max(0, Math.min(...pcts) - 10), hi = Math.min(100, Math.max(...pcts) + 10);
      const px = i => list.length === 1 ? (X0 + X1) / 2 : X0 + (X1 - X0) * i / (list.length - 1);
      const py = v => Y0 - (Y0 - Y1) * ((v - lo) / Math.max(1, hi - lo));
      x.strokeStyle = C.line; x.lineWidth = 2; x.beginPath(); x.moveTo(128, Y0 + 2); x.lineTo(952, Y0 + 2); x.stroke();
      x.strokeStyle = C.acc; x.lineWidth = 6; x.lineJoin = 'round'; x.lineCap = 'round'; x.beginPath(); pcts.forEach((v, i) => i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))); x.stroke();
      pcts.forEach((v, i) => { x.fillStyle = C.card; x.beginPath(); x.arc(px(i), py(v), 11, 0, Math.PI * 2); x.fill(); x.strokeStyle = C.acc; x.lineWidth = 5; x.stroke(); });
      font(600, 22); list.forEach((r, i) => text(shortDay(r.date), px(i), Y0 + 38, C.ink2, 'center'));
    } else {
      font(600, 32); text('아직 시험 기록이 없습니다.', 128, 450, C.ink2);
    }
    // 공부 시간
    const {days,secs,total:tot,unknown,streak}=evidence;
    x.fillStyle = C.card; rr(80, 690, 560, 310, 32); x.fill();
    font(700, 28); text('최근 7일 공부', 128, 750, C.ink2);
    font(800,unknown.length?44:56);text(unknown.length?(tot?'확인 '+hm(tot):'시간 미확인'):hm(tot),128,822,C.ink);
    if(unknown.length){font(600,20);text('일부 기록 미확인 · ? 표시',128,852,C.ink2);}
    cv.setAttribute('aria-label','성장 카드 미리보기 · 최근 7일 '+(unknown.length?(tot?'확인 '+hm(tot):'시간 미확인'):hm(tot))+' · 연속 공부 '+(streak===null?'미확인':streak+'일'));
    const mx = Math.max(3600, ...secs), bw = 46, gap = 24, bx = 128, by = 950;
    secs.forEach((s, i) => { const h = Math.max(6, 90 * s / mx); x.fillStyle = s ? C.acc : C.soft; rr(bx + i * (bw + gap), by - h, bw, h, 8); x.fill(); font(600, 20); text(wd(days[i])+(unknown.includes(days[i])?'?':''), bx + i * (bw + gap) + bw / 2, by + 32, C.ink2, 'center'); });
    // 연속일
    x.fillStyle = C.card; rr(670, 690, 330, 310, 32); x.fill();
    font(700, 28); text('연속 공부', 718, 750, C.ink2);
    if(streak===null){font(800,48);text('미확인',718,892,C.ink);}
    else{const sd=String(streak);font(800,120);text(sd,718,892,C.ink);
      const sw=x.measureText(sd).width;font(700,40);text('일',730+sw,892,C.ink2);}
    font(600, 24); text(`시험 기록 ${R.length}회`, 718, 952, C.ink2);
    font(600, 22); text('suneungsiljeon', 1000, 1048, C.ink2, 'right');return true;
  }

  // ───────── 6. 데이터 관리 ─────────
  const SKIP = new Set(['md.proCache', 'md.kvStamp', 'md.lastSync', 'md.owner', 'md.uid', 'md.deleted', 'md.reloadAt', 'md.updated', 'md.kvBase', 'md.revived', 'md.st.pomoNext', 'md.focus', 'md.aiCache', 'md.aiUse', 'md.aiCapHits', 'md.plusTrial', 'md.plusTrialUsed', 'md.ai2.mental', 'md.name']);
  // 진행 중인 시험·타이머와 계정 식별자는 다른 기기에 복원하지 않습니다.
  // 지난번에 넣은 정답(key.)은 과목·시험 이름이 키에 그대로 들어 있어 한글과 띄어쓰기도 받아요
  const backupKey = k => /^md\.(?:[A-Za-z0-9_.-]{1,190}|key\.[^\p{C}]{1,186})$/u.test(k) && !SKIP.has(k) && !/Run$|Draft$/.test(k);
  const NAMES = { records: '시험 기록', notes: '오답노트', study: '공부 시간', goals: '목표', todos: '할 일', cards: '암기 카드', exams: '시험 일정', customExams: '내 OMR', 'lf.mood': '컨디션 일지', 'lf.diary': '다짐·회고', 'lf.sleep': '생활 리듬', 'lf.breath': '호흡 기록', 'lf.share': '성장 카드 설정', 'lf.backup': '백업 기록', cfg: '시험 설정' };
  const bytes = n => n < 1024 ? `${n}B` : n < 1048576 ? `${r1(n / 1024)}KB` : `${r1(n / 1048576)}MB`;
  const keyLabel = k => { const s = k.slice(3); if (Object.hasOwn(NAMES, s)) return NAMES[s]; if (s.startsWith('key.')) return s.startsWith('key.custom.') ? '내 OMR 정답' : '지난번에 입력한 정답'; return '기타 설정'; }; // 저장 키 이름은 화면에 그대로 보이지 않게 합니다

  function backupView() {
    let snapshot = {}, unreadable = false;
    try { snapshot = store.snapshot(backupKey); } catch { unreadable = true; }
    const keys = Object.keys(snapshot).sort();
    const sizes = keys.map(k => [k, (snapshot[k].length + k.length) * 2]);
    const grouped = Object.create(null); sizes.forEach(([k, v]) => { const l = keyLabel(k); grouped[l] = (grouped[l] || 0) + v; });
    const top = Object.entries(grouped).sort((a, b) => b[1] - a[1]);
    const used = sizes.reduce((s, [, v]) => s + v, 0);
    const LIMIT = 5 * 1048576, ratio = used / LIMIT;
    const B = obj('lf.backup');
    const ago = num(B.last) ? Math.floor((Date.now() - B.last) / 864e5) : null;
    const R = recs();
    app.innerHTML = head('데이터 관리', 'tools') + `
      ${(ago == null || ago >= 14) && keys.length ? `<section class="card lf-warnbox" role="note"><p><b>${ago == null ? '아직 백업한 적이 없습니다.' : `마지막 백업이 ${ago}일 전입니다.`}</b> 브라우저 기록을 지우거나 기기를 바꾸면 기록이 사라질 수 있습니다. 가끔 파일로 저장해 두세요.</p></section>` : ''}
      <div class="lf-two">
      <section class="card">
        <div class="ch"><h3>전체 백업</h3>${ago != null ? `<span class="muted">마지막 ${dayText(ymd(new Date(B.last)))}</span>` : ''}</div>
        <p class="muted">시험 기록, 오답노트, 공부 시간, 목표 등을 JSON 파일 하나로 저장합니다. 실전쌤 마지막 답변이 있으면 함께 저장하므로 공유 전 내용을 확인하세요. 진행 중인 시험·타이머, 상담 글, 답변 재사용을 위한 임시 사본과 스캔한 시험지 이미지는 제외합니다.</p>
        ${unreadable ? '<p class="lf-err" role="alert">이 기기의 데이터를 모두 읽지 못했습니다. 앱을 닫지 말고 저장 공간과 브라우저 설정을 확인하세요.</p>' : ''}
        <div class="lf-actions lf-start"><button class="btn pri" id="lfbExport" ${keys.length ? '' : 'disabled'}>백업 파일 저장</button></div>
      </section>
      <section class="card">
        <div class="ch"><h3>백업에서 복원</h3></div>
        <p class="muted">파일에 있는 항목이 지금 데이터를 덮어씁니다. 파일에 없는 항목은 그대로 남습니다.</p>
        <label class="lf-check"><input type="checkbox" id="lfbSafe" ${keys.length ? 'checked' : ''}><span>복원하기 전에 지금 데이터를 먼저 파일로 저장</span></label>
        <input type="file" id="lfbFile" accept="application/json,.json" hidden>
        <div class="lf-actions lf-start"><button class="btn" id="lfbPick">백업 파일 고르기</button></div>
        <div id="lfbMsg" role="status"></div>
      </section>
      <section class="card">
        <div class="ch"><h3>시험 기록 CSV</h3><span class="muted">${R.length}개</span></div>
        <p class="muted">엑셀이나 구글 시트에서 열 수 있습니다. 날짜, 시험, 과목, 점수, 틀린 문항, 걸린 시간이 담깁니다. 확인할 수 있는 오답 번호만 중복 없이 내보냅니다.</p>
        <div class="lf-actions lf-start"><button class="btn" id="lfbCsv" ${R.length ? '' : 'disabled'}>CSV 저장</button></div>
        ${R.length ? '' : '<p class="muted lf-small">시험을 한 번 보고 나면 내보낼 수 있습니다.</p>'}
      </section>
      <section class="card">
        <div class="ch"><h3>저장 공간</h3><span class="muted">${bytes(used)} 사용</span></div>
        <div class="meter ${ratio > 0.8 ? 'warn' : ''}" role="img" aria-label="저장 공간 약 ${Math.round(ratio * 100)}% 사용"><i style="width:${Math.max(1, Math.min(100, ratio * 100))}%"></i></div>
        <p class="muted lf-small">브라우저 저장소를 보통 5MB 정도로 보고 어림한 값입니다.</p>
        <p class="muted lf-small" id="lfbEst"></p>
        ${top.length ? `<ul class="lf-sizes">${top.slice(0, 6).map(([l, v]) => `<li><span>${esc(l)}</span><b>${bytes(v)}</b></li>`).join('')}</ul>` : '<p class="muted">아직 저장된 데이터가 없습니다.</p>'}
      </section>
      </div>`;
    navigator.storage?.estimate?.().then(e => { const el = $('#lfbEst'); if (el && Number.isFinite(e?.usage)) el.textContent = `시험지 이미지까지 합친 이 앱 전체 사용량: ${bytes(e.usage)}`; }).catch(() => {});

    const exportAll = silent => {
      try {
        const data = store.snapshot(backupKey);
        const file = { app: 'suneungsiljeon', version: 1, exportedAt: new Date().toISOString(), count: Object.keys(data).length, data };
        download(new Blob([JSON.stringify(file)], { type: 'application/json' }), `suneungsiljeon-backup-${today()}${silent ? '-before-restore' : ''}.json`);
        store.set('lf.backup', { ...obj('lf.backup'), last: Date.now() });
        if (!silent) { toast('백업 파일 다운로드를 시작했습니다.'); backupView(); }
        return true;
      } catch { toast('백업 파일을 만들지 못했습니다. 앱을 닫지 말고 다시 시도하세요.'); return false; }
    };
    $('#lfbExport').onclick = () => exportAll(false);
    $('#lfbPick').onclick = () => $('#lfbFile').click();
    $('#lfbFile').onchange = async e => {
      const input = e.target, f = input.files?.[0], accountCurrent = accountGuard(); input.value = '';
      const currentContext = () => input.isConnected && accountCurrent();
      const msg = $('#lfbMsg'); msg.innerHTML = '';
      const bad = t => { msg.innerHTML = `<p class="lf-err">${esc(t)}</p>`; };
      if (!f) return;
      if (f.size > 20 * 1048576) return bad('파일이 너무 큽니다. 수능실전 백업 파일이 맞는지 확인해 주세요.');
      let j; try { j = JSON.parse(await f.text()); } catch { return bad('JSON 파일이 아니거나 내용이 깨졌습니다.'); }
      if (!currentContext()) return toast('계정 또는 화면이 바뀌어 복원을 중단했습니다.');
      const src = isObj(j) && ['suneungsiljeon', 'suneung-siljeon', 'markingday'].includes(j.app) && isObj(j.data) ? j.data
        : isObj(j) && Object.keys(j).length && Object.keys(j).every(k => k.startsWith('md.')) ? j : null;
      if (!src) return bad('수능실전 백업 파일이 아닙니다. 이 화면에서 저장한 파일을 골라 주세요.');
      if (num(j.version) > 1) return bad('더 새로운 버전에서 만든 백업입니다. 앱을 새로 고친 뒤 다시 해 주세요.');
      const entries = Object.entries(src).filter(([k, v]) => backupKey(k) && typeof v === 'string');
      if (!entries.length) return bad('파일 안에 복원할 데이터가 없습니다.');
      const broken = entries.filter(([k, v]) => { try { return !validBackupEntry(k, JSON.parse(v)); } catch { return true; } });
      if(broken.length){let badScores=0;try{badScores=invalidRecordScoreCount(JSON.parse(src['md.records']||'[]'));}catch{}return bad(badScores?`점수·만점이 유효하지 않은 시험 기록 ${badScores}개가 있어 복원하지 않았습니다. 기존 기록과 원본 파일을 보관해 주세요.`:`파일 일부(${broken.length}개 항목)가 깨져 있습니다. 다른 백업 파일을 골라 주세요.`);}
      let nRec = 0; try { const r = JSON.parse(src['md.records'] || '[]'); nRec = Array.isArray(r) ? r.length : 0; } catch {}
      const when = typeof j.exportedAt === 'string' && !isNaN(Date.parse(j.exportedAt)) ? dayText(ymd(new Date(j.exportedAt)))+' '+new Date(j.exportedAt).toTimeString().slice(0, 5) : '알 수 없음';
      let current;
      try { current = store.snapshot(backupKey); } catch { return bad('현재 데이터를 읽지 못해 복원할 수 없습니다.'); }
      const overlap = entries.filter(([k]) => Object.hasOwn(current, k)).length;
      const answer = entries.some(([key]) => key === 'md.lastAsk') ? ' 실전쌤 마지막 답변도 이 파일에서 불러옵니다.' : '';
      if (!await ask(`이 백업으로 복원하시겠습니까? 만든 때: ${when}. 항목 ${entries.length}개(시험 기록 ${nRec}개)가 들어 있습니다. 지금 데이터 중 ${overlap}개 항목이 파일 내용으로 바뀌고, 되돌릴 수 없습니다.${answer}`, '복원하기', '취소')) return;
      if (!currentContext()) return toast('계정 또는 화면이 바뀌어 복원을 중단했습니다.');
      // 확인창을 열어 둔 동안 다른 기기의 새 기록이 들어올 수 있어요.
      // 이미 확인한 값과 복원할 항목이 달라졌다면 새 값에 대해 다시 확인합니다.
      let latest;
      try { latest = store.snapshot(backupKey); } catch { return bad('현재 데이터를 다시 읽지 못해 복원을 중단했습니다.'); }
      if (entries.some(([k]) => current[k] !== latest[k])) return bad('확인하는 동안 복원할 데이터가 바뀌었습니다. 파일을 다시 선택해 주세요.');
      if ($('#lfbSafe').checked && !exportAll(true)) return bad('복원 전 백업을 만들지 못해 중단했습니다.');
      const staged = [...entries];
      try { revive(JSON.parse(src['md.records'] || '[]').map(r => r?.id).filter(id => typeof id === 'string' || Number.isSafeInteger(id)), (k, v) => staged.push(['md.' + k, JSON.stringify(v)])); } catch {}
      const result = store.restore(staged);
      if (!result.ok) return bad(result.rollback ? '저장 공간이 부족하거나 쓰기가 막혀 복원하지 못했습니다. 기존 데이터는 유지했습니다.' : '복원과 일부 원상 복구에 실패했습니다. 앱을 닫지 말고 복원 전 백업을 확인하세요.');
      toast('복원했습니다. 화면을 새로 불러옵니다.');
      setTimeout(() => { if (currentContext()) location.reload(); }, 1000);
    };
    $('#lfbCsv').onclick = () => {
      const rows = [['날짜', '종류', '시험', '과목', '선택과목', '점수', '만점', '맞은 문항', '전체 문항', '틀린 문항 수', '틀린 문항 번호', '걸린 시간(분)']];
      recs().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach(r=>{const count=recordCountEvidence(r),wrong=recordWrongNumbers(r),unknownWrong=!wrong.length&&(r.wrong.length>0||count.right===null||count.right<count.total);rows.push([r.date,r.type==='naesin'?'내신':'수능·모의',r.title,r.subject,r.choice,r.score,r.max,count.right??'',count.total??'',unknownWrong?'':wrong.length,wrong.join(' '),r.used?Math.round(r.used/60):'']);});
      download(new Blob([csvText(rows)], { type: 'text/csv;charset=utf-8' }), `suneungsiljeon-records-${today()}.csv`);
      toast('CSV 파일을 저장했습니다.');
    };
  }
}
