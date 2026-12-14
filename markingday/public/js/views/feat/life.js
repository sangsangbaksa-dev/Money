// 마킹데이 기능 모듈: life (마음·생활)
// 컨디션 일지, 생활 리듬, 긴장 풀기 호흡, 한 줄 다짐·회고, 성장 카드, 데이터 관리
export function register(api) {
  const { store, app, $, $$, esc, head, toast, ask, recs, studyLog, goalsData, today, ymd, addDays, dayDiff, hm, pad, num, isObj, isDay } = api;

  api.addIcon('lf-mood', '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><path d="M9 9.5h.01M15 9.5h.01"/>');
  api.addIcon('lf-moon', '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>');
  api.addIcon('lf-wind', '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h7"/>');
  api.addIcon('lf-book', '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>');
  api.addIcon('lf-share', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 15 3-3 2 2 3-4"/>');
  api.addIcon('lf-db', '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>');

  const V = (name, fn, ic, title, sub) => {
    api.addView(name, fn, 'home');
    api.addTool({ id: name, view: name, group: 'life', icon: ic, title, sub });
  };
  V('lf-mood', moodView, 'lf-mood', '컨디션 일지', '기분·수면·집중도를 공부 시간과 함께 봐요');
  V('lf-sleep', sleepView, 'lf-moon', '생활 리듬', '기상·취침 목표를 정하고 지킨 날을 세요');
  V('lf-breath', breathView, 'lf-wind', '긴장 풀기 호흡', '시험 전 4-7-8·박스 호흡을 따라 해요');
  V('lf-diary', diaryView, 'lf-book', '한 줄 다짐·회고', '하루 한 줄, 지난달·작년의 나와 비교해요');
  V('lf-share', shareView, 'lf-share', '성장 카드', '점수 변화·공부 시간을 이미지로 저장해요');
  V('lf-backup', backupView, 'lf-db', '데이터 관리', '백업·복원, 시험 기록 CSV 내보내기');

  // ───────── 공통 도우미 ─────────
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const studyByDay = () => { const m = {}; studyLog().forEach(x => { m[x.date] = (m[x.date] || 0) + x.sec; }); return m; };
  const lastDays = n => { const t = today(); return Array.from({ length: n }, (_, i) => addDays(t, i - n + 1)); };
  const md = d => { const [, m, dd] = d.split('-'); return `${+m}/${+dd}`; };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const wd = d => { const [y, m, dd] = d.split('-').map(Number); return WD[new Date(y, m - 1, dd).getDay()]; };
  const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
  const r1 = x => Math.round(x * 10) / 10;
  const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? (+m[1]) * 60 + (+m[2]) : null; };
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  const shiftMonth = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(y, m - 1 + n, 1); const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); return ymd(new Date(t.getFullYear(), t.getMonth(), Math.min(dd, last))); };
  const empty = text => `<div class="empty lf-empty"><p>${text}</p></div>`;
  const dayTitle = d => d === today() ? '오늘' : `${md(d)} (${wd(d)})`;

  // ───────── 1. 컨디션 일지 ─────────
  const MOOD = ['', '아주 나쁨', '나쁨', '보통', '좋음', '아주 좋음'];
  const FOCUS = ['', '거의 못 함', '자주 흐트러짐', '보통', '잘 됨', '아주 잘 됨'];
  const moodData = () => { const o = obj('lf.mood'); const r = {}; Object.keys(o).forEach(k => { if (isDay(k) && isObj(o[k])) r[k] = o[k]; }); return r; };
  const hasSleep = e => e && e.s != null && e.s !== '' && Number.isFinite(+e.s);

  function scale5(name, label, val, words) {
    return `<fieldset class="lf-scale"><legend>${label}</legend><div class="lf-scalebtns" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map(i => `<button type="button" role="radio" aria-checked="${val === i}" class="${val === i ? 'on' : ''}" data-${name}="${i}"><b>${i}</b><span>${words[i]}</span></button>`).join('')}</div></fieldset>`;
  }

  function moodView(arg) {
    const data = moodData();
    const day = isDay(arg) && dayDiff(arg) <= 0 ? arg : today();
    const cur = data[day] || {};
    const st = { m: num(cur.m) || 0, f: num(cur.f) || 0 };
    const days = lastDays(30);
    const sb = studyByDay();
    const filled = days.filter(d => data[d]);
    app.innerHTML = head('컨디션 일지', 'tools') + `
      <section class="card lf-form">
        <div class="ch"><h3>${dayTitle(day)} 컨디션</h3><input type="date" id="lfmDay" class="lf-date" value="${day}" max="${today()}" aria-label="기록할 날짜"></div>
        ${scale5('m', '기분', st.m, MOOD)}
        ${scale5('f', '집중도', st.f, FOCUS)}
        <div class="lf-row2">
          <label class="lf-field"><span>잔 시간</span><span class="lf-unit"><input type="number" id="lfmSleep" inputmode="decimal" min="0" max="16" step="0.5" value="${hasSleep(cur) ? +cur.s : ''}" placeholder="예: 6.5"><em>시간</em></span></label>
          <label class="lf-field"><span>메모 (선택)</span><input id="lfmNote" maxlength="60" value="${esc(cur.n || '')}" placeholder="예: 모의고사 날, 두통"></label>
        </div>
        <div class="lf-actions">${data[day] ? '<button class="btn" id="lfmDel">이날 기록 지우기</button>' : ''}<button class="btn pri" id="lfmSave">저장하기</button></div>
      </section>
      ${filled.length ? `
      <section class="card">
        <div class="ch"><h3>최근 30일 기분·집중도</h3><span class="lf-legend"><i class="lf-k1"></i>기분 <i class="lf-k2"></i>집중도</span></div>
        ${lineChart(days, [days.map(d => num(data[d]?.m) || null), days.map(d => num(data[d]?.f) || null)])}
      </section>
      <section class="card">
        <div class="ch"><h3>잔 시간과 공부 시간</h3><span class="lf-legend"><i class="lf-k3"></i>공부 <i class="lf-k1"></i>수면</span></div>
        ${barChart(days, days.map(d => (sb[d] || 0) / 3600), days.map(d => hasSleep(data[d]) ? +data[d].s : null))}
      </section>
      ${insight(data, sb)}
      <section class="card"><div class="ch"><h3>최근 기록</h3></div><ul class="lf-list">${Object.keys(data).sort().reverse().slice(0, 10).map(d => `<li><button class="lf-li" data-mday="${d}"><b>${md(d)} ${wd(d)}</b><span>기분 ${num(data[d].m) || '-'} · 집중 ${num(data[d].f) || '-'} · 수면 ${hasSleep(data[d]) ? +data[d].s : '-'}시간 · 공부 ${hm(sb[d] || 0)}</span>${data[d].n ? `<small>${esc(data[d].n)}</small>` : ''}</button></li>`).join('')}</ul></section>`
      : `<section class="card">${empty('아직 기록이 없어요. 하루 10초면 돼요. 일주일만 모아도 잠과 공부 시간의 관계가 보이기 시작해요.')}</section>`}`;

    const pick = k => $$(`[data-${k}]`).forEach(b => b.onclick = () => {
      st[k] = +b.dataset[k];
      $$(`[data-${k}]`).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    });
    pick('m'); pick('f');
    $('#lfmDay').onchange = e => { if (isDay(e.target.value)) moodView(e.target.value); };
    $('#lfmSave').onclick = () => {
      const sv = $('#lfmSleep').value.trim();
      if (!st.m && !st.f && sv === '') { toast('기분이나 집중도, 잔 시간 중 하나는 골라 주세요'); return; }
      const s = sv === '' ? null : Math.min(16, Math.max(0, r1(parseFloat(sv))));
      if (sv !== '' && !Number.isFinite(s)) { toast('잔 시간은 숫자로 적어 주세요'); return; }
      const all = obj('lf.mood');
      all[day] = { m: st.m || null, f: st.f || null, s, n: $('#lfmNote').value.trim().slice(0, 60) };
      store.set('lf.mood', all); toast('저장했어요'); moodView(day);
    };
    const del = $('#lfmDel');
    if (del) del.onclick = async () => { if (!await ask(`${md(day)} 컨디션 기록을 지울까요?`, '지우기')) return; const all = obj('lf.mood'); delete all[day]; store.set('lf.mood', all); moodView(day); };
    $$('[data-mday]').forEach(b => b.onclick = () => { moodView(b.dataset.mday); window.scrollTo({ top: 0 }); });
  }

  function insight(data, sb) {
    const ds = Object.keys(data).filter(d => hasSleep(data[d]));
    if (ds.length < 5) return `<section class="card lf-note"><p class="muted">수면 기록이 5일 넘게 모이면, 충분히 잔 날과 아닌 날의 공부 시간을 비교해 드려요. (지금 ${ds.length}일)</p></section>`;
    const good = ds.filter(d => +data[d].s >= 7), bad = ds.filter(d => +data[d].s < 7);
    const sA = avg(good.map(d => sb[d] || 0)), sB = avg(bad.map(d => sb[d] || 0));
    const fA = avg(good.map(d => num(data[d].f)).filter(Boolean)), fB = avg(bad.map(d => num(data[d].f)).filter(Boolean));
    const cell = (l, a, b) => `<tr><th scope="row">${l}</th><td>${a}</td><td>${b}</td></tr>`;
    return `<section class="card"><div class="ch"><h3>내 기록으로 본 수면</h3></div>
      <div class="lf-tablewrap"><table class="lf-table"><thead><tr><th></th><th scope="col">7시간 이상<small>${good.length}일</small></th><th scope="col">7시간 미만<small>${bad.length}일</small></th></tr></thead><tbody>
      ${cell('평균 공부', good.length ? hm(sA) : '-', bad.length ? hm(sB) : '-')}
      ${cell('평균 집중도', fA ? r1(fA) : '-', fB ? r1(fB) : '-')}
      </tbody></table></div>
      <p class="muted lf-small">내 기록에서 나온 단순 비교예요. 원인과 결과를 뜻하지는 않아요.</p></section>`;
  }

  function lineChart(days, series) {
    const W = 600, H = 170, L = 26, R = 8, T = 10, B = 24, n = days.length;
    const x = i => L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1));
    const y = v => T + (H - T - B) * (1 - (v - 1) / 4);
    let g = '';
    for (let v = 1; v <= 5; v++) g += `<line class="lf-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    days.forEach((d, i) => { if (i % 7 === 1 || i === n - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${md(d)}</text>`; });
    series.forEach((s, k) => {
      let path = '', pen = false;
      s.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
      g += `<path class="lf-ln lf-s${k + 1}" d="${path}"/>` + s.map((v, i) => v == null ? '' : `<circle class="lf-pt lf-s${k + 1}" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${md(days[i])} ${k ? '집중도' : '기분'} ${v}</title></circle>`).join('');
    });
    return `<svg class="lf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 30일 기분과 집중도 그래프">${g}</svg>`;
  }

  function barChart(days, bars, line) {
    const W = 600, H = 180, L = 30, R = 8, T = 10, B = 24, n = days.length;
    const max = Math.max(8, Math.ceil(Math.max(0, ...bars, ...line.filter(v => v != null)) / 4) * 4);
    const bw = (W - L - R) / n;
    const x = i => L + bw * i + bw / 2;
    const y = v => T + (H - T - B) * (1 - v / max);
    let g = '';
    for (let v = 0; v <= max; v += max / 4) g += `<line class="lf-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}h</text>`;
    bars.forEach((v, i) => { if (v > 0) g += `<rect class="lf-bar" x="${(x(i) - bw * 0.32).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(1, y(0) - y(v)).toFixed(1)}" rx="2"><title>${md(days[i])} 공부 ${r1(v)}시간</title></rect>`; });
    days.forEach((d, i) => { if (i % 7 === 1 || i === n - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${md(d)}</text>`; });
    let path = '', pen = false;
    line.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    g += `<path class="lf-ln lf-s1" d="${path}"/>` + line.map((v, i) => v == null ? '' : `<circle class="lf-pt lf-s1" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${md(days[i])} 수면 ${v}시간</title></circle>`).join('');
    return `<svg class="lf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 30일 수면 시간과 공부 시간 그래프">${g}</svg>`;
  }

  // ───────── 2. 생활 리듬 ─────────
  const sleepCfg = () => { const o = obj('lf.sleep'); return { wake: toMin(o.wake) != null ? o.wake : '06:30', bed: toMin(o.bed) != null ? o.bed : '23:30', tol: [10, 15, 20, 30].includes(o.tol) ? o.tol : 15, log: isObj(o.log) ? o.log : {} }; };
  const keptWake = (cfg, rec) => { const w = toMin(rec?.wake); if (w == null) return null; return w <= toMin(cfg.wake) + cfg.tol; };
  // 취침은 자정을 넘길 수 있어서 정오 이전 시각은 다음 날로 봐요
  const night = v => (v < 12 * 60 ? v + 1440 : v);
  const keptBed = (cfg, rec) => { const b = toMin(rec?.bed); if (b == null) return null; return night(b) <= night(toMin(cfg.bed)) + cfg.tol; };

  function sleepView() {
    const cfg = sleepCfg();
    const t = today(); const rec = cfg.log[t] || {};
    const days = lastDays(14);
    const rows = days.map(d => ({ d, w: keptWake(cfg, cfg.log[d]), b: keptBed(cfg, cfg.log[d]) }));
    const logged = rows.filter(r => r.w != null), kept = logged.filter(r => r.w).length;
    const bedLogged = rows.filter(r => r.b != null), bedKept = bedLogged.filter(r => r.b).length;
    const pct = logged.length ? Math.round(kept / logged.length * 100) : 0;
    let streak = 0;
    for (let i = rows.length - 1; i >= 0; i--) { if (rows[i].w) streak++; else if (i === rows.length - 1 && rows[i].w == null) continue; else break; }
    const dur = ((toMin(cfg.wake) - toMin(cfg.bed)) + 1440) % 1440;
    const late = rec.wake ? toMin(rec.wake) - toMin(cfg.wake) : 0;
    app.innerHTML = head('생활 리듬', 'tools') + `
      <section class="card">
        <div class="ch"><h3>오늘 ${md(t)} (${wd(t)})</h3><span class="muted">목표 기상 ${cfg.wake} · 취침 ${cfg.bed}</span></div>
        <div class="lf-row2">
          <div class="lf-stamp"><span>일어난 시각</span><b class="${rec.wake ? '' : 'lf-dim'}">${rec.wake || '아직 안 적었어요'}</b>
            <div class="lf-stampbtns">${rec.wake ? '' : '<button class="btn pri" id="lfsWakeNow">지금 일어났어요</button>'}<input type="time" id="lfsWake" value="${rec.wake || ''}" aria-label="일어난 시각 직접 입력"></div></div>
          <div class="lf-stamp"><span>어젯밤 잠든 시각</span><b class="${rec.bed ? '' : 'lf-dim'}">${rec.bed || '선택해서 적어요'}</b>
            <div class="lf-stampbtns"><input type="time" id="lfsBed" value="${rec.bed || ''}" aria-label="어젯밤 잠든 시각"></div></div>
        </div>
        ${rec.wake ? `<p class="lf-verdict ${keptWake(cfg, rec) ? 'ok' : 'miss'}">${keptWake(cfg, rec) ? '목표를 지켰어요. 이 리듬 그대로 가요.' : `목표보다 ${late}분 늦었어요. 내일은 알람을 조금 앞당겨 볼까요?`}</p>` : ''}
      </section>
      <section class="grid4 lf-tiles">
        <div class="tile"><span>14일 기상 목표</span><b>${logged.length ? pct + '%' : '-'}</b><small>${kept}/${logged.length}일 지킴</small></div>
        <div class="tile"><span>연속으로 지킨 날</span><b>${streak}<small>일</small></b></div>
        <div class="tile"><span>14일 취침 목표</span><b>${bedLogged.length ? Math.round(bedKept / bedLogged.length * 100) + '%' : '-'}</b><small>${bedKept}/${bedLogged.length}일 지킴</small></div>
        <div class="tile"><span>목표 수면</span><b>${hm(dur * 60)}</b></div>
      </section>
      <section class="card">
        <div class="ch"><h3>최근 14일 기상</h3><span class="lf-legend"><i class="lf-dot ok"></i>지킴 <i class="lf-dot miss"></i>늦음 <i class="lf-dot none"></i>기록 없음</span></div>
        ${logged.length ? `<ol class="lf-days">${rows.map(r => `<li class="${r.w == null ? 'none' : r.w ? 'ok' : 'miss'}"><span>${wd(r.d)}</span><i aria-hidden="true"></i><small>${cfg.log[r.d]?.wake || '-'}</small><em class="lf-sr">${md(r.d)} ${r.w == null ? '기록 없음' : r.w ? '지킴' : '늦음'}</em></li>`).join('')}</ol>`
        : empty('아침에 "지금 일어났어요"를 누르면 기록이 시작돼요. 같은 시각에 일어나는 날이 늘수록 아침 집중이 편해져요.')}
      </section>
      <section class="card">
        <div class="ch"><h3>목표 시각</h3></div>
        <div class="lf-row3">
          <label class="lf-field"><span>기상</span><input type="time" id="lfsTWake" value="${cfg.wake}"></label>
          <label class="lf-field"><span>취침</span><input type="time" id="lfsTBed" value="${cfg.bed}"></label>
          <label class="lf-field"><span>여유</span><select id="lfsTol">${[10, 15, 20, 30].map(v => `<option value="${v}" ${v === cfg.tol ? 'selected' : ''}>${v}분까지 지킴</option>`).join('')}</select></label>
        </div>
        <p class="muted lf-small">기본값(기상 6:30)은 시험 날 첫 시험부터 머리가 깨어 있도록 앱이 추천하는 값일 뿐, 정해진 기준은 아니에요. 내 일정에 맞게 바꿔 쓰세요.</p>
        <div class="lf-actions"><button class="btn pri" id="lfsSaveCfg">목표 저장</button></div>
      </section>`;
    const saveRec = patch => {
      const o = obj('lf.sleep'); const log = isObj(o.log) ? o.log : {};
      log[t] = { ...(log[t] || {}), ...patch };
      Object.keys(log).sort().slice(0, -120).forEach(k => delete log[k]);
      store.set('lf.sleep', { ...o, log }); sleepView();
    };
    const wn = $('#lfsWakeNow'); if (wn) wn.onclick = () => { saveRec({ wake: nowHM() }); toast('기상 시각을 적었어요'); };
    $('#lfsWake').onchange = e => { if (toMin(e.target.value) != null) saveRec({ wake: e.target.value }); };
    $('#lfsBed').onchange = e => { if (toMin(e.target.value) != null) saveRec({ bed: e.target.value }); };
    $('#lfsSaveCfg').onclick = () => {
      const w = $('#lfsTWake').value, b = $('#lfsTBed').value;
      if (toMin(w) == null || toMin(b) == null) { toast('시각을 모두 정해 주세요'); return; }
      store.set('lf.sleep', { ...obj('lf.sleep'), wake: w, bed: b, tol: +$('#lfsTol').value });
      toast('목표를 저장했어요'); sleepView();
    };
  }

  // ───────── 3. 긴장 풀기 호흡 ─────────
  const PATTERNS = {
    '478': { name: '4-7-8 호흡', desc: '4초 들이쉬고, 7초 멈추고, 8초 내쉬어요. 마음이 급할 때 좋아요.', steps: [['in', '들이쉬기', 4], ['hold', '멈추기', 7], ['out', '내쉬기', 8]] },
    box: { name: '박스 호흡', desc: '4초씩 들이쉬기, 멈추기, 내쉬기, 멈추기를 반복해요. 시험 직전에 짧게 하기 좋아요.', steps: [['in', '들이쉬기', 4], ['hold', '멈추기', 4], ['out', '내쉬기', 4], ['rest', '멈추기', 4]] },
  };
  let brTimer = null;
  const stopBreath = () => { if (brTimer) { clearTimeout(brTimer); brTimer = null; } };
  window.addEventListener('hashchange', stopBreath);
  const breathData = () => { const o = obj('lf.breath'); return { pat: PATTERNS[o.pat] ? o.pat : '478', rounds: [3, 4, 6, 8].includes(o.rounds) ? o.rounds : 4, log: isObj(o.log) ? o.log : {} }; };

  function breathView() {
    stopBreath();
    const B = breathData(); const P = PATTERNS[B.pat];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = today(); const days = lastDays(7);
    const total = Object.values(B.log).reduce((s, v) => s + num(v), 0);
    const mins = r => Math.round(P.steps.reduce((s, x) => s + x[2], 0) * r / 6) / 10;
    app.innerHTML = head('긴장 풀기 호흡', 'tools') + `
      <section class="card lf-breath">
        <div class="seg" role="tablist" aria-label="호흡 방법">${Object.entries(PATTERNS).map(([k, p]) => `<button role="tab" aria-selected="${k === B.pat}" class="${k === B.pat ? 'on' : ''}" data-pat="${k}">${p.name}</button>`).join('')}</div>
        <p class="muted">${P.desc}</p>
        <div class="lf-stage${reduce ? ' lf-still' : ''}">
          ${reduce ? '' : '<div class="lf-orb" id="lfOrb" aria-hidden="true"></div>'}
          <div class="lf-cue" aria-live="polite"><b id="lfCue">준비</b><span id="lfCount">${P.steps.map(s => s[2]).join('-')}</span><small id="lfRound">${B.rounds}번 반복 · 약 ${mins(B.rounds)}분</small></div>
        </div>
        <div class="lf-actions lf-center">
          <label class="lf-inline">반복<select id="lfRounds">${[3, 4, 6, 8].map(v => `<option value="${v}" ${v === B.rounds ? 'selected' : ''}>${v}번</option>`).join('')}</select></label>
          <button class="btn pri" id="lfGo">시작하기</button>
        </div>
        <p class="muted lf-small lf-centertx">어지럽거나 숨이 차면 바로 멈추고 편하게 숨 쉬세요.</p>
      </section>
      <section class="grid4 lf-tiles">
        <div class="tile"><span>오늘</span><b>${num(B.log[t])}<small>회</small></b></div>
        <div class="tile"><span>지금까지</span><b>${total}<small>회</small></b></div>
      </section>
      <section class="card"><div class="ch"><h3>최근 7일</h3></div>
        ${total ? `<div class="lf-week">${days.map(d => { const v = num(B.log[d]); return `<div><i style="height:${Math.min(100, v * 25)}%" aria-hidden="true"></i><span>${wd(d)}</span><small>${v}회</small></div>`; }).join('')}</div>`
        : empty('시험 전날 밤이나 시험장에 들어가기 전에 한 번씩 해 보세요. 끝까지 마치면 횟수가 쌓여요.')}
      </section>`;
    $$('[data-pat]').forEach(b => b.onclick = () => { store.set('lf.breath', { ...obj('lf.breath'), pat: b.dataset.pat }); breathView(); });
    $('#lfRounds').onchange = e => { store.set('lf.breath', { ...obj('lf.breath'), rounds: +e.target.value }); $('#lfRound').textContent = `${e.target.value}번 반복 · 약 ${mins(+e.target.value)}분`; };
    $('#lfGo').onclick = () => {
      if (brTimer) { breathView(); return; }
      const rounds = +$('#lfRounds').value;
      const orb = $('#lfOrb'), cue = $('#lfCue'), cnt = $('#lfCount'), rd = $('#lfRound'), gb = $('#lfGo');
      gb.textContent = '멈추기'; $('#lfRounds').disabled = true; $$('[data-pat]').forEach(b => b.disabled = true);
      let r = 0, s = 0, left = 0;
      const finish = () => {
        brTimer = null;
        const o = obj('lf.breath'); const log = isObj(o.log) ? o.log : {}; log[t] = num(log[t]) + 1;
        Object.keys(log).sort().slice(0, -180).forEach(k => delete log[k]);
        store.set('lf.breath', { ...o, log });
        cue.textContent = '잘했어요'; cnt.textContent = '';
        rd.textContent = '어깨 힘을 빼고 평소처럼 숨 쉬세요';
        if (orb) { orb.style.transitionDuration = '2s'; orb.classList.remove('big'); }
        toast(`호흡 ${rounds}번을 마쳤어요`);
        setTimeout(() => { if (document.body.contains(cue)) breathView(); }, 3000);
      };
      const step = () => {
        if (!document.body.contains(cue)) { stopBreath(); return; }
        if (left <= 0) {
          if (s >= P.steps.length) { s = 0; r++; }
          if (r >= rounds) { finish(); return; }
          const [kind, label, sec] = P.steps[s++];
          left = sec; cue.textContent = label; rd.textContent = `${r + 1} / ${rounds}번째`;
          if (orb) {
            orb.style.transitionDuration = sec + 's';
            orb.dataset.k = kind;
            if (kind === 'in') orb.classList.add('big'); else if (kind === 'out') orb.classList.remove('big');
          }
        }
        cnt.textContent = left; left--;
        brTimer = setTimeout(step, 1000);
      };
      step();
    };
  }

  // ───────── 4. 한 줄 다짐·회고 ─────────
  const diaryData = () => { const o = obj('lf.diary'); const r = {}; Object.keys(o).forEach(k => { if (isDay(k) && isObj(o[k]) && (o[k].p || o[k].r)) r[k] = { p: String(o[k].p || ''), r: String(o[k].r || '') }; }); return r; };
  const hl = (s, q) => { const e = esc(s); if (!q) return e; const qe = esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return e.replace(new RegExp(qe, 'gi'), m => `<mark>${m}</mark>`); };
  const dState = { q: '', n: 20 };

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
        <label class="lf-field"><span>회고 · 오늘 어땠나요</span><input id="lfdR" maxlength="100" value="${esc(cur.r || '')}" placeholder="예: 시간 배분은 좋았고, 계산 실수가 두 번 있었어요"></label>
        <div class="lf-actions">${data[day] ? '<button class="btn" id="lfdDel">지우기</button>' : ''}<button class="btn pri" id="lfdSave">저장하기</button></div>
        ${streak > 1 ? `<p class="muted lf-small">${streak}일째 이어서 쓰고 있어요.</p>` : ''}
      </section>
      ${back.length ? `<section class="card"><div class="ch"><h3>그때의 나</h3></div><div class="lf-back">${back.map(([l, d]) => `<button class="lf-li" data-dday="${d}"><b>${l} · ${d.slice(0, 4) !== day.slice(0, 4) ? d.slice(0, 4) + '. ' : ''}${md(d)}</b>${data[d].p ? `<span>다짐: ${esc(data[d].p)}</span>` : ''}${data[d].r ? `<span>회고: ${esc(data[d].r)}</span>` : ''}</button>`).join('')}</div></section>` : ''}
      <section class="card">
        <div class="ch"><h3>지난 기록 <span class="lf-count">${count}개</span></h3></div>
        ${count ? `<input type="search" id="lfdQ" value="${esc(dState.q)}" placeholder="검색 (예: 수학, 실수)" aria-label="지난 기록 검색"><div id="lfdList" class="lf-dlist"></div>`
        : empty('하루 한 줄이면 충분해요. 아침엔 다짐을, 밤엔 회고를 적어 보세요. 한 달 뒤 같은 날짜에 지금의 글을 다시 보여 드려요.')}
      </section>`;
    const open = d => { diaryView(d); window.scrollTo({ top: 0 }); };
    const list = () => {
      const box = $('#lfdList'); if (!box) return;
      const q = dState.q.trim(), ql = q.toLowerCase();
      const keys = Object.keys(data).sort().reverse().filter(d => !q || data[d].p.toLowerCase().includes(ql) || data[d].r.toLowerCase().includes(ql));
      box.innerHTML = keys.length ? `<ul class="lf-list">${keys.slice(0, dState.n).map(d => `<li><button class="lf-li" data-dday="${d}"><b>${d.slice(0, 4)}. ${md(d)} ${wd(d)}</b>${data[d].p ? `<span>다짐: ${hl(data[d].p, q)}</span>` : ''}${data[d].r ? `<span>회고: ${hl(data[d].r, q)}</span>` : ''}</button></li>`).join('')}</ul>
        ${keys.length > dState.n ? '<button class="btn lf-more" id="lfdMore">더 보기</button>' : ''}` : `<p class="muted">'${esc(q)}'가 들어간 기록이 없어요.</p>`;
      $$('[data-dday]', box).forEach(b => b.onclick = () => open(b.dataset.dday));
      const more = $('#lfdMore'); if (more) more.onclick = () => { dState.n += 30; list(); };
    };
    list();
    $('#lfdDay').onchange = e => { if (isDay(e.target.value)) diaryView(e.target.value); };
    $('#lfdSave').onclick = () => {
      const p = $('#lfdP').value.trim().slice(0, 100), r = $('#lfdR').value.trim().slice(0, 100);
      if (!p && !r) { toast('다짐이나 회고 중 하나는 적어 주세요'); return; }
      const all = obj('lf.diary'); all[day] = { p, r, at: Date.now() }; store.set('lf.diary', all); toast('저장했어요'); diaryView(day);
    };
    ['#lfdP', '#lfdR'].forEach(s => $(s).onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('#lfdSave').click(); });
    const del = $('#lfdDel');
    if (del) del.onclick = async () => { if (!await ask(`${md(day)}의 글을 지울까요?`, '지우기')) return; const all = obj('lf.diary'); delete all[day]; store.set('lf.diary', all); diaryView(day); };
    const qi = $('#lfdQ'); if (qi) qi.oninput = () => { dState.q = qi.value; dState.n = 20; list(); };
    $$('.lf-back [data-dday]').forEach(b => b.onclick = () => open(b.dataset.dday));
  }

  // ───────── 5. 성장 카드 ─────────
  function streakDays() {
    const set = new Set(studyLog().filter(x => x.sec > 0).map(x => x.date)); recs().forEach(r => set.add(r.date));
    let d = today(); if (!set.has(d)) d = addDays(d, -1);
    let n = 0; while (set.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function shareView() {
    const R = recs().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const subs = [...new Set(R.map(r => r.subject).filter(Boolean))];
    const saved = obj('lf.share');
    const cfg = { name: String(saved.name || '').slice(0, 12), showName: !!saved.showName, theme: saved.theme === 'dark' ? 'dark' : 'light', subj: String(saved.subj || ''), dday: !!saved.dday };
    if (!subs.includes(cfg.subj)) cfg.subj = R.length ? R[R.length - 1].subject : '';
    const G = goalsData(); const hasD = isObj(G?.dday) && isDay(G.dday.date) && dayDiff(G.dday.date) >= 0;
    const canShare = typeof navigator.share === 'function';
    app.innerHTML = head('성장 카드', 'tools') + `
      <div class="lf-sharegrid">
      <section class="card lf-sharewrap">
        <canvas id="lfCv" width="1080" height="1080" class="lf-canvas" role="img" aria-label="성장 카드 미리보기"></canvas>
      </section>
      <section class="card lf-form">
        <div class="ch"><h3>카드에 담을 것</h3></div>
        ${subs.length ? `<label class="lf-field"><span>점수 변화를 보여 줄 과목</span><select id="lfcSub">${subs.map(s => `<option value="${esc(s)}" ${s === cfg.subj ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : '<p class="muted">시험 기록이 생기면 점수 변화도 카드에 담을 수 있어요. 지금은 공부 시간과 연속일만 보여요.</p>'}
        <div class="seg" role="tablist" aria-label="카드 색">${[['light', '밝게'], ['dark', '어둡게']].map(([k, l]) => `<button role="tab" aria-selected="${cfg.theme === k}" class="${cfg.theme === k ? 'on' : ''}" data-theme="${k}">${l}</button>`).join('')}</div>
        <label class="lf-check"><input type="checkbox" id="lfcShow" ${cfg.showName ? 'checked' : ''}><span>이름(별명) 넣기</span></label>
        <input id="lfcName" maxlength="12" value="${esc(cfg.name)}" placeholder="별명을 추천해요 (실명은 피하세요)" aria-label="카드에 넣을 별명" ${cfg.showName ? '' : 'hidden'}>
        ${hasD ? `<label class="lf-check"><input type="checkbox" id="lfcD" ${cfg.dday ? 'checked' : ''}><span>D-day 넣기 (${esc(G.dday.label || '목표일')})</span></label>` : ''}
        <p class="muted lf-small">카드는 이 기기 안에서만 만들어져요. 이름을 켜지 않으면 개인정보는 들어가지 않아요.</p>
        <div class="lf-actions"><button class="btn" id="lfcSave">PNG 저장</button>${canShare ? '<button class="btn pri" id="lfcShare">공유하기</button>' : ''}</div>
      </section>
      </div>`;
    const cv = $('#lfCv');
    const read = () => {
      const c = { ...cfg, subj: $('#lfcSub')?.value || cfg.subj, showName: $('#lfcShow').checked, name: $('#lfcName').value.trim().slice(0, 12), dday: !!$('#lfcD')?.checked };
      store.set('lf.share', c); return c;
    };
    const draw = () => { try { drawCard(cv, read(), R, hasD ? G.dday : null); } catch (e) { console.warn('lf-share', e); } };
    const sub = $('#lfcSub'); if (sub) sub.onchange = draw;
    $('#lfcShow').onchange = () => { $('#lfcName').hidden = !$('#lfcShow').checked; draw(); };
    $('#lfcName').oninput = draw;
    const dd = $('#lfcD'); if (dd) dd.onchange = draw;
    $$('[data-theme]').forEach(b => b.onclick = () => { cfg.theme = b.dataset.theme; $$('[data-theme]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); draw(); });
    const blob = () => new Promise(res => { try { cv.toBlob(res, 'image/png'); } catch { res(null); } });
    const fname = () => `markingday-${today()}.png`;
    $('#lfcSave').onclick = async () => { const b = await blob(); if (!b) { toast('이미지를 만들지 못했어요'); return; } download(b, fname()); toast('이미지를 저장했어요'); };
    const sh = $('#lfcShare');
    if (sh) sh.onclick = async () => {
      const b = await blob(); if (!b) { toast('이미지를 만들지 못했어요'); return; }
      const file = new File([b], fname(), { type: 'image/png' });
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: '마킹데이 성장 카드' });
        else { download(b, fname()); toast('이 기기에선 바로 공유가 안 돼서 저장했어요'); }
      } catch (e) { if (e?.name !== 'AbortError') toast('공유하지 못했어요'); }
    };
    draw();
    document.fonts?.ready?.then(() => { if (document.body.contains(cv)) draw(); });
  }

  function drawCard(cv, cfg, R, dday) {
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
    font(800, 54); text('마킹데이 성장 기록', 116, 132, C.ink);
    font(600, 30); text(`${today().replace(/-/g, '.')} 기준${cfg.showName && cfg.name ? ' · ' + cfg.name : ''}`, 116, 182, C.ink2);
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
      font(600, 22); list.forEach((r, i) => text(md(r.date), px(i), Y0 + 38, C.ink2, 'center'));
    } else {
      font(600, 32); text('아직 시험 기록이 없어요', 128, 450, C.ink2);
    }
    // 공부 시간
    const sb = studyByDay(); const days = lastDays(7); const secs = days.map(d => sb[d] || 0); const tot = secs.reduce((a, b) => a + b, 0);
    x.fillStyle = C.card; rr(80, 690, 560, 310, 32); x.fill();
    font(700, 28); text('최근 7일 공부', 128, 750, C.ink2);
    font(800, 56); text(tot ? hm(tot) : '0분', 128, 822, C.ink);
    const mx = Math.max(3600, ...secs), bw = 46, gap = 24, bx = 128, by = 950;
    secs.forEach((s, i) => { const h = Math.max(6, 90 * s / mx); x.fillStyle = s ? C.acc : C.soft; rr(bx + i * (bw + gap), by - h, bw, h, 8); x.fill(); font(600, 20); text(wd(days[i]), bx + i * (bw + gap) + bw / 2, by + 32, C.ink2, 'center'); });
    // 연속일
    x.fillStyle = C.card; rr(670, 690, 330, 310, 32); x.fill();
    font(700, 28); text('연속 공부', 718, 750, C.ink2);
    const sd = String(streakDays()); font(800, 120); text(sd, 718, 892, C.ink);
    const sw = x.measureText(sd).width; font(700, 40); text('일', 730 + sw, 892, C.ink2);
    font(600, 24); text(`시험 기록 ${R.length}회`, 718, 952, C.ink2);
    font(600, 22); text('markingday', 1000, 1048, C.ink2, 'right');
  }

  // ───────── 6. 데이터 관리 ─────────
  const SKIP = new Set(['md.proCache', 'md.kvStamp', 'md.lastSync']);
  const NAMES = { records: '시험 기록', notes: '오답노트', study: '공부 시간', goals: '목표', todos: '할 일', cards: '암기 카드', exams: '시험 일정', customExams: '내 OMR', 'lf.mood': '컨디션 일지', 'lf.diary': '다짐·회고', 'lf.sleep': '생활 리듬', 'lf.breath': '호흡 기록', 'lf.share': '성장 카드 설정', 'lf.backup': '백업 기록' };
  const mdKeys = () => { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const n = localStorage.key(i); if (n && n.startsWith('md.') && !SKIP.has(n)) k.push(n); } } catch {} return k.sort(); };
  const bytes = n => n < 1024 ? `${n}B` : n < 1048576 ? `${r1(n / 1024)}KB` : `${r1(n / 1048576)}MB`;
  const keyLabel = k => { const s = k.slice(3); if (NAMES[s]) return NAMES[s]; if (s.startsWith('key.custom.')) return '내 OMR 정답'; return s; };

  function backupView() {
    const keys = mdKeys();
    const sizes = keys.map(k => [k, ((localStorage.getItem(k) || '').length + k.length) * 2]);
    const grouped = {}; sizes.forEach(([k, v]) => { const l = keyLabel(k); grouped[l] = (grouped[l] || 0) + v; });
    const top = Object.entries(grouped).sort((a, b) => b[1] - a[1]);
    const used = sizes.reduce((s, [, v]) => s + v, 0);
    const LIMIT = 5 * 1048576, ratio = used / LIMIT;
    const B = obj('lf.backup');
    const ago = num(B.last) ? Math.floor((Date.now() - B.last) / 864e5) : null;
    const R = recs();
    app.innerHTML = head('데이터 관리', 'tools') + `
      ${(ago == null || ago >= 14) && keys.length ? `<section class="card lf-warnbox" role="note"><p><b>${ago == null ? '아직 백업한 적이 없어요.' : `마지막 백업이 ${ago}일 전이에요.`}</b> 브라우저 기록을 지우거나 기기를 바꾸면 기록이 사라질 수 있어요. 가끔 파일로 저장해 두세요.</p></section>` : ''}
      <div class="lf-two">
      <section class="card">
        <div class="ch"><h3>전체 백업</h3>${ago != null ? `<span class="muted">마지막 ${new Date(B.last).toLocaleDateString('ko-KR')}</span>` : ''}</div>
        <p class="muted">시험 기록, 오답노트, 공부 시간, 목표 등 이 기기의 마킹데이 데이터를 JSON 파일 하나로 저장해요. 스캔한 시험지 이미지는 들어가지 않아요.</p>
        <div class="lf-actions lf-start"><button class="btn pri" id="lfbExport" ${keys.length ? '' : 'disabled'}>백업 파일 저장</button></div>
      </section>
      <section class="card">
        <div class="ch"><h3>백업에서 복원</h3></div>
        <p class="muted">파일에 있는 항목이 지금 데이터를 덮어써요. 파일에 없는 항목은 그대로 남아요.</p>
        <label class="lf-check"><input type="checkbox" id="lfbSafe" ${keys.length ? 'checked' : ''}><span>복원하기 전에 지금 데이터를 먼저 파일로 저장</span></label>
        <input type="file" id="lfbFile" accept="application/json,.json" hidden>
        <div class="lf-actions lf-start"><button class="btn" id="lfbPick">백업 파일 고르기</button></div>
        <div id="lfbMsg" role="status"></div>
      </section>
      <section class="card">
        <div class="ch"><h3>시험 기록 CSV</h3><span class="muted">${R.length}개</span></div>
        <p class="muted">엑셀이나 구글 시트에서 열 수 있어요. 날짜, 시험, 과목, 점수, 틀린 문항, 걸린 시간이 담겨요.</p>
        <div class="lf-actions lf-start"><button class="btn" id="lfbCsv" ${R.length ? '' : 'disabled'}>CSV 저장</button></div>
        ${R.length ? '' : '<p class="muted lf-small">시험을 한 번 보고 나면 내보낼 수 있어요.</p>'}
      </section>
      <section class="card">
        <div class="ch"><h3>저장 공간</h3><span class="muted">${bytes(used)} 사용</span></div>
        <div class="meter ${ratio > 0.8 ? 'warn' : ''}" role="img" aria-label="저장 공간 약 ${Math.round(ratio * 100)}% 사용"><i style="width:${Math.max(1, Math.min(100, ratio * 100))}%"></i></div>
        <p class="muted lf-small">브라우저 저장소를 보통 5MB 정도로 보고 어림한 값이에요.</p>
        <p class="muted lf-small" id="lfbEst"></p>
        ${top.length ? `<ul class="lf-sizes">${top.slice(0, 6).map(([l, v]) => `<li><span>${esc(l)}</span><b>${bytes(v)}</b></li>`).join('')}</ul>` : '<p class="muted">아직 저장된 데이터가 없어요.</p>'}
      </section>
      </div>`;
    navigator.storage?.estimate?.().then(e => { const el = $('#lfbEst'); if (el && Number.isFinite(e?.usage)) el.textContent = `시험지 이미지까지 합친 이 앱 전체 사용량: ${bytes(e.usage)}`; }).catch(() => {});

    const exportAll = silent => {
      const data = {}; mdKeys().forEach(k => { data[k] = localStorage.getItem(k); });
      const file = { app: 'markingday', version: 1, exportedAt: new Date().toISOString(), count: Object.keys(data).length, data };
      download(new Blob([JSON.stringify(file)], { type: 'application/json' }), `markingday-backup-${today()}${silent ? '-before-restore' : ''}.json`);
      store.set('lf.backup', { ...obj('lf.backup'), last: Date.now() });
      if (!silent) { toast('백업 파일을 저장했어요'); backupView(); }
    };
    $('#lfbExport').onclick = () => exportAll(false);
    $('#lfbPick').onclick = () => $('#lfbFile').click();
    $('#lfbFile').onchange = async e => {
      const f = e.target.files?.[0]; e.target.value = '';
      const msg = $('#lfbMsg'); msg.innerHTML = '';
      const bad = t => { msg.innerHTML = `<p class="lf-err">${esc(t)}</p>`; };
      if (!f) return;
      if (f.size > 20 * 1048576) return bad('파일이 너무 커요. 마킹데이 백업 파일이 맞는지 확인해 주세요.');
      let j; try { j = JSON.parse(await f.text()); } catch { return bad('JSON 파일이 아니거나 내용이 깨졌어요.'); }
      const src = isObj(j) && j.app === 'markingday' && isObj(j.data) ? j.data
        : isObj(j) && Object.keys(j).length && Object.keys(j).every(k => k.startsWith('md.')) ? j : null;
      if (!src) return bad('마킹데이 백업 파일이 아니에요. 이 화면에서 저장한 파일을 골라 주세요.');
      if (num(j.version) > 1) return bad('더 새로운 버전에서 만든 백업이에요. 앱을 새로 고친 뒤 다시 해 주세요.');
      const entries = Object.entries(src).filter(([k, v]) => k.startsWith('md.') && !SKIP.has(k) && typeof v === 'string' && k.length < 200);
      if (!entries.length) return bad('파일 안에 복원할 데이터가 없어요.');
      const broken = entries.filter(([, v]) => { try { JSON.parse(v); return false; } catch { return true; } });
      if (broken.length) return bad(`파일 일부(${broken.length}개 항목)가 깨져 있어요. 다른 백업 파일을 골라 주세요.`);
      let nRec = 0; try { const r = JSON.parse(src['md.records'] || '[]'); nRec = Array.isArray(r) ? r.length : 0; } catch {}
      const when = typeof j.exportedAt === 'string' && !isNaN(Date.parse(j.exportedAt)) ? new Date(j.exportedAt).toLocaleString('ko-KR') : '알 수 없음';
      const overlap = entries.filter(([k]) => localStorage.getItem(k) != null).length;
      if (!await ask(`이 백업으로 복원할까요? 만든 때: ${when}. 항목 ${entries.length}개(시험 기록 ${nRec}개)가 들어 있어요. 지금 데이터 중 ${overlap}개 항목이 파일 내용으로 바뀌고, 되돌릴 수 없어요.`, '복원하기', '취소')) return;
      if ($('#lfbSafe').checked) exportAll(true);
      let fail = 0;
      entries.forEach(([k, v]) => { try { store.set(k.slice(3), JSON.parse(v)); if (localStorage.getItem(k) == null) fail++; } catch { fail++; } });
      if (fail) return bad(`${fail}개 항목을 저장하지 못했어요. 저장 공간이 부족할 수 있어요.`);
      toast('복원했어요. 화면을 새로 불러올게요');
      setTimeout(() => location.reload(), 1000);
    };
    $('#lfbCsv').onclick = () => {
      // 엑셀 수식 실행을 막으려고 =,+,-,@ 로 시작하는 글은 앞에 ' 를 붙여요
      const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const rows = [['날짜', '종류', '시험', '과목', '선택과목', '점수', '만점', '맞은 문항', '전체 문항', '틀린 문항 수', '틀린 문항 번호', '걸린 시간(분)']];
      recs().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).forEach(r => rows.push([r.date, r.type === 'naesin' ? '내신' : '수능·모의', r.title, r.subject, r.choice, r.score, r.max, r.right ?? '', r.total, r.wrong.length, r.wrong.map(w => w.q).join(' '), r.used ? Math.round(r.used / 60) : '']));
      download(new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `markingday-records-${today()}.csv`);
      toast('CSV 파일을 저장했어요');
    };
  }
}
