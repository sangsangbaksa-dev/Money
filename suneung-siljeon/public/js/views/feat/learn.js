// 진도·복습: 교재와 단원을 적어 두고, 끝낸 단원을 1·3·7·14·30일 뒤에 다시 보게 해요.
// 저장: store 'syllabus' = { books: [{ id, subj, name, units: [{ id, t, done: 'YYYY-MM-DD'|null, st: 0~5, next: 'YYYY-MM-DD'|null, last }] }] }
import { accountGuard } from '../../lib/account-task.js';
export function register(api) {
  const { store, app, $, $$, esc, head, toast, ask, today, addDays, dayDiff, isObj, isDay, newId, fixIds } = api;
  const IV = [1, 3, 7, 14, 30];
  const SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
  const KEY = 'syllabus';

  api.addIcon('ln-path', '<path d="M4 19h4a3 3 0 0 0 3-3V8a3 3 0 0 1 3-3h6"/><circle cx="5" cy="19" r="1.6"/><path d="m17 2 3 3-3 3"/>');

  const cleanUnit = u => ({ id: u.id == null ? '' : String(u.id), t: String(u.t || '').slice(0, 80), done: isDay(u.done) ? u.done : null, st: Math.max(0, Math.min(IV.length, Math.floor(+u.st || 0))), next: isDay(u.next) ? u.next : null, last: isDay(u.last) ? u.last : null });
  const load = () => {
    const d = store.get(KEY, {});
    let dirty = false;
    const books = (isObj(d) && Array.isArray(d.books) ? d.books : []).filter(isObj).map(b => {
      const units = (Array.isArray(b.units) ? b.units : []).filter(isObj).map(cleanUnit).filter(u => u.t);
      if (fixIds(units)) dirty = true;
      return { id: b.id, subj: SUBS.includes(b.subj) ? b.subj : '기타', name: String(b.name || '교재').slice(0, 40), units };
    });
    if (fixIds(books)) dirty = true;
    if (dirty) save({ books });
    return { books };
  };
  const save = d => store.set(KEY, d);
  const dueList = (d = load()) => { const t = today(); const out = []; d.books.forEach(b => b.units.forEach(u => { if (u.done && u.next && u.next <= t && u.last !== t) out.push({ b, u }); })); return out.sort((x, y) => x.u.next.localeCompare(y.u.next)); };
  api.syllabusDue = () => dueList().length;

  // 단원 끝냄 → 첫 복습은 하루 뒤
  const finish = u => { const t = today(); u.done = t; u.st = 0; u.last = t; u.next = addDays(t, IV[0]); };
  // 복습함 → 다음 간격으로, 다섯 번 다 보면 졸업
  const reviewed = u => { const t = today(); u.st = Math.min(IV.length, u.st + 1); u.last = t; u.next = u.st >= IV.length ? null : addDays(t, IV[u.st]); };
  // 헷갈림 → 다시 하루 뒤부터
  const shaky = u => { const t = today(); u.st = 0; u.last = t; u.next = addDays(t, IV[0]); };
  // 체크를 잘못 풀었다가 그날 다시 켜면 쌓아 둔 복습 단계를 되살려요
  const undone = new Map();
  const undo = (u,key) => { undone.set(key, { current:accountGuard(),day: today(), done: u.done, st: u.st, next: u.next, last: u.last }); u.done = null; u.st = 0; u.next = null; u.last = null; };
  const redo = (u,key) => { const b = undone.get(key); undone.delete(key); if (b?.day !== today()||!b.current()) return finish(u); u.done = b.done; u.st = b.st; u.next = b.next; u.last = b.last; };

  const parseUnits = (txt, n) => {
    const lines = String(txt || '').split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0, 120);
    if (lines.length) return lines.map(t => cleanUnit({ id: newId(), t }));
    const k = Math.max(0, Math.min(120, Math.round(+n || 0)));
    return Array.from({ length: k }, (_, i) => cleanUnit({ id: newId(), t: `${i + 1}단원` }));
  };
  const nextLabel = u => { if (!u.done) return ''; if (!u.next) return '복습 다 끝남'; const dd = dayDiff(u.next); return dd <= 0 ? '오늘 복습' : dd === 1 ? '내일 복습' : `${dd}일 뒤 복습`; };
  const pct = b => (b.units.length ? Math.round(b.units.filter(u => u.done).length / b.units.length * 100) : 0);

  // acted: 단추를 눌러 화면을 다시 그린 때
  let openBook = null, acted = -Infinity;

  function view() {
    const d = load(), due = dueList(d), t = today(),current=accountGuard();
    const nexts = d.books.map(b => ({ b, u: b.units.find(u => !u.done) })).filter(x => x.u);
    const doneToday = d.books.reduce((a, b) => a + b.units.filter(u => u.last === t).length, 0);
    const soon = d.books.reduce((a, b) => a + b.units.filter(u => u.next && u.next > t && dayDiff(u.next) <= 7).length, 0);

    // 교재 더하기 칸에 적던 글은 다시 그려도 남겨요
    const kept = $('#ln-add') ? [...new FormData($('#ln-add'))] : [];

    app.innerHTML = head('진도·복습') + `
    <p class="muted ln-lead">교재와 단원을 적어 두고 끝낸 단원에 표시하면, 잊을 때쯤(1·3·7·14·30일 뒤) 다시 볼 차례를 알려 드립니다.</p>
    ${d.books.length ? `
    <section class="grid4 ln-stats">
      <div class="card"><small>오늘 복습</small><strong>${due.length}<em>단원</em></strong></div>
      <div class="card"><small>오늘 손댄 단원</small><strong>${doneToday}<em>개</em></strong></div>
      <div class="card"><small>7일 안 복습</small><strong>${soon}<em>단원</em></strong></div>
      <div class="card"><small>교재</small><strong>${d.books.length}<em>권</em></strong></div>
    </section>
    <section class="card">
      <div class="ch"><h3>오늘 다시 볼 단원</h3></div>
      ${due.length ? `<ul class="ln-list">${due.map(({ b, u }) => `<li><div><b>${esc(u.t)}</b><span>${esc(b.subj)} · ${esc(b.name)} · ${u.st + 1}번째 복습${u.next < t ? ` · ${-dayDiff(u.next)}일 밀림` : ''}</span></div>
        <div class="ln-act"><button class="btn" data-shaky="${esc(b.id)}|${esc(u.id)}">헷갈림</button><button class="btn pri" data-rev="${esc(b.id)}|${esc(u.id)}">복습 완료</button></div></li>`).join('')}</ul>`
      : `<p class="muted">오늘 복습할 단원이 없습니다.${soon ? ` 7일 안에 ${soon}단원이 복습 대상이 됩니다.` : ''}</p>`}
    </section>
    <section class="card">
      <div class="ch"><h3>다음에 할 단원</h3></div>
      ${nexts.length ? `<ul class="ln-list">${nexts.map(({ b, u }) => `<li><div><b>${esc(u.t)}</b><span>${esc(b.subj)} · ${esc(b.name)}</span></div>
        <div class="ln-act"><button class="btn" data-go="study">타이머 켜기</button><button class="btn pri" data-fin="${esc(b.id)}|${esc(u.id)}">학습 완료</button></div></li>`).join('')}</ul>`
      : '<p class="muted">적어 둔 단원을 모두 끝냈습니다. 새 교재를 추가해 보세요.</p>'}
    </section>` : ''}
    <section class="card">
      <div class="ch"><h3>교재</h3></div>
      ${d.books.length ? `<ul class="ln-books">${d.books.map(b => `<li>
        <button class="ln-bh" data-open="${esc(b.id)}" aria-expanded="${openBook === b.id}"><span class="ln-sub">${esc(b.subj)}</span><b>${esc(b.name)}</b><em>${b.units.filter(u => u.done).length}/${b.units.length} · ${pct(b)}%</em><i class="ln-prog"><i style="width:${pct(b)}%"></i></i></button>
        ${openBook === b.id ? `<ol class="ln-units">${b.units.map(u => `<li><label><input type="checkbox" data-tog="${esc(b.id)}|${esc(u.id)}" ${u.done ? 'checked' : ''}><span>${esc(u.t)}</span></label><em>${nextLabel(u)}</em></li>`).join('')}</ol>
          <div class="row ln-bact"><button class="btn" data-addu="${esc(b.id)}">단원 더하기</button><button class="btn" data-del="${esc(b.id)}">교재 지우기</button></div>` : ''}
      </li>`).join('')}</ul>` : '<p class="muted">아직 교재가 없습니다. 아래에서 지금 공부하는 책이나 강의를 하나 등록해 보세요.</p>'}
    </section>
    <section class="card">
      <div class="ch"><h3>교재 더하기</h3></div>
      <form id="ln-add" class="ln-form">
        <div class="row"><label><span>과목</span><select name="subj">${SUBS.map(s => `<option>${s}</option>`).join('')}</select></label>
        <label><span>이름</span><input name="name" maxlength="40" placeholder="예: 수학의 바이블 수1" required></label></div>
        <label><span>단원 목록 <em class="muted">한 줄에 하나</em></span><textarea name="units" rows="4" placeholder="1. 지수와 로그&#10;2. 지수함수와 로그함수&#10;3. 삼각함수"></textarea></label>
        <div class="row"><label><span>목록 대신 단원 수만</span><input name="n" type="number" min="1" max="120" inputmode="numeric" placeholder="예: 12"></label><button class="btn pri">더하기</button></div>
      </form>
    </section>`;
    kept.forEach(([k, v]) => { $('#ln-add').elements[k].value = v; });

    const find = (d2, key) => { const [bid, id] = key.split('|'); const b = d2.books.find(x => x.id === bid); return { b, u: b?.units.find(x => x.id === id) }; };
    const reviewStamp=u=>u?JSON.stringify([u.t,u.done,u.st,u.next,u.last]):null;
    const refresh=()=>{if(current()){view();toast('다른 화면에서 단원 진도가 바뀌었습니다. 현재 복습 일정을 확인해 주세요.');}};
    const eligible=(sel,u,el)=>sel==='data-fin'?!u.done:sel==='data-tog'?Boolean(u.done)!==el.checked:
      !!u.done&&!!u.next&&u.next<=today()&&u.last!==today();
    const act = (sel, fn, msg) => $$(`[${sel}]`).forEach(el => el.addEventListener(el.type === 'checkbox' ? 'change' : 'click', e => {
      if(!current()||!el.isConnected)return;
      // 두 번 누르면 새로 올라온 다음 단원까지 처리되니 잠깐은 무시해요 (키보드는 detail이 0)
      if (e.detail && performance.now() - acted < 400) return;
      const key=el.getAttribute(sel),d2=load(),{b,u}=find(d2,key);
      if(!u||reviewStamp(u)!==reviewStamp(find(d,key).u)||!eligible(sel,u,el))return refresh();
      const was={done:u.done,st:u.st,next:u.next,last:u.last};
      fn(u,el,key);save(d2);const now=reviewStamp(u);
      // 잘못 누른 '헷갈림'은 쌓아 둔 단계를 처음으로 돌려요. 바로 되돌릴 수 있게 해요
      if(msg)toast(typeof msg==='function'?msg(u,b):msg,'lnundo',()=>{const d3=load(),x=find(d3,key).u;if(document.body.dataset.view!=='syllabus')return;if(!current()||reviewStamp(x)!==now)return refresh();Object.assign(x,was);save(d3);view();});view();
      if (el.type !== 'checkbox') acted = performance.now();
    }));
    act('data-rev', reviewed, u => (u.next ? `다음 복습은 ${dayDiff(u.next)}일 뒤입니다.` : '이 단원의 복습을 모두 마쳤습니다.'));
    act('data-shaky', shaky, '내일 다시 안내합니다.');
    act('data-fin', finish, '첫 복습은 내일입니다.');
    act('data-tog', (u,el,key) => (el.checked ? redo(u,key) : undo(u,key)));
    $$('[data-open]').forEach(el => el.onclick = () => { openBook = openBook === el.dataset.open ? null : el.dataset.open; view(); });
    $$('[data-del]').forEach(el => el.onclick = async () => {
      if(!current()||!el.isConnected)return;
      const b = load().books.find(x => x.id === el.dataset.del); if (!b) return;
      if (!(await ask(`'${b.name}' 교재와 단원 기록을 삭제하시겠습니까?`, '지우기'))) return;
      if(!current()||!el.isConnected)return;
      const d2=load(),latest=d2.books.find(x=>x.id===b.id);
      if(!latest||JSON.stringify(latest)!==JSON.stringify(b))return refresh();
      d2.books=d2.books.filter(x=>x.id!==b.id);save(d2);openBook=null;view();
    });
    $$('[data-addu]').forEach(el => el.onclick = () => {
      if(!current()||!el.isConnected)return;
      const t2 = prompt('더할 단원 이름 (여러 개는 쉼표로)');
      if(!current()||!el.isConnected)return;
      const d2=load(),b=d2.books.find(x=>x.id===el.dataset.addu);if(!b)return refresh();
      const typed = String(t2 || '').split(',').map(s => s.trim()).filter(Boolean), add = typed.slice(0, 30).map(s => cleanUnit({ id: newId(), t: s }));
      if (!add.length) return; b.units.push(...add); save(d2); view();
      if (typed.length > add.length) toast(`단원은 한 번에 30개까지 추가할 수 있어 앞 30개만 추가했습니다. ${typed.length - add.length}개는 '${add.at(-1).t}' 다음부터 다시 추가해 주세요.`);
    });
    $('#ln-add').onsubmit = e => {
      e.preventDefault();if(!current()||!e.target.isConnected)return;
      const f = new FormData(e.target), name = String(f.get('name') || '').trim();
      const units = parseUnits(f.get('units'), f.get('n'));
      if (!name) return;
      if (!units.length) { toast('단원 목록이나 단원 수를 적어 주세요'); return; }
      const d2 = load(), b = { id: newId(), subj: SUBS.includes(f.get('subj')) ? f.get('subj') : '기타', name: name.slice(0, 40), units };
      d2.books.push(b); save(d2); openBook = b.id; toast(String(f.get('units') || '').split(/\n+/).filter(t => t.trim()).length > 120 ? `단원은 120개까지만 추가할 수 있어 앞 ${units.length}개만 추가했습니다.` : `${units.length}개 단원을 추가했습니다.`); e.target.reset(); view();
    };
  }

  api.addView('syllabus', view, 'study');
  api.addTool({ id: 'syllabus', view: 'syllabus', group: 'study', icon: 'ln-path', title: '진도·복습', sub: '교재 단원 진도와 1·3·7·14·30일 복습' });
}
