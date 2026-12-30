import {hasVerifiedScore} from '../../lib/exam-record.js';
// 주간 공부 리포트: 이번 주(월~일)와 지난주를 나란히 보고, 다음 주에 할 일 3가지를 골라 줘요
// 읽기만 해요(저장 안 함): 'study'(공부 시간) · 'records'(시험) · 'blank'(백지 복습) · 'psets'(문제집) · 'reflect'(하루 돌아보기) · 'syllabus'(진도)
// 무료: 요약 한 줄과 이번 주 칸. 플러스: 지난주 비교와 다음 주 제안(무료는 흐린 자리만 보이고 실제 값은 그리지 않아요)
export function register(api) {
  const { store, app, esc, head, today, addDays, isObj, isDay, md } = api;
  const arr = v => (Array.isArray(v) ? v : []);
  const n0 = v => (Number.isFinite(+v) ? +v : 0);
  const safe = (fn, dflt) => { try { return fn(); } catch { return dflt; } };
  const inR = (d, a, b) => isDay(d) && d >= a && d <= b;
  // 점수를 확인했고 '통계에서 빼기'를 하지 않은 기록만 평균과 약한 과목에 써요
  const scored = list => { const skip = store.get('statSkip', {}); return list.filter(r => hasVerifiedScore(r) && skip?.[r.id] !== true); };
  const avg = l => (l.length ? Math.round(l.reduce((a, x) => a + x, 0) / l.length) : null);
  const hm = m => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);

  api.addIcon('wk-report', '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16"/><path d="M8 13v4M12 12v5M16 14v3"/>');

  // 이번 주 월요일 (today()는 'YYYY-MM-DD')
  const wday = t => { const [y, m, d] = t.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; }; // 월 0 ~ 일 6
  const monday = () => { const t = today(); return addDays(t, -wday(t)); };

  // 한 주(a~b)의 숫자 묶음. 저장값이 깨져 있어도 빈 값으로 넘어가요
  function stats(a, b) {
    const tot = Object.entries(safe(() => api.dayTotals(15), {})).filter(([d]) => inR(d, a, b));
    const sec = tot.reduce((s, [, v]) => s + Math.max(0, n0(v)), 0);
    const days = tot.filter(([, v]) => n0(v) >= 600).length; // 공부 탭·주간 리포트 타일과 같은 기준(10분 이상)
    const ex = safe(() => api.recs().filter(r => inR(r.date, a, b)), []);
    const exPct = avg(scored(ex).map(r => Math.min(100, Math.max(0, r.score / r.max * 100))));
    const bl = safe(() => arr(store.get('blank', [])).filter(x => isObj(x) && inR(x.d, a, b)).map(x => Math.min(100, Math.max(0, n0(x.score)))), []);
    let pn = 0, pok = 0;
    safe(() => { const d = store.get('psets', {}); arr(isObj(d) ? d.sets : []).filter(isObj).forEach(s => arr(s.logs).forEach(l => { if (isObj(l) && inR(l.d, a, b)) { const n = Math.max(0, n0(l.n)); pn += n; pok += Math.min(n, Math.max(0, n0(l.ok))); } })); });
    const rf = safe(() => { const r = store.get('reflect', {}); return isObj(r) ? Object.keys(r).filter(k => inR(k, a, b) && isObj(r[k])).length : 0; }, 0);
    const un = safe(() => { const d = store.get('syllabus', {}); let c = 0; arr(isObj(d) ? d.books : []).filter(isObj).forEach(bk => arr(bk.units).forEach(u => { if (isObj(u) && inR(u.done, a, b)) c++; })); return c; }, 0);
    return { min: Math.round(sec / 60), days, studyUnknown:!!api.studyCoverage?.(a,b).incomplete, ex: ex.length, exPct, bl: bl.length, blAvg: avg(bl), pn, pRate: pn ? Math.round(pok / pn * 100) : null, rf, un };
  }

  // 표의 줄: [이름, 값 → 글자, 비교할 숫자, 높을수록 좋은지]
  const ROWS = [
    ['공부 시간', s => s.studyUnknown?(s.min?'확인 '+hm(s.min):'시간 미확인'):hm(s.min), s => s.min, '분'],
    ['공부한 날', s => s.studyUnknown?'확인 '+s.days+'일':`${s.days}일`, s => s.days, '일'],
    ['시험 기록', s => `${s.ex}번${s.exPct != null ? ` · 평균 ${s.exPct}%` : ''}`, s => s.ex, '번'],
    ['백지 복습', s => `${s.bl}장${s.blAvg != null ? ` · 평균 ${s.blAvg}%` : ''}`, s => s.bl, '장'],
    ['문제집', s => `${s.pn}문항${s.pRate != null ? ` · 정답률 ${s.pRate}%` : ''}`, s => s.pn, '문항'],
    ['하루 돌아보기', s => `${s.rf}일`, s => s.rf, '일'],
    ['진도 끝낸 단원', s => `${s.un}개`, s => s.un, '개'],
  ];
  // 화면낭독기는 +·− 기호를 건너뛸 수 있어서 '늘었습니다/줄었습니다'를 숨은 글자로 덧붙여요
  const diff = (a, b, unit) => { const d = a - b; return d === 0 ? '<span class="wk-eq">같습니다</span>' : `<span class="${d > 0 ? 'wk-up' : 'wk-down'}">${d > 0 ? '+' : '−'}${unit === '분' ? hm(Math.abs(d)) : Math.abs(d) + unit}<span class="wk-sr"> ${d > 0 ? '늘었습니다' : '줄었습니다'}</span></span>`; };

  // 다음 주 제안: 기록에서 바로 고칠 수 있는 것부터 최대 3개
  // same: 지난주 같은 요일까지(월~오늘과 같은 길이). 주중에 덜 끝난 이번 주를 지난주 전체와 견주지 않게 해요
  function suggest(cur, prev, a, pa, same = prev) {
    const out = [];
    safe(() => { // 1) 백지 점수가 낮은 주제 (주제별 가장 최근 점수)
      const m = Object.create(null);
      arr(store.get('blank', [])).filter(x => isObj(x) && isDay(x.d) && x.topic).forEach(x => { const k = String(x.topic).slice(0, 60); if (!m[k] || m[k].d <= x.d) m[k] = x; });
      const low = Object.values(m).filter(x => n0(x.score) < 70).sort((p, q) => n0(p.score) - n0(q.score)).slice(0, 2);
      if (low.length) out.push({ t: '백지 다시 쓰기', d: `${low.map(x => `'${esc(String(x.topic).slice(0, 60))}'(${Math.round(n0(x.score))}%)`).join(', ')}를 교재 덮고 한 번 더 씁니다. 70%를 넘기면 목록에서 빠집니다.`, go: 'st-blank' });
    });
    safe(() => { // 2) 정답률이 떨어진 문제집
      const d = store.get('psets', {}); let worst = null;
      arr(isObj(d) ? d.sets : []).filter(isObj).forEach(s => {
        const r = (from, to) => { let n = 0, ok = 0; arr(s.logs).forEach(l => { if (isObj(l) && inR(l.d, from, to)) { const k = Math.max(0, n0(l.n)); n += k; ok += Math.min(k, Math.max(0, n0(l.ok))); } }); return n >= 5 ? Math.round(ok / n * 100) : null; };
        const now = r(a, addDays(a, 6)), was = r(pa, addDays(pa, 6));
        if (now != null && was != null && was - now >= 8 && (!worst || was - now > worst.drop)) worst = { name: String(s.name || '문제집').slice(0, 40), now, was, drop: was - now };
      });
      if (worst) out.push({ t: '문제집 속도 줄이기', d: `${esc(worst.name)} 정답률이 지난주 ${worst.was}%에서 이번 주 ${worst.now}%로 떨어졌습니다. 새 문항보다 이번 주 틀린 문항을 먼저 다시 풉니다.`, go: 'st-sets' });
    });
    safe(() => { // 3) 시험에서 가장 약한 과목 (최근 2주)
      const by = Object.create(null);
      scored(api.recs().filter(r => inR(r.date, pa, today()))).forEach(r => { const k = String(r.subject || '시험').slice(0, 20); (by[k] = by[k] || []).push(r.score / r.max * 100); });
      const w = Object.entries(by).map(([k, l]) => [k, avg(l)]).sort((p, q) => p[1] - q[1])[0];
      if (w && Object.keys(by).length > 1 && w[1] < 80) out.push({ t: `${esc(w[0])} 먼저`, d: `최근 2주 시험에서 ${esc(w[0])} 평균이 ${w[1]}%로 가장 낮습니다. 다음 주 첫 공부를 ${esc(w[0])} 오답 정리로 시작합니다.`, go: 'notes' });
      else if (!cur.ex && !prev.ex) out.push({ t: '실전 한 번', d: '2주 동안 시험 기록이 없습니다. 다음 주에 시간 재고 한 회분을 풉니다.', go: 'home' });
    });
    if (out.length < 3 && !cur.studyUnknown&&!prev.studyUnknown&&!same.studyUnknown&&cur.min < same.min && same.min >= 60) { const goal = Math.ceil(prev.min / 7 / 10) * 10; out.push({ t: '공부 시간 되찾기', d: `이번 주 공부 시간이 지난주${same === prev ? '' : ' 같은 요일까지'}보다 ${hm(same.min - cur.min)} 적습니다. 다음 주는 하루 ${hm(goal)}을 목표로 잡아 보세요.`, go: 'study' }); }
    if (out.length < 3 && cur.rf < 4) out.push({ t: '하루 돌아보기 4일', d: `이번 주 돌아본 날이 ${cur.rf}일입니다. 자기 전 세 줄만 적어도 헷갈린 것이 쌓이지 않습니다.`, go: 'st-reflect' });
    if (out.length < 3) { const due = safe(() => (typeof api.syllabusDue === 'function' ? n0(api.syllabusDue()) : 0), 0); if (due) out.push({ t: '밀린 복습', d: `오늘까지 복습할 단원이 ${due}개 있습니다. 진도보다 복습을 먼저 끝냅니다.`, go: 'syllabus' }); }
    return out.slice(0, 3);
  }

  // 합치기: 지난주와 비교는 '주간 공부 리포트'(study3 st-report) 안에 들어가요. false로 바꾸면 예전처럼 따로 된 도구로 돌아가요
  const MERGED = true;

  function parts() {
    const a = monday(), b = addDays(a, 6), pa = addDays(a, -7), pb = addDays(a, -1), plus = !!safe(() => api.isPlus(), false);
    const cur = stats(a, today()), prev = plus ? stats(pa, pb) : null;
    const el = wday(today()); // 월요일부터 며칠째(0~6)
    const same = prev && el < 6 ? stats(pa, addDays(pa, el)) : prev, sw = same === prev ? '지난주' : '지난주 같은 요일까지';
    const extra = [cur.ex && `시험 ${cur.ex}번`, cur.bl && `백지 ${cur.bl}장`, cur.pn && `문제집 ${cur.pn}문항`, cur.rf && `하루 돌아보기 ${cur.rf}일`, cur.un && `진도 ${cur.un}단원`].filter(Boolean).join(' · ');
    const cmp = same && (cur.studyUnknown||same.studyUnknown)?' 공부 시간 기록 일부 미확인으로 비교를 보류합니다.':same ? (cur.min === same.min ? ` 공부 시간은 ${sw}와 같습니다.` : ` ${sw}보다 ${hm(Math.abs(cur.min - same.min))} ${cur.min > same.min ? '더' : '덜'} 했습니다.`) : '';
    const summary = cur.studyUnknown?(cur.min?'이번 주 확인 '+hm(cur.min):'공부 시간 미확인')+' · 일부 기록 미확인. 비교를 보류합니다.':cur.min || extra
      ? (cur.min ? `이번 주는 ${cur.days ? `${cur.days}일 동안 ` : ''}${hm(cur.min)} 공부했습니다${extra ? ` · ${extra}` : ''}.` : `이번 주 공부 시간 기록은 아직 없고, ${extra} 기록이 있습니다.`) + cmp
      : '이번 주 기록이 아직 없습니다. 공부 시간을 재거나 시험·백지·문제집을 기록하면 여기에 모입니다.';
    const blur = '<span class="wk-ph" aria-hidden="true">00시간 00분</span><span class="wk-sr">플러스에서 보입니다</span>';
    const rows = ROWS.map((r,i)=>[...r,i]).filter(([, , val,,i]) => val(cur) || (prev && val(prev)) || i<2&&(cur.studyUnknown||prev?.studyUnknown)).map(([name, txt, val, unit,i]) => `<tr><th scope="row">${name}</th><td>${txt(cur)}</td>${plus ? `<td>${txt(prev)}</td><td>${i<2&&(cur.studyUnknown||prev.studyUnknown)?'비교 보류':diff(val(cur), val(prev), unit)}</td>` : `<td>${blur}</td><td>${blur}</td>`}</tr>`).join('');
    const sg = plus ? suggest(cur, prev, a, pa, same) : [];
    const sugHtml = plus
      ? (sg.length ? `<ol class="wk-sg">${sg.map(x => `<li><div><b>${x.t}</b><p>${x.d}</p></div><button class="btn" data-go="${esc(x.go)}" aria-label="${x.t} 열기">열기</button></li>`).join('')}</ol>`
        : '<p class="muted">이번 주 기록이 더 쌓이면 다음 주에 할 일을 골라 드립니다.</p>')
      : `<ol class="wk-sg wk-lock" aria-hidden="true">${['백지 점수가 낮은 주제', '정답률이 떨어진 문제집', '가장 약한 과목'].map(t => `<li><div><b>${t}</b><p class="wk-ph">지난주와 비교해서 다음 주에 먼저 할 일을 골라 드립니다.</p></div></li>`).join('')}</ol>`;

    const table = `<section class="card"><div class="ch"><h3>이번 주와 지난주 (${md(a)} ~ ${md(b)})</h3>${plus ? '' : '<span class="muted">지난주 칸은 플러스</span>'}</div>
      ${rows ? `<div class="wk-tw"><table class="wk-t"><caption class="wk-sr">이번 주와 지난주 기록 비교</caption><thead><tr><th scope="col">항목</th><th scope="col">이번 주</th><th scope="col">지난주</th><th scope="col">변화</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">두 주 모두 기록이 없습니다.</p>'}
      <p class="muted wk-note">${plus ? '이번 주는 월요일부터 오늘까지, 지난주는 월요일부터 일요일까지 한 주 전체 기록입니다. 변화는 두 칸의 차이입니다.' : '월요일부터 오늘까지 기록입니다.'}</p></section>`;
    const next = `<section class="card"><div class="ch"><h3>다음 주에 할 일</h3></div>${sugHtml}
      ${plus ? '' : '<p class="muted wk-why">지난주와 비교한 변화와 내 기록에 맞춘 다음 주 할 일 3가지는 플러스에서 보입니다.</p><button class="btn" data-go="plus" data-plusk="weekly">플러스로 전체 보기</button>'}</section>`;
    return { a, b, summary, table, next };
  }

  function view() {
    const p = parts();
    app.innerHTML = head('지난주와 비교') + `
    <p class="muted ln-lead">월요일부터 일요일까지 한 주 동안 쌓인 기록을 모아 봅니다. ${md(p.a)}부터 ${md(p.b)}까지입니다.</p>
    <section class="card wk-sum"><p>${p.summary}</p></section>${p.table}${p.next}`;
  }

  api.addView('st-weekly', view, 'study'); // 예전 링크는 그대로 열려요
  if (MERGED) api.weeklyParts = () => safe(parts, null);
  else api.addTool({ id: 'st-weekly', view: 'st-weekly', group: 'study', icon: 'wk-report', title: '지난주와 비교', sub: '이번 주와 지난주를 나란히, 다음 주에 할 일 제안' });
}
