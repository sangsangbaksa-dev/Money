// 시험 비교 화면. 선택은 이 화면에서만 보관하며 저장된 기록을 수정하지 않습니다.
import { sameExam, recordCountEvidence, COUNT_UNCONFIRMED } from '../lib/exam-record.js';
import { recordWrongNumbers } from '../lib/note-record.js';
import { lapReview } from './lap-compare.js';

export function examComparison(api, bySubject, recLabel) {
  const { store, app, $, $$, esc, icon, head, today, fmt, num, isObj, isDay, dayText } = api;
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (isObj(v) ? v : {});
  const lastOf = l => l[l.length - 1];
  const r1 = v => Math.round(v * 10) / 10;
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(r1(v));
  const empty = (msg, btn = '') => `<div class="card ex-empty"><p>${msg}</p>${btn}</div>`;

  // 선택 칸과 통계 제외 목록 모두 글자로 된 ID를 씁니다. 두 시험을 구분할 수 있는 기록만 비교합니다.
  function comparisonSource() {
    const subjects = bySubject(), raw = new Map();
    const key = r => typeof r?.id === 'string' || Number.isFinite(r?.id) ? String(r.id) : '';
    for (const r of arr(store.get('records', []))) {
      const id = key(r);
      if (id.trim() && !/[\r\n\0]/.test(id)) raw.set(id, raw.has(id) ? null : r);
    }
    let excluded = 0;
    for (const subject of Object.keys(subjects)) {
      const list = subjects[subject];
      subjects[subject] = list.filter(r => raw.get(key(r)));
      excluded += list.length - subjects[subject].length;
    }
    const notice = excluded ? `시험을 구분할 수 없는 기록 ${excluded}개는 비교에서 제외했습니다. 원본 기록은 그대로입니다.` : '';
    return { subjects, raw, notice };
  }
  function goalReview(records, reference, raw, order) {
    if (reference.type === 'suneung') {
      if (!['y27', 'y28'].includes(reference.sys)) return '';
      if (reference.sys === 'y27' && ['국어', '수학'].includes(reference.subject) && (typeof reference.choice !== 'string' || !reference.choice.trim())) return '';
    } else if (reference.type !== 'naesin') return '';
    if (!records.some(r => arr(r.cp).length && sameExam(reference, r))) return '';
    // recs()는 잘못된 날짜와 빠진 오답 목록을 보정하므로 원본도 확인합니다.
    const skipped = obj(store.get('statSkip', {})), end = today(), start = api.addDays(end, -29);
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
        if (rows.length < 4) rows.push({ id: r.id, limit: r.limit, q: c.q, min: c.min, ok: c.ok, date: r.date, misses: wrong.filter(n => n <= c.q).length });
      }
    }
    // 최근에 측정한 목표 중 두 번 이상 응시한 첫 목표를 날짜순으로 보여 줍니다.
    const rows = [...groups.values()].find(list => list.length >= 2);
    if (!rows) return '';
    const { q, min, limit } = rows[0];
    const duration = Math.floor(limit / 60) + '분' + (limit % 60 ? ' ' + limit % 60 + '초' : '');
    const counted = rows.some(r => r.id === reference.id) ? 'B 시험 포함' : 'B 시험 제외';
    const subject = [reference.subject, reference.choice].filter(Boolean).map(esc).join(' · ');
    return `<section class="card ex-recap" aria-labelledby="exc-goal">
      <h3 id="exc-goal">${min}분 안에 ${q}번 도달 · ${rows.length}회 중 ${rows.filter(r => r.ok).length}회</h3>
      <p class="ex-note">${subject} · 제한 ${duration} · ${counted}<br>최근 30일 중 최대 4회 · 앞 ${q}문항의 최종 오답 수</p>
      <ol>${rows.reverse().map(r => `<li><time datetime="${r.date}">${dayText(r.date)}${order.has(r.id) ? ' · ' + order.get(r.id) : ''}</time><b class="${r.ok ? 'ex-okt' : ''}">${r.ok ? '도달' : '미도달'}</b><span>오답 ${r.misses}개</span></li>`).join('')}</ol>
      <p class="muted ex-foot">목표 시각까지 답을 표시한 가장 뒤 문항 번호가 기준입니다. 건너뛴 문항이 있어도 도달로 셉니다.</p>
    </section>`;
  }
  let cmp = { s: '', a: '', b: '' };
  return function compareView(entry, refreshing = false) {
    const { subjects: M, raw, notice } = comparisonSource();
    const back = entry?.from === 'records' ? 'records' : 'tools';
    const picked = back === 'records' && typeof entry.subject === 'string' ? entry.subject : '';
    const subs = Object.keys(M).filter(s => M[s].length >= 2).sort((x, y) => lastOf(M[y]).date.localeCompare(lastOf(M[x]).date));
    // 분석에서 보던 과목이 한 번뿐이라도 관계없는 과목으로 바꾸지 않습니다.
    if (picked && !subs.includes(picked)) subs.unshift(picked);
    if (!subs.includes(cmp.s) || (!refreshing && picked && picked !== cmp.s)) cmp = { s: picked || subs[0] || '', a: '', b: '' };
    const L = arr(M[cmp.s]);
    const subjects = subs.length ? `<div class="ex-chiprow" aria-label="과목">${subs.map(s => `<button type="button" class="chipb ${s === cmp.s ? 'on' : ''}" data-cs="${esc(s)}" aria-pressed="${s === cmp.s}">${esc(s)} <span class="ex-cnt">${arr(M[s]).length}</span></button>`).join('')}</div>` : '';
    const redraw = selector => { compareView(entry, true); $(selector)?.focus({ preventScroll: true }); };
    const bindSubjects = () => $$('[data-cs]').forEach(b => (b.onclick = () => {
      if (cmp.s === b.dataset.cs) return;
      cmp = { s: b.dataset.cs, a: '', b: '' };
      redraw('.ex-chiprow [aria-pressed=true]');
    }));
    if (L.length < 2) {
      const single = picked ? L[0] : Object.values(M).flat().filter(r => arr(r.laps).length).sort((a, b) => b.date.localeCompare(a.date))[0];
      const next = !notice && single && lapReview(api, [single], single, raw);
      const missing = notice ? notice + ' 같은 과목에서 구분되는 시험 두 개가 필요합니다.' :
        picked ? '이 과목에서 점수와 만점을 확인할 수 있는 기록이 두 개 이상 필요합니다.' : '같은 과목 시험 기록이 두 개 이상 있어야 비교할 수 있습니다.';
      app.innerHTML = head('시험 비교', back) + subjects + empty(next || missing, '<button type="button" class="btn pri" data-go="setup">시험 보러 가기</button>');
      bindSubjects();
      return;
    }
    // 옛 기록은 id가 숫자일 수 있어서 글자로 맞춰 비교해요 (고르는 칸의 값은 늘 글자)
    const idOf = r => String(r.id), byId = id => L.find(r => idOf(r) === id);
    const latestExcept = id => idOf(idOf(lastOf(L)) === id ? L[L.length - 2] : lastOf(L));
    if (!byId(cmp.b) || cmp.b === cmp.a) cmp.b = latestExcept(cmp.a);
    if (!byId(cmp.a)) cmp.a = latestExcept(cmp.b);
    const A = byId(cmp.a), B = byId(cmp.b);
    // 같은 날 본 시험은 선택 칸과 회고에 같은 번호를 붙여요. 번호는 기록에 저장하지 않습니다.
    const days = new Map(), order = new Map();
    for (const r of L) {
      if (!days.has(r.date)) days.set(r.date, []);
      days.get(r.date).push(r.id);
    }
    for (const ids of days.values()) if (ids.length > 1) ids.forEach((id, i) => order.set(id, '기록 ' + (i + 1)));
    const opt = sel => L.slice().reverse().map(r => {
      const prefix = order.has(r.id) ? order.get(r.id) + ' · ' : '';
      return `<option value="${esc(r.id)}" ${idOf(r) === sel ? 'selected' : ''}>${prefix}${esc(recLabel(r))} · ${num(r.score)}점</option>`;
    }).join('');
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
    app.innerHTML = head('시험 비교', back) + `
      ${notice ? `<p class="muted ex-foot">${notice}</p>` : ''}
      ${subjects}
      <div class="card"><div class="ex-pick"><label>A 시험<select id="exc-a">${opt(cmp.a)}</select></label><button type="button" class="iconbtn ex-swap" id="exc-swap" aria-label="A와 B 바꾸기">${icon('exCompare')}</button><label>B 시험<select id="exc-b">${opt(cmp.b)}</select></label></div></div>
      <div class="card"><div class="ex-tablewrap" role="region" aria-label="두 시험 성적 비교" tabindex="0"><table class="ex-table ex-cmp"><thead><tr><th scope="col">항목</th><th class="ex-num">A</th><th class="ex-num">B</th><th class="ex-num">B − A</th></tr></thead><tbody>
        ${row('날짜', dayText(A.date), dayText(B.date), null)}
        ${row('점수', `${num(A.score)}/${num(A.max)}`, `${num(B.score)}/${num(B.max)}`, sameMax ? num(B.score) - num(A.score) : null, true)}
        ${row('득점률', r1(pct(A)) + '%', r1(pct(B)) + '%', pct(B) - pct(A), true, '%p')}
        ${row('맞은 수',ca.right===null?COUNT_UNCONFIRMED:`${ca.right}/${ca.total}`,cb.right===null?COUNT_UNCONFIRMED:`${cb.right}/${cb.total}`,ca.right!==null&&cb.right!==null&&comparableWrong?cb.right-ca.right:null,true)}
        ${row('틀린 수',wa.size,wb.size,comparableWrong?wb.size-wa.size:null,false)}
        ${row('걸린 시간', A.used ? fmt(A.used) : '-', B.used ? fmt(B.used) : '-', A.used && B.used ? (B.used - A.used) / 60 : null, false, '분')}
      </tbody></table></div>${sameMax ? '' : '<p class="muted">만점이 달라서 점수 차이 대신 득점률로 비교해 주세요.</p>'}</div>
      ${lapReview(api, L, B, raw, order, cmp.q)}
      ${goalReview(L, B, raw, order)}
      <div class="card"><div class="ch"><h3>틀린 문항 겹침</h3></div>
        <div class="ex-ov"><div><h4>둘 다 틀림 <span class="ex-cnt">${both.length}</span></h4>${qs(both)}</div><div><h4>A에서만 <span class="ex-cnt">${onlyA.length}</span></h4>${qs(onlyA)}</div><div><h4>B에서만 <span class="ex-cnt">${onlyB.length}</span></h4>${qs(onlyB)}</div></div>
        <p class="muted ex-foot">번호가 같아도 시험지가 다르면 다른 문제입니다.${!comparableWrong?' 시험 조건이 다르거나 문항 수가 확인되지 않아 번호 겹침은 단순 참고이며 틀린 수 차이는 계산하지 않습니다.':''}${changedWrong?' 중복되거나 범위를 벗어난 번호는 제외했습니다.':''}${!knownTotal?' 문항 수 미확인 기록은 1~200번의 확인 가능한 번호만 표시합니다.':''}</p></div>
      ${paceOk ? `<div class="card"><div class="ch"><h3>구간별 걸린 시간</h3></div><div class="ex-tablewrap" role="region" aria-label="구간별 시간 비교" tabindex="0"><table class="ex-table"><thead><tr><th>구간</th><th class="ex-num">A</th><th class="ex-num">B</th></tr></thead><tbody>${A.pace.map(p => { const q = B.pace.find(x => isObj(x) && isObj(p) && x.s === p.s && x.e === p.e); return isObj(p) ? `<tr><td>${esc(p.s)}~${esc(p.e)}번</td><td class="ex-num">${p.sec == null ? '-' : fmt(p.sec)}</td><td class="ex-num">${isObj(q) && q.sec != null ? fmt(q.sec) : '-'}</td></tr>` : ''; }).join('')}</tbody></table></div></div>` : ''}`;
    bindSubjects();
    for (const [side, other] of [['a', 'b'], ['b', 'a']]) {
      const selector = '#exc-' + side;
      $(selector).onchange = e => {
        if (e.target.value === cmp[other]) cmp[other] = cmp[side];
        cmp[side] = e.target.value;
        redraw(selector);
      };
    }
    const point = $('#exc-lap-q');
    if (point) point.onchange = () => { cmp.q = Number(point.value); redraw('#exc-lap-q'); };
    $('#exc-swap').onclick = () => { [cmp.a, cmp.b] = [cmp.b, cmp.a]; redraw('#exc-swap'); };
  };
}
