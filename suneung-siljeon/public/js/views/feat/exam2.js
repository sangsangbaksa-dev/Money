// 수능실전 기능 모듈: exam 두 번째 묶음 (실전·성적). 도구 목록·아이콘 등록은 exam.js에 있어요.
// 화면: ex-target 목표까지 몇 문항, ex-mistake 실수 유형 체크, ex-dday 시험 전날·당일 체크리스트, ex-compare 시험 비교
// 저장 키: ex.target, ex.mistake, ex.dday
import { recordName, latestComparable, orderedRecords,hasVerifiedScore,sameExam,recordCountEvidence,COUNT_UNCONFIRMED } from '../../lib/exam-record.js';
import { recordWrongNumbers } from '../../lib/note-record.js';
import { targetMax } from '../../widgets/stats.js';
export function register(api) {
  const { store, app, $, $$, esc, icon, head, toast, ask, recs, goalsData, today, fmt, num, isObj, isDay, dayText } = api;
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (isObj(v) ? v : {});
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const r1 = v => Math.round(v * 10) / 10;
  const has = v => v !== '' && v != null && Number.isFinite(+v);
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(r1(v));
  const cssq = s => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));
  const empty = (msg, btn = '') => `<div class="card ex-empty"><p>${msg}</p>${btn}</div>`;
  const seg = (name, list, cur) => `<div class="seg ex-seg" role="tablist">${list.map(([k, l]) => `<button type="button" role="tab" data-${name}="${k}" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;

  api.addView('ex-target', targetView, 'records');
  api.addView('ex-mistake', mistakeView, 'notes');
  api.addView('ex-dday', ddayView, 'setup');
  api.addView('ex-compare', compareView, 'records');

  // ───────── 공통: 과목별 기록 ─────────
  const bySubject = () => {
    const m = Object.create(null);
    for(const r of recs().filter(hasVerifiedScore)){const s = String(r.subject || '기타'); (m[s] = m[s] || []).push(r); }
    for (const s in m) m[s] = orderedRecords(m[s]);
    return m;
  };
  const lastOf = l => l[l.length - 1];
  const recLabel = r => `${dayText(r.date)} ${recordName(r)}${r.choice ? ' (' + r.choice + ')' : ''}`;

  // ═════════ 3. 목표까지 몇 문항 ═════════
  const TARGET_KEY = 'ex.target';
  // 그 과목에 있는 배점만 보여 줘요(2028 통합사회·통합과학은 1.5·2·2.5점, 국어·영어·한국사는 2·3점). 내신처럼 배점을 모르면 2·3·4점
  const ptsOf = (s, r) => {
    let S = {}; try { S = obj(api.subjects()); } catch {}
    const v = r.type === 'naesin' ? null : Object.values(S).find(x => isObj(x) && x.name === s && +x.max === +r.max && typeof x.defaultPts === 'function');
    const l = v ? [...new Set(Array.from({ length: num(v.q) }, (_, i) => +v.defaultPts(i + 1)))].filter(p => p > 0).sort((a, b) => a - b) : [];
    return l.length ? l : [2, 3, 4];
  };
  function targetView() {
    const read = () => { const T = obj(store.get(TARGET_KEY, {})); T.goals = Object.assign(Object.create(null), obj(T.goals)); T.pts = Object.assign(Object.create(null), obj(T.pts)); T.basis = T.basis === 'avg3' ? 'avg3' : 'last'; return T; };
    let T = read();
    const edit = fn => { T = read(); fn(T); store.set(TARGET_KEY, T); }; // 저장할 때 다시 읽어요. 다른 탭에서 넣은 목표를 덮지 않게
    const M = bySubject(); const subs = Object.keys(M).sort((a, b) => (lastOf(M[b]).date > lastOf(M[a]).date ? 1 : -1));
    let gt = {}; try { gt = obj(obj(goalsData()).targets); } catch {}
    if (!subs.length) {
      app.innerHTML = head('목표까지 몇 문항', 'tools') + empty('아직 시험 기록이 없습니다.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>');
      return;
    }
    const info = s => {
      const l = M[s], same = latestComparable(l), last = lastOf(same), three = same.slice(-3);
      // 같은 과목이라도 시행 연도, 유형, 선택·문항 배열이 다르면 점수를 직접 평균하지 않아요.
      const tmax = targetMax(s, l, gt[s]);
      const base = T.basis === 'avg3' ? three.reduce((a, r) => a + r.score, 0) / three.length : last.score;
      const goal = has(T.goals[s]) ? +T.goals[s] : has(gt[s]) && tmax === last.max ? +gt[s] : '';
      const list = ptsOf(s, last), pts = list.includes(+T.pts[s]) ? +T.pts[s] : list.includes(3) ? 3 : list[Math.floor(list.length / 2)];
      const gap = goal === '' ? null : goal - base;
      return { s, last, n: same.length, base, goal, pts, list, gap, max: last.max, need: gap == null || gap <= 0 ? 0 : Math.ceil(gap / pts - 1e-9) };
    };
    app.innerHTML = head('목표까지 몇 문항', 'tools') + `
      ${seg('basis', [['last', '최근 1회 기준'], ['avg3', '최근 3회 평균 기준']], T.basis)}
      <div class="card"><div class="ch"><h3>먼저 챙길 과목</h3></div><div id="ext-pri"></div></div>
      <div class="card"><div class="ch"><h3>과목별 목표</h3></div><ul class="ex-tlist" id="ext-list"></ul>
        <p class="muted ex-foot">배점은 내가 주로 틀리는 문항의 점수로 골라 주세요. 실제 시험 배점과 다를 수 있습니다. 막대 위 세로선이 목표입니다. 목표는 '목표' 화면에 넣은 점수가 있으면 먼저 채워 둡니다.</p></div>`;
    const list = $('#ext-list');
    const draw = () => {
      const L = subs.map(info);
      const todo = L.filter(x => x.gap != null && x.gap > 0 && x.goal <= x.max).sort((a, b) => a.need - b.need || a.gap - b.gap);
      const rank = Object.fromEntries(todo.map((x, i) => [x.s, i + 1]));
      list.innerHTML = L.map(x => {
        const pct = clamp((x.base / x.max) * 100, 0, 100), gp = x.goal === '' ? null : clamp((x.goal / x.max) * 100, 0, 100);
        let res;
        if (x.goal === '') res = '<span class="muted">목표 점수를 넣어 주세요</span>';
        else if (x.goal > x.max) res = `<span class="ex-warnt">만점(${x.max}점)보다 높습니다</span>`;
        else if (x.gap <= 0) res = `<span class="ex-okt"><b>목표 도달</b> · ${r1(-x.gap)}점 여유가 있습니다</span>`;
        else res = `<b class="ex-big">${x.need}문항</b> 더 맞히면 됩니다<span class="ex-sub">${r1(x.gap)}점 차이 · ${x.list.map((p, i) => `${p}점${i ? '' : '짜리면'} ${Math.ceil(x.gap / p - 1e-9)}개`).join(', ')}${x.last.wrong.length ? ` · 지난번 틀린 ${x.last.wrong.length}문항 중에서 찾아보세요` : ''}</span>`;
        return `<li class="ex-trow">
          <div class="ex-thead">${rank[x.s] ? `<span class="ex-rank">${rank[x.s]}순위</span>` : ''}<b>${esc(x.s)}</b><span class="muted">${T.basis === 'avg3' ? `최근 ${Math.min(3, x.n)}회 평균` : '최근'} ${r1(x.base)}/${x.max}점</span></div>
          <div class="ex-bar" aria-hidden="true"><i style="width:${pct}%"></i>${gp != null ? `<em style="left:${gp}%"></em>` : ''}</div>
          <div class="ex-tin"><label>목표 점수<input type="number" inputmode="decimal" min="0" max="${x.max}" step="any" data-goal="${esc(x.s)}" value="${x.goal === '' ? '' : x.goal}"></label>
            <label>주로 놓치는 배점<select data-pts="${esc(x.s)}">${x.list.map(p => `<option value="${p}" ${p === x.pts ? 'selected' : ''}>${p}점</option>`).join('')}</select></label></div>
          <p class="ex-tres">${res}</p></li>`;
      }).join('');
      $('#ext-pri').innerHTML = todo.length ? `<ol class="ex-pri">${todo.map(x => `<li><b>${esc(x.s)}</b> ${x.pts}점짜리 ${x.need}문항 <span class="muted">(${r1(x.gap)}점)</span></li>`).join('')}</ol><p class="muted">더 맞혀야 할 문항이 적은 순서입니다.</p>`
        : L.every(x => x.goal !== '' && x.goal >= 0 && x.goal <= x.max && x.gap <= 0) ? '<p class="ex-okt">넣은 목표를 모두 넘었습니다.</p>' : L.some(x => x.goal !== '' && x.goal > x.max) ? '<p class="muted">만점보다 높은 목표를 확인해 주세요.</p>' : '<p class="muted">목표 점수를 넣어 주세요.</p>';
    };
    draw();
    $$('[data-basis]').forEach(b => (b.onclick = () => { edit(T => { T.basis = b.dataset.basis; }); targetView(); }));
    list.addEventListener('change', e => {
      const t = e.target; let key;
      if (t.dataset.goal != null) { edit(T => { T.goals[t.dataset.goal] = t.value === '' ? '' : clamp(num(t.value), 0, 1000); }); key = `[data-pts="${cssq(t.dataset.goal)}"]`; }
      else if (t.dataset.pts != null) { edit(T => { T.pts[t.dataset.pts] = +t.value; }); key = `[data-pts="${cssq(t.dataset.pts)}"]`; }
      else return;
      draw(); $(key, list)?.focus();
    });
  }

  // ═════════ 4. 실수 유형 체크 ═════════
  const MIS_KEY = 'ex.mistake';
  const TYPES = [['calc', '계산 실수'], ['read', '문제 잘못 읽음'], ['mark', '마킹 실수'], ['time', '시간 부족'], ['concept', '개념 부족']];
  const TLABEL = Object.fromEntries(TYPES);
  const TSHORT = { calc: '계산', read: '잘못 읽음', mark: '마킹', time: '시간', concept: '개념' };
  const CHECKS = {
    calc: ['계산한 줄마다 부호와 단위를 한 번 더 보기', '답을 고르기 전 대입하거나 어림셈으로 확인하기'],
    read: ['발문의 "옳은 것 / 옳지 않은 것"에 동그라미 치기', '조건과 숫자에 밑줄 긋고 읽기', '선지를 끝까지 다 읽고 고르기'],
    mark: ['한 페이지 끝날 때마다 바로 마킹하기', '마킹 시간 따로 남겨 두기', '마지막에 답안지 번호와 시험지 번호 맞춰 보기'],
    time: ['시간 배분 체크포인트 표 미리 정하기', '정한 시간 넘으면 표시하고 넘어가기', '쉬운 문항부터 먼저 확보하기'],
    concept: ['틀린 문항 개념을 오답노트에서 다시 풀기', '헷갈린 개념을 한 줄로 정리해 시험 전에 읽기'],
  };
  // 휴지통을 빠르게 두 번 눌러도 하나만 지우고, 되돌리기 알림을 붙여요
  let lastDel = -1e9;
  // open()은 [목록, 저장하고 다시 그리기]예요. 되돌릴 때 새로 읽어서 그 사이에 고친 것은 남겨요
  const removeAt = (open, i) => {
    if (performance.now() - lastDel < 400) return;
    lastDel = performance.now();
    const [list, done] = open(), [gone] = list.splice(i, 1); done();
    const view = document.body.dataset.view;
    toast('삭제했습니다', '', () => {
      if (document.body.dataset.view !== view) return toast('화면이 바뀌어 되돌리지 않았습니다');
      const [now, redo] = open(); now.splice(Math.min(i, now.length), 0, gone); redo();
    });
  };
  let misTab = 'tag', misRec = '';
  const misState = () => { const m = obj(store.get(MIS_KEY, {})); m.tags = obj(m.tags); m.check = obj(m.check); m.check.items = arr(m.check.items).filter(isObj); return m; };
  // 화면을 그린 뒤 다른 탭이나 기기에서 목록이 바뀌었을 수 있어서, 고칠 줄은 번호가 아니라 내용으로 다시 찾아요
  const same = (a, b) => isObj(a) && isObj(b) && a.t === b.t && a.time === b.time && a.label === b.label;
  const at = (list, it, i) => (same(list[i], it) ? i : list.findIndex(x => same(x, it)));
  function mistakeView() {
    let m = misState();
    const edit = fn => { m = misState(); fn(m); store.set(MIS_KEY, m); }; // 저장할 때 다시 읽어 바꿀 곳만 고쳐요
    const notes = obj(store.get('notes', {}));
    const noteType = (recId, q) => { const tags = arr(obj(notes[`${recId}:${q}`]).tags); const hit = TYPES.find(([, l]) => tags.includes(l)); return hit ? hit[0] : ''; };
    const typeOf = (recId, q) => { const t = obj(m.tags[recId])[q]; return t === '-' ? '' : t && TLABEL[t] ? t : noteType(recId, q); };
    const tally = list => { const c = Object.fromEntries(TYPES.map(([k]) => [k, 0])); let tagged = 0, all = 0; for (const r of list) for (const w of r.wrong) { all++; const t = typeOf(r.id, w.q); if (t) { c[t]++; tagged++; } } return { c, tagged, all }; };
    const R = recs().filter(r => r.wrong.length).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const top = head('실수 유형 체크', 'tools') + seg('mt', [['tag', '기록별 체크'], ['stat', '유형 통계'], ['list', '체크리스트']], misTab);
    const bindTabs = () => $$('[data-mt]').forEach(b => (b.onclick = () => { misTab = b.dataset.mt; mistakeView(); }));
    if (!R.length && misTab !== 'list') { app.innerHTML = top + empty('틀린 문항이 있는 시험 기록이 아직 없습니다.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>'); bindTabs(); return; }
    if (misTab === 'tag') {
      const rec = R.find(r => String(r.id) === String(misRec)) || R[0]; misRec = rec.id; const cnt = () => { const t = tally([rec]); return `${t.all}문항 중 ${t.tagged}문항에 이유를 붙였습니다.`; };
      app.innerHTML = top + `<div class="card"><label class="ex-block">시험 기록<select id="exm-rec">${R.map(r => `<option value="${esc(r.id)}" ${r.id === rec.id ? 'selected' : ''}>${esc(recLabel(r))} · 틀림 ${r.wrong.length}</option>`).join('')}</select></label>
        <p class="muted" id="exm-cnt" aria-live="polite">${cnt()}</p></div>
        <div class="card"><p class="muted">문항마다 가장 큰 이유 하나를 골라 주세요. 다시 누르면 선택이 풀립니다.</p><ul class="ex-mlist" id="exm-list">${rec.wrong.map(w => { const cur = typeOf(rec.id, w.q); return `<li><div class="ex-mq"><b>${esc(w.q)}번</b><span class="muted">${w.a === '-' && w.k === '?' ? '번호만 적은 문항' : `내 답 ${esc(w.a)} · 정답 ${esc(w.k)}`}</span></div><div class="ex-mchips" role="radiogroup" aria-label="${esc(w.q)}번 실수 유형">${TYPES.map(([k, l]) => `<button type="button" class="chipb ${cur === k ? 'on' : ''}" role="radio" aria-checked="${cur === k}" data-q="${esc(w.q)}" data-t="${k}">${l}</button>`).join('')}</div></li>`; }).join('')}</ul>
        <p class="muted ex-foot">오답노트에 같은 이름의 태그가 있으면 미리 채워 둡니다.</p></div>`;
      $('#exm-rec').onchange = e => { misRec = e.target.value; mistakeView(); };
      $('#exm-list').addEventListener('click', e => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        const q = b.dataset.q, k = b.dataset.t; const cur = typeOf(rec.id, q);
        edit(m => { m.tags[rec.id] = { ...obj(m.tags[rec.id]), [q]: cur === k ? '-' : k }; });
        $$(`[data-q="${cssq(q)}"]`, $('#exm-list')).forEach(x => { const on = x.dataset.t === m.tags[rec.id][q]; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
        $('#exm-cnt').textContent = cnt();
      });
    } else if (misTab === 'stat') {
      const t = tally(R); const mx = Math.max(1, ...Object.values(t.c));
      const topType = Object.entries(t.c).sort((a, b) => b[1] - a[1])[0][0];
      app.innerHTML = top + (t.tagged ? `<div class="card"><div class="ch"><h3>쌓인 실수 유형</h3><span class="muted">${t.tagged}/${t.all}문항</span></div>
          <ul class="ex-hbars">${TYPES.map(([k, l]) => `<li><span>${l}</span><div class="ex-hbar" role="img" aria-label="${l} ${t.c[k]}문항"><i style="width:${(t.c[k] / mx) * 100}%"></i></div><b>${t.c[k]}</b><span class="ex-sub">${Math.round((t.c[k] / t.tagged) * 100)}%</span></li>`).join('')}</ul>
          <p class="ex-note">가장 많은 건 <b>${TLABEL[topType]}</b>입니다. </p>
          <button type="button" class="btn" data-mt="list">체크리스트 만들러 가기</button></div>
        <div class="card"><div class="ch"><h3>최근 시험별</h3></div><div class="ex-tablewrap" role="region" aria-label="최근 시험별 통계" tabindex="0"><table class="ex-table ex-small"><thead><tr><th>시험</th>${TYPES.map(([k]) => `<th class="ex-num">${TSHORT[k]}</th>`).join('')}</tr></thead><tbody>${R.slice(0, 8).map(r => { const c = tally([r]).c; return `<tr><td>${esc(recLabel(r))}</td>${TYPES.map(([k]) => `<td class="ex-num">${c[k] || '·'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div></div>`
        : empty('아직 이유를 붙인 문항이 없습니다.', '<button type="button" class="btn pri" data-mt="tag">이유 붙이러 가기</button>'));
    } else {
      const items = m.check.items; const done = items.filter(i => i.done).length;
      app.innerHTML = top + `<div class="card"><div class="ch"><h3>다음 시험 전 체크리스트</h3>${items.length ? `<span class="muted">${done}/${items.length}</span>` : ''}</div>
        ${items.length ? `<div class="meter ex-meter"><i style="width:${(done / items.length) * 100}%"></i></div><ul class="ex-checks" id="exm-checks">${items.map((it, i) => `<li><button type="button" class="ex-cb ${it.done ? 'on' : ''}" role="checkbox" aria-checked="${!!it.done}" data-ci="${i}">${icon('exCheck')}<span>${esc(it.t)}</span>${it.type && TLABEL[it.type] ? `<em>${TLABEL[it.type]}</em>` : ''}</button><button type="button" class="iconbtn sm" data-cdel="${i}" aria-label="${esc(it.t)} 지우기">${icon('exTrash')}</button></li>`).join('')}</ul>${m.check.made ? `<p class="muted">${isDay(m.check.made) ? dayText(m.check.made) : esc(m.check.made)}에 만든 목록입니다.</p>` : ''}`
        : `<p class="muted">${R.length ? '많이 나온 실수 유형으로 목록을 만들 수 있습니다.' : '직접 항목을 넣어 주세요.'}</p>`}
        <form class="ex-addform" id="exm-add"><label class="ex-grow1"><span class="ex-sr">새 항목</span><input maxlength="60" placeholder="직접 추가 (예: 수학 22번은 마지막에)"></label><button class="btn" type="submit">추가</button></form>
        <div class="ex-actions">${R.length ? `<button type="button" class="btn pri" id="exm-make">${items.some(i => i.type) ? '내 실수로 다시 만들기' : '내 실수로 만들기'}</button>` : ''}${done ? '<button type="button" class="btn" id="exm-uncheck">체크 모두 풀기</button>' : ''}</div></div>`;
      $('#exm-make') && ($('#exm-make').onclick = async () => {
        if (items.some(i => i.type) && !(await ask('지금 목록을 새로 만든 목록으로 바꾸시겠습니까? 직접 넣은 항목은 남겨 두겠습니다.', '바꾸기'))) return;
        const t = tally(R); const order = Object.entries(t.c).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
        const use = order.length ? order : ['read', 'mark', 'time'];
        edit(m => { m.check.items = [...use.flatMap(k => CHECKS[k].map(x => ({ t: x, type: k, done: false }))), ...m.check.items.filter(i => !i.type)]; m.check.made = today(); }); toast(order.length ? '많이 나온 실수 유형으로 목록을 만들었습니다' : '이유를 붙인 문항이 없어서 기본 목록으로 만들었습니다'); if (document.body.dataset.view === 'ex-mistake') mistakeView();
      });
      $('#exm-uncheck') && ($('#exm-uncheck').onclick = () => { edit(m => m.check.items.forEach(i => (i.done = false))); mistakeView(); });
      $('#exm-add').onsubmit = e => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (!v) return; edit(m => m.check.items.push({ t: v.slice(0, 60), done: false })); mistakeView(); $('#exm-add input')?.focus(); };
      $('#exm-checks')?.addEventListener('click', e => {
        const c = e.target.closest('[data-ci]'), d = e.target.closest('[data-cdel]');
        if (c) { const i = +c.dataset.ci, it = items[i]; let j = i; edit(m => { j = at(m.check.items, it, i); if (j >= 0) m.check.items[j].done = !it.done; }); mistakeView(); $(`[data-ci="${j}"]`)?.focus(); }
        const j = d ? at(misState().check.items, items[+d.dataset.cdel], +d.dataset.cdel) : -1; if (d && j < 0) return mistakeView();
        if (d) removeAt(() => { const now = misState(); return [now.check.items, () => { store.set(MIS_KEY, now); mistakeView(); }]; }, j);
      });
    }
    bindTabs();
  }

  // ═════════ 5. 시험 전날·당일 체크리스트 ═════════
  const DD_KEY = 'ex.dday';
  const DEF = {
    eve: ['수험표', '신분증', '컴퓨터용 사인펜', '수정테이프', '아날로그 시계', '샤프·연필과 지우개', '도시락과 물', '따뜻한 겉옷', '시험장 위치와 가는 길 확인', '알람 두 개 맞추기', '평소 시간에 잠들기'],
    day: ['아침 가볍게 먹기', '수험표·신분증 다시 확인', '반입 금지 물품은 공식 안내대로 정리', '여유 있게 출발하기', '시험 전 화장실 다녀오기', '쉬는 시간에 다음 과목 체크포인트 보기', '과목 끝날 때 마킹 다시 확인'],
  };
  // 2028부터는 통합사회(15:35)와 통합과학(16:30) 답안지·시각이 따로입니다. 2027까지로 정한 학생에게만 '4교시 탐구' 한 줄을 씁니다.
  const ddSys = () => obj(store.get('cfg', {})).sys === 'y27' ? 'y27' : 'y28';
  const defTT = (sys = ddSys()) => [['06:30', '일어나기'], ['07:20', '집에서 출발'], ['08:40', '1교시 국어'], ['10:30', '2교시 수학'], ['12:10', '점심 시간'], ['13:10', '3교시 영어'], ['14:50', '4교시 한국사'],
    ...(sys === 'y27' ? [['15:35', '4교시 탐구']] : [['15:35', '4교시 통합사회'], ['16:30', '4교시 통합과학']])].map(([time, label]) => ({ time, label }));
  let ddTab = 'eve', ttTimer = null;
  const ddState = () => {
    const s = obj(store.get(DD_KEY, {}));
    for (const k of ['eve', 'day']) s[k] = Array.isArray(s[k]) ? s[k].filter(isObj) : DEF[k].map(t => ({ t, done: false }));
    const hasTT = Array.isArray(s.tt);
    if (hasTT) s.tt = s.tt.filter(isObj);
    const matchesDefault = sys => {
      const expected = defTT(sys);
      return hasTT && s.tt.length === expected.length && s.tt.every((r, i) => r.time === expected[i].time && r.label === expected[i].label);
    };
    // Old checklist saves stored the default time table even when no row was edited.
    if (!hasTT || s.ttCustom !== true && (matchesDefault('y27') || matchesDefault('y28'))) {
      s.tt = defTT(); s.ttCustom = false; s.ttSys = ddSys();
    } else {
      s.ttCustom = true;
    }
    return s;
  };
  const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const toMin = s => (/^\d\d:\d\d$/.test(s || '') ? +s.slice(0, 2) * 60 + +s.slice(3) : null);
  function ddayView() {
    clearInterval(ttTimer); ttTimer = null;
    const s = ddState(), edit = fn => { const now = ddState(); fn(now, now[ddTab]); store.set(DD_KEY, now); }; // 저장할 때 다시 읽어 바꿀 곳만 고쳐요
    const top = head('시험 전날·당일 체크', 'tools') + seg('dt', [['eve', '전날 준비물'], ['day', '당일 아침'], ['tt', '당일 시간표']], ddTab);
    if (ddTab !== 'tt') {
      const L = s[ddTab]; const done = L.filter(i => i.done).length;
      app.innerHTML = top + `<div class="card"><div class="ch"><h3>${ddTab === 'eve' ? '전날 밤에 챙길 것' : '당일 아침에 할 것'}</h3><span class="muted">${done}/${L.length}</span></div>
        <div class="meter ex-meter"><i style="width:${L.length ? (done / L.length) * 100 : 0}%"></i></div>
        ${L.length ? `<ul class="ex-checks" id="exd-list">${L.map((it, i) => `<li><button type="button" class="ex-cb ${it.done ? 'on' : ''}" role="checkbox" aria-checked="${!!it.done}" data-ci="${i}">${icon('exCheck')}<span>${esc(it.t)}</span>${it.c ? '<em>내 항목</em>' : ''}</button><button type="button" class="iconbtn sm" data-cdel="${i}" aria-label="${esc(it.t)} 지우기">${icon('exTrash')}</button></li>`).join('')}</ul>` : '<p class="muted">항목이 없습니다. 아래에서 추가하거나 기본 목록을 되돌려 주세요.</p>'}
        ${L.length && done === L.length ? `<p class="ex-note ex-okt">${ddTab === 'eve' ? '다 챙겼습니다. 이제 푹 주무세요.' : '준비 끝입니다. 연습한 대로만 하면 됩니다.'}</p>` : ''}
        <form class="ex-addform" id="exd-add"><label class="ex-grow1"><span class="ex-sr">새 항목</span><input maxlength="40" placeholder="내 항목 추가 (예: 안경, 상비약)"></label><button class="btn" type="submit">추가</button></form>
        <div class="ex-actions"><button type="button" class="btn" id="exd-reset">체크 초기화</button><button type="button" class="btn" id="exd-def">기본 목록 되돌리기</button></div>
        <p class="muted ex-foot">반입할 수 있는 물품과 규칙은 해마다 바뀔 수 있습니다. 시험 전에 수험표와 공식 안내를 꼭 확인해 주세요.</p></div>`;
      $('#exd-list')?.addEventListener('click', e => {
        const c = e.target.closest('[data-ci]'), d = e.target.closest('[data-cdel]');
        if (c) { const i = +c.dataset.ci, it = L[i]; let j = i; edit((_, l) => { j = at(l, it, i); if (j >= 0) l[j].done = !it.done; }); ddayView(); $(`[data-ci="${j}"]`)?.focus(); }
        if (d) { const i = +d.dataset.cdel, it = L[i]; ask(`'${it.t}' 항목을 지우시겠습니까?`, '지우기').then(ok => { if (ok) { edit((_, l) => { const j = at(l, it, i); if (j >= 0) l.splice(j, 1); }); ddayView(); } }); }
      });
      $('#exd-add').onsubmit = e => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (!v) return; edit((_, l) => l.push({ t: v.slice(0, 40), done: false, c: 1 })); ddayView(); $('#exd-add input')?.focus(); };
      $('#exd-reset').onclick = () => ask('체크 표시를 모두 푸시겠습니까? 항목은 그대로 남습니다.', '초기화').then(ok => { if (ok) { edit((_, l) => l.forEach(i => (i.done = false))); ddayView(); toast('체크를 초기화했습니다'); } });
      $('#exd-def').onclick = () => ask('기본 항목을 되돌리시겠습니까? 내가 넣은 항목은 남기고 체크는 모두 풉니다.', '되돌리기').then(ok => { if (ok) { edit((now, l) => { now[ddTab] = [...DEF[ddTab].map(t => ({ t, done: false })), ...l.filter(i => i.c).map(i => ({ ...i, done: false }))]; }); ddayView(); } });
    } else {
      const T = s.tt.slice().sort((a, b) => (toMin(a.time) ?? 9999) - (toMin(b.time) ?? 9999));
      const upcoming = () => { const now = toMin(nowHM()); const next = T.find(r => toMin(r.time) != null && toMin(r.time) > now); return { now, next, left: next ? toMin(next.time) - now : 0 }; };
      const summary = ({ next, left }) => next ? `<span class="muted">지금 ${nowHM()} · 다음 일정</span><b>${esc(next.time)} ${esc(next.label || '일정')}</b><span class="ex-sub">${left >= 60 ? Math.floor(left / 60) + '시간 ' : ''}${left % 60}분 남았습니다</span>` : `<span class="muted">지금 ${nowHM()}</span><b>오늘 일정이 모두 지났습니다</b>`;
      const state = upcoming(); const { now, next } = state;
      app.innerHTML = top + `<div class="card ex-nextc">${summary(state)}</div>
        <div class="card"><div class="ch"><h3>당일 시간표 (앱 기준)</h3></div>
          <p class="muted">앱이 쓰는 기준으로 넣어 둔 예시입니다. 실제 입실·시험 시각은 수험표와 공식 안내로 꼭 확인하고 고쳐 주세요.</p>
          ${s.ttCustom && s.ttSys !== ddSys() ? '<p class="muted">직접 수정한 시간표입니다. 선택한 수능 연도와 일정이 맞는지 확인해 주세요.</p>' : ''}
          ${T.length ? `<ul class="ex-tt" id="exd-tt">${T.map(r => { const i = s.tt.indexOf(r); const past = toMin(r.time) != null && toMin(r.time) <= now; return `<li class="${r === next ? 'ex-now' : past ? 'ex-past' : ''}"><label><span class="ex-sr">시각</span><input type="time" data-ti="${i}" data-tf="time" value="${esc(r.time)}"></label><label class="ex-grow1"><span class="ex-sr">할 일</span><input maxlength="30" data-ti="${i}" data-tf="label" placeholder="할 일" value="${esc(r.label)}"></label><button type="button" class="iconbtn sm" data-tdel="${i}" aria-label="${esc(r.label || '일정')} 지우기">${icon('exTrash')}</button></li>`; }).join('')}</ul>` : '<p class="muted">일정이 없습니다. 추가하거나 예시 시간표를 되돌려 주세요.</p>'}
          <div class="ex-actions"><button type="button" class="btn" id="exd-tadd">${icon('exPlus')}일정 추가</button><button type="button" class="btn" id="exd-tdef">예시 시간표로 되돌리기</button></div></div>`;
      const box = $('#exd-tt'), card = $('.ex-nextc');
      const markCustom = x => { if (!x.ttCustom) x.ttSys = ddSys(); x.ttCustom = true; };
      const refresh = () => {
        if (!card?.isConnected) { clearInterval(ttTimer); ttTimer = null; return; }
        const state = upcoming(), html = summary(state);
        if (card.innerHTML !== html) card.innerHTML = html;
        box?.querySelectorAll('li').forEach(li => {
          const r = s.tt[+li.querySelector('[data-ti]').dataset.ti];
          li.classList.toggle('ex-now', r === state.next);
          li.classList.toggle('ex-past', r !== state.next && toMin(r.time) != null && toMin(r.time) <= state.now);
        });
      };
      if (card?.isConnected) ttTimer = setInterval(refresh, 1000);
      box?.addEventListener('change', e => { const t = e.target; if (t.dataset.ti == null) return;
        const i = +t.dataset.ti, was = s.tt[i], v = t.value.slice(0, 30); let j = -1;
        edit(now => { j = at(now.tt, was, i); if (j >= 0) { now.tt[j][t.dataset.tf] = v; markCustom(now); } });
        if (j !== i || t.dataset.tf === 'time') return ddayView(); // 다른 탭에서 줄이 바뀌었으면 새로 그려요
        was[t.dataset.tf] = v; markCustom(s); refresh();
      });
      box?.addEventListener('click', e => { const d = e.target.closest('[data-tdel]'); if (!d) return; const j = at(ddState().tt, s.tt[+d.dataset.tdel], +d.dataset.tdel); if (j < 0) return ddayView(); removeAt(() => { const now = ddState(); return [now.tt, () => { markCustom(now); now.ttSys ||= ddSys(); store.set(DD_KEY, now); ddayView(); }]; }, j); });
      $('#exd-tadd').onclick = () => { edit(now => { markCustom(now); now.tt.push({ time: '', label: '' }); }); ddayView(); $$('#exd-tt input[data-tf="time"]').pop()?.focus(); };
      $('#exd-tdef').onclick = () => ask('시간표를 예시로 되돌리시겠습니까? 고친 내용은 사라집니다.', '되돌리기').then(ok => { if (ok) { edit(now => { now.tt = defTT(); now.ttCustom = false; now.ttSys = ddSys(); }); ddayView(); } });
    }
    $$('[data-dt]').forEach(b => (b.onclick = () => { ddTab = b.dataset.dt; ddayView(); }));
  }

  // ═════════ 6. 시험 비교 ═════════
  function goalReview(records, reference) {
    if (reference.type === 'suneung') {
      if (!['y27', 'y28'].includes(reference.sys)) return '';
      if (reference.sys === 'y27' && ['국어', '수학'].includes(reference.subject) && !reference.choice) return '';
    } else if (reference.type !== 'naesin') return '';
    if (!records.some(r => arr(r.cp).length && sameExam(reference, r))) return '';
    // recs()는 잘못된 날짜와 빠진 오답 목록을 보정하므로 원본도 확인합니다.
    const raw = new Map(), skipped = obj(store.get('statSkip', {})), end = today(), start = api.addDays(end, -29);
    for (const r of arr(store.get('records', []))) {
      if (!isObj(r) || !['string', 'number'].includes(typeof r.id)) continue;
      const id = String(r.id);
      if (id.trim()) raw.set(id, raw.has(id) ? null : r);
    }
    const groups = new Map();
    for (const row of records.slice().reverse()) {
      const r = raw.get(String(row.id));
      if (!r || r.id !== row.id || r.subject !== row.subject || skipped[r.id] === true || !sameExam(reference, row)) continue;
      if (!isDay(r.date) || r.date < start || r.date > end || (r.choice != null && typeof r.choice !== 'string')) continue;
      if (!Array.isArray(r.cp) || !Array.isArray(r.wrong) || !Number.isSafeInteger(r.used) || !Number.isSafeInteger(r.limit) || r.used > r.limit) continue;
      const { total, right } = recordCountEvidence(r), wrong = recordWrongNumbers(r);
      if (right === null || wrong.length !== r.wrong.length || wrong.length + right !== total) continue;
      // 한 시험에 같은 목표가 여러 번 들어가도 한 번만 세고, 결과가 충돌하면 빼요.
      const goals = new Map();
      for (const c of r.cp) {
        if (!Number.isInteger(c?.q) || c.q < 1 || c.q > total) continue;
        if (!Number.isSafeInteger(c.min) || c.min < 1 || c.min * 60 >= r.limit || c.min * 60 > r.used) continue;
        const key = [c.q, c.min, r.limit].join('/');
        goals.set(key, goals.has(key) && goals.get(key)?.ok !== c.ok ? null : c);
      }
      for (const [key, c] of goals) {
        if (typeof c?.ok !== 'boolean') continue;
        if (!groups.has(key)) groups.set(key, []);
        const rows = groups.get(key);
        if (rows.length < 4) rows.push({ q: c.q, min: c.min, ok: c.ok, date: r.date, misses: wrong.filter(n => n <= c.q).length });
      }
    }
    // 최근에 측정한 목표 중 두 번 이상 응시한 첫 목표를 날짜순으로 보여 줍니다.
    const rows = [...groups.values()].find(list => list.length >= 2);
    if (!rows) return '';
    const { q, min } = rows[0];
    return `<section class="card ex-recap" aria-labelledby="exc-goal">
      <h3 id="exc-goal">${min}분 안에 ${q}번 도달 · ${rows.length}회 중 ${rows.filter(r => r.ok).length}회</h3>
      <p class="ex-note">B와 같은 구성 · 최근 30일 중 최대 4회 · 앞 ${q}문항의 최종 오답 수</p>
      <ol>${rows.reverse().map((r, i) => `<li><time datetime="${r.date}">${dayText(r.date)}${rows.some(o => o !== r && o.date === r.date) ? ` · ${i + 1}번째` : ''}</time><b class="${r.ok ? 'ex-okt' : ''}">${r.ok ? '도달' : '미도달'}</b><span>오답 ${r.misses}개</span></li>`).join('')}</ol>
      <p class="muted ex-foot">목표 시각까지 답을 표시한 가장 뒤 문항 번호가 기준입니다. 건너뛴 문항이 있어도 도달로 셉니다.</p>
    </section>`;
  }
  let cmp = { s: '', a: '', b: '' };
  function compareView() {
    const M = bySubject(); const subs = Object.keys(M).filter(s => M[s].length >= 2).sort((x, y) => (lastOf(M[y]).date > lastOf(M[x]).date ? 1 : -1));
    if (!subs.length) {
      app.innerHTML = head('시험 비교', 'tools') + empty('같은 과목 시험 기록이 두 개 이상 있어야 비교할 수 있습니다.', '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>');
      return;
    }
    if (!subs.includes(cmp.s)) cmp = { s: subs[0], a: '', b: '' };
    const L = M[cmp.s];
    // 옛 기록은 id가 숫자일 수 있어서 글자로 맞춰 비교해요 (고르는 칸의 값은 늘 글자)
    const idOf = r => String(r.id), byId = id => L.find(r => idOf(r) === id);
    if (!byId(cmp.a)) cmp.a = idOf(L[L.length - 2]);
    if (!byId(cmp.b) || cmp.b === cmp.a) cmp.b = idOf(idOf(lastOf(L)) !== cmp.a ? lastOf(L) : L.find(r => idOf(r) !== cmp.a));
    const A = byId(cmp.a), B = byId(cmp.b);
    const opt = sel => L.slice().reverse().map(r => `<option value="${esc(r.id)}" ${String(r.id) === sel ? 'selected' : ''}>${esc(recLabel(r))} · ${num(r.score)}점</option>`).join('');
    const pct = r => (r.max ? (num(r.score) / r.max) * 100 : 0);
    const row = (label, a, b, d, good, unit = '') => `<tr><th scope="row">${label}</th><td class="ex-num">${a}</td><td class="ex-num">${b}</td><td class="ex-num ${d == null || Math.abs(d) < 0.05 ? '' : (d > 0) === good ? 'ex-okt' : 'ex-bad'}">${d == null ? '-' : sign(d) + unit}</td></tr>`;
    // The same bounded, canonical question identities as the wrong-note list.
    // A leading zero or a duplicated legacy row is not a separate mistake.
    const wa = new Set(recordWrongNumbers(A)), wb = new Set(recordWrongNumbers(B));
    const both = [...wa].filter(q => wb.has(q)), onlyA = [...wa].filter(q => !wb.has(q)), onlyB = [...wb].filter(q => !wa.has(q));
    const ca=recordCountEvidence(A),cb=recordCountEvidence(B),knownTotal=ca.total!==null&&cb.total!==null,comparableWrong=knownTotal&&sameExam(A,B);
    const changedWrong=wa.size!==A.wrong.length||wb.size!==B.wrong.length;
    const qs = l => (l.length ? `<div class="ex-qs">${l.sort((x, y) => x - y).map(q => `<span>${esc(q)}</span>`).join('')}</div>` : '<p class="muted">없습니다</p>');
    const sameMax = A.max === B.max;
    const paceOk = Array.isArray(A.pace) && Array.isArray(B.pace) && A.pace.length && B.pace.length;
    app.innerHTML = head('시험 비교', 'tools') + `
      <div class="ex-chiprow" aria-label="과목">${subs.map(s => `<button type="button" class="chipb ${s === cmp.s ? 'on' : ''}" data-cs="${esc(s)}" aria-pressed="${s === cmp.s}">${esc(s)} <span class="ex-cnt">${M[s].length}</span></button>`).join('')}</div>
      <div class="card"><div class="ex-pick"><label>A 시험<select id="exc-a">${opt(cmp.a)}</select></label><button type="button" class="iconbtn ex-swap" id="exc-swap" aria-label="A와 B 바꾸기">${icon('exCompare')}</button><label>B 시험<select id="exc-b">${opt(cmp.b)}</select></label></div></div>
      <div class="card"><div class="ex-tablewrap" role="region" aria-label="두 시험 성적 비교" tabindex="0"><table class="ex-table ex-cmp"><thead><tr><th scope="col">항목</th><th class="ex-num">A</th><th class="ex-num">B</th><th class="ex-num">B − A</th></tr></thead><tbody>
        ${row('날짜', dayText(A.date), dayText(B.date), null)}
        ${row('점수', `${num(A.score)}/${num(A.max)}`, `${num(B.score)}/${num(B.max)}`, sameMax ? num(B.score) - num(A.score) : null, true)}
        ${row('득점률', r1(pct(A)) + '%', r1(pct(B)) + '%', pct(B) - pct(A), true, '%p')}
        ${row('맞은 수',ca.right===null?COUNT_UNCONFIRMED:`${ca.right}/${ca.total}`,cb.right===null?COUNT_UNCONFIRMED:`${cb.right}/${cb.total}`,ca.right!==null&&cb.right!==null&&comparableWrong?cb.right-ca.right:null,true)}
        ${row('틀린 수',wa.size,wb.size,comparableWrong?wb.size-wa.size:null,false)}
        ${row('걸린 시간', A.used ? fmt(A.used) : '-', B.used ? fmt(B.used) : '-', A.used && B.used ? (B.used - A.used) / 60 : null, false, '분')}
      </tbody></table></div>${sameMax ? '' : '<p class="muted">만점이 달라서 점수 차이 대신 득점률로 비교해 주세요.</p>'}</div>
      ${goalReview(L, B)}
      <div class="card"><div class="ch"><h3>틀린 문항 겹침</h3></div>
        <div class="ex-ov"><div><h4>둘 다 틀림 <span class="ex-cnt">${both.length}</span></h4>${qs(both)}</div><div><h4>A에서만 <span class="ex-cnt">${onlyA.length}</span></h4>${qs(onlyA)}</div><div><h4>B에서만 <span class="ex-cnt">${onlyB.length}</span></h4>${qs(onlyB)}</div></div>
        <p class="muted ex-foot">번호가 같아도 시험지가 다르면 다른 문제입니다.${!comparableWrong?' 시험 조건이 다르거나 문항 수가 확인되지 않아 번호 겹침은 단순 참고이며 틀린 수 차이는 계산하지 않습니다.':''}${changedWrong?' 중복되거나 범위를 벗어난 번호는 제외했습니다.':''}${!knownTotal?' 문항 수 미확인 기록은 1~200번의 확인 가능한 번호만 표시합니다.':''}</p></div>
      ${paceOk ? `<div class="card"><div class="ch"><h3>구간별 걸린 시간</h3></div><div class="ex-tablewrap" role="region" aria-label="구간별 시간 비교" tabindex="0"><table class="ex-table"><thead><tr><th>구간</th><th class="ex-num">A</th><th class="ex-num">B</th></tr></thead><tbody>${A.pace.map(p => { const q = B.pace.find(x => isObj(x) && isObj(p) && x.s === p.s && x.e === p.e); return isObj(p) ? `<tr><td>${esc(p.s)}~${esc(p.e)}번</td><td class="ex-num">${p.sec == null ? '-' : fmt(p.sec)}</td><td class="ex-num">${isObj(q) && q.sec != null ? fmt(q.sec) : '-'}</td></tr>` : ''; }).join('')}</tbody></table></div></div>` : ''}`;
    $$('[data-cs]').forEach(b => (b.onclick = () => { cmp = { s: b.dataset.cs, a: '', b: '' }; compareView(); }));
    $('#exc-a').onchange = e => { if (e.target.value === cmp.b) { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; } else cmp.a = e.target.value; compareView(); };
    $('#exc-b').onchange = e => { if (e.target.value === cmp.a) { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; } else cmp.b = e.target.value; compareView(); };
    $('#exc-swap').onclick = () => { cmp = { s: cmp.s, a: cmp.b, b: cmp.a }; compareView(); $('#exc-swap')?.focus(); };
  }
}
