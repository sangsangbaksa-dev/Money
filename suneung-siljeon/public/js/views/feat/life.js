// 수능실전 기능 모듈: life (마음·생활)
// 컨디션 일지, 생활 리듬, 긴장 풀기 호흡 (한 줄 다짐·회고, 성장 카드, 데이터 관리는 life2.js). 아이콘 6개는 전부 여기서 등록해요.
export function register(api) {
  const { store, app, $, $$, esc, head, toast, ask, studyLog, today, addDays, dayDiff, hm, pad, num, isObj, isDay, shortDay } = api;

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
  V('lf-mood', moodView, 'lf-mood', '컨디션 일지', '기분·수면·집중도를 공부 시간과 함께 확인');
  V('lf-sleep', sleepView, 'lf-moon', '생활 리듬', '기상·취침 목표를 정하고 지킨 날 확인');
  V('lf-breath', breathView, 'lf-wind', '긴장 풀기 호흡', '시험 전 4-7-8·박스 호흡 따라 하기');

  // ───────── 공통 도우미 ─────────
  const obj = k => { const v = store.get(k, {}); return isObj(v) ? v : {}; };
  const studyByDay = () => { if (api.dayTotals) return api.dayTotals(400); const m = {}; studyLog().forEach(x => { m[x.date] = (m[x.date] || 0) + x.sec; }); return m; }; // 초 단위, 홈과 같은 기준(포모도로 포함)
  const lastDays = n => { const t = today(); return Array.from({ length: n }, (_, i) => addDays(t, i - n + 1)); };
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const wd = d => { const [y, m, dd] = d.split('-').map(Number); return WD[new Date(y, m - 1, dd).getDay()]; };
  const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
  const r1 = x => Math.round(x * 10) / 10;
  const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? (+m[1]) * 60 + (+m[2]) : null; };
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const empty = text => `<div class="empty lf-empty"><p>${text}</p></div>`;
  const dayTitle = d => d === today() ? '오늘' : `${shortDay(d)} (${wd(d)})`;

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
      <section class="card"><div class="ch"><h3>최근 기록</h3></div><ul class="lf-list">${Object.keys(data).sort().reverse().slice(0, 10).map(d => `<li><button class="lf-li" data-mday="${d}"><b>${shortDay(d)} ${wd(d)}</b><span>기분 ${num(data[d].m) || '-'} · 집중 ${num(data[d].f) || '-'} · 수면 ${hasSleep(data[d]) ? +data[d].s : '-'}시간 · 공부 ${hm(sb[d] || 0)}</span>${data[d].n ? `<small>${esc(data[d].n)}</small>` : ''}</button></li>`).join('')}</ul></section>`
      : `<section class="card">${empty('아직 기록이 없습니다.')}</section>`}`;

    const pick = k => $$(`[data-${k}]`).forEach(b => b.onclick = () => {
      st[k] = +b.dataset[k];
      $$(`[data-${k}]`).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    });
    pick('m'); pick('f');
    // 고른 기분이나 적던 메모를 저장하기 전에 날짜를 바꾸면 말없이 사라지지 않게 물어봐요
    const move = async d => {
      const typed = st.m !== (num(cur.m) || 0) || st.f !== (num(cur.f) || 0) || $$('#lfmSleep, #lfmNote').some(x => x.value !== x.defaultValue);
      if (typed && !await ask('저장하지 않은 내용이 있습니다. 버리고 넘어가시겠습니까?', '버리기')) { const i = $('#lfmDay'); if (i) i.value = day; return; }
      moodView(d); window.scrollTo({ top: 0 });
    };
    $('#lfmDay').onchange = e => { if (isDay(e.target.value)) move(e.target.value); };
    $('#lfmSave').onclick = () => {
      const sv = $('#lfmSleep').value.trim();
      if (!st.m && !st.f && sv === '') { toast('기분이나 집중도, 잔 시간 중 하나는 골라 주세요'); return; }
      const s = sv === '' ? null : r1(parseFloat(sv));
      if ($('#lfmSleep').validity.badInput || (sv !== '' && !Number.isFinite(s))) { toast('잔 시간은 숫자로 적어 주세요'); return; }
      if (s != null && (s < 0 || s > 16)) { toast('잔 시간은 0시간부터 16시간까지 적어 주세요.'); return; }
      const all = obj('lf.mood');
      // 다른 탭·기기에서 먼저 적은 값을 빈칸으로 덮지 않게, 이 화면에서 바꾸지 않은 칸은 지금 저장된 값을 써요
      const now = isObj(all[day]) ? all[day] : cur, vals = e => ({ m: num(e.m) || null, f: num(e.f) || null, s: hasSleep(e) ? r1(+e.s) : null, n: String(e.n || '').trim().slice(0, 60) });
      const mine = vals({ m: st.m, f: st.f, s, n: $('#lfmNote').value }), was = vals(cur), latest = vals(now);
      Object.keys(mine).forEach(k => { if (mine[k] === was[k]) mine[k] = latest[k]; });
      all[day] = mine;
      store.set('lf.mood', all); toast('저장했습니다.'); moodView(day);
    };
    const del = $('#lfmDel');
    if (del) del.onclick = async () => { if (!await ask(`${shortDay(day)} 컨디션 기록을 삭제하시겠습니까?`, '지우기')) return; const all = obj('lf.mood'); if (all[day] && JSON.stringify(all[day]) !== JSON.stringify(data[day])) { toast('다른 화면에서 기록이 바뀌어 지우지 않았습니다. 다시 확인해 주세요.'); return moodView(day); } delete all[day]; store.set('lf.mood', all); moodView(day); };
    $$('[data-mday]').forEach(b => b.onclick = () => move(b.dataset.mday));
  }

  function insight(data, sb) {
    const ds = Object.keys(data).filter(d => hasSleep(data[d]));
    if (ds.length < 5) return `<section class="card lf-note"><p class="muted">수면 기록이 5일 모이면 공부 시간과 비교합니다. 지금 ${ds.length}일입니다.</p></section>`;
    const good = ds.filter(d => +data[d].s >= 7), bad = ds.filter(d => +data[d].s < 7);
    const sA = avg(good.map(d => sb[d] || 0)), sB = avg(bad.map(d => sb[d] || 0));
    const fA = avg(good.map(d => num(data[d].f)).filter(Boolean)), fB = avg(bad.map(d => num(data[d].f)).filter(Boolean));
    const cell = (l, a, b) => `<tr><th scope="row">${l}</th><td>${a}</td><td>${b}</td></tr>`;
    return `<section class="card"><div class="ch"><h3>내 기록으로 본 수면</h3></div>
      <div class="lf-tablewrap"><table class="lf-table"><thead><tr><th></th><th scope="col">7시간 이상<small>${good.length}일</small></th><th scope="col">7시간 미만<small>${bad.length}일</small></th></tr></thead><tbody>
      ${cell('평균 공부', good.length ? hm(sA) : '-', bad.length ? hm(sB) : '-')}
      ${cell('평균 집중도', fA ? r1(fA) : '-', fB ? r1(fB) : '-')}
      </tbody></table></div>
      <p class="muted lf-small">내 기록에서 나온 단순 비교입니다. 원인과 결과를 뜻하지는 않습니다.</p></section>`;
  }

  function lineChart(days, series) {
    const W = 600, H = 170, L = 26, R = 8, T = 10, B = 24, n = days.length;
    const x = i => L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1));
    const y = v => T + (H - T - B) * (1 - (v - 1) / 4);
    let g = '';
    for (let v = 1; v <= 5; v++) g += `<line class="lf-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    days.forEach((d, i) => { if (i % 7 === 1 || i === n - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${shortDay(d)}</text>`; });
    series.forEach((s, k) => {
      let path = '', pen = false;
      s.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
      g += `<path class="lf-ln lf-s${k + 1}" d="${path}"/>` + s.map((v, i) => v == null ? '' : `<circle class="lf-pt lf-s${k + 1}" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${shortDay(days[i])} ${k ? '집중도' : '기분'} ${v}</title></circle>`).join('');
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
    bars.forEach((v, i) => { if (v > 0) g += `<rect class="lf-bar" x="${(x(i) - bw * 0.32).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(1, y(0) - y(v)).toFixed(1)}" rx="2"><title>${shortDay(days[i])} 공부 ${r1(v)}시간</title></rect>`; });
    days.forEach((d, i) => { if (i % 7 === 1 || i === n - 1) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? 'end' : 'middle'}">${shortDay(d)}</text>`; });
    let path = '', pen = false;
    line.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    g += `<path class="lf-ln lf-s1" d="${path}"/>` + line.map((v, i) => v == null ? '' : `<circle class="lf-pt lf-s1" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${shortDay(days[i])} 수면 ${v}시간</title></circle>`).join('');
    return `<svg class="lf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 30일 수면 시간과 공부 시간 그래프">${g}</svg>`;
  }

  // ───────── 2. 생활 리듬 ─────────
  const sleepCfg = () => { const o = obj('lf.sleep'); return { wake: toMin(o.wake) != null ? o.wake : '06:30', bed: toMin(o.bed) != null ? o.bed : '23:30', tol: [10, 15, 20, 30].includes(o.tol) ? o.tol : 15, log: isObj(o.log) ? o.log : {} }; };
  const keptWake = (cfg, rec) => { const w = toMin(rec?.wake); if (w == null) return null; return w <= toMin(cfg.wake) + cfg.tol; };
  // 취침은 자정을 넘길 수 있어서 정오 이전 시각은 다음 날로 봐요
  const night = v => (v < 12 * 60 ? v + 1440 : v);
  const keptBed = (cfg, rec) => { const b = toMin(rec?.bed); if (b == null) return null; return night(b) <= night(toMin(cfg.bed)) + cfg.tol; };

  let sleepDay = ''; // 지금 그려 둔 화면의 날짜
  const redrawSleep = () => { // 다시 그려도 아직 저장 안 한 목표 칸은 그대로 둬요
    const c = sleepCfg(), typed = [['#lfsTWake', c.wake], ['#lfsTBed', c.bed], ['#lfsTol', String(c.tol)]].filter(([s, v]) => $(s) && $(s).value !== v).map(([s]) => [s, $(s).value]);
    sleepView(); typed.forEach(([s, v]) => { $(s).value = v; });
  };
  document.addEventListener('visibilitychange', () => { // 켜 둔 채 날짜가 바뀌었으면 새로 그려요 (시각을 적다 만 칸이 있으면 그냥 둬요)
    if (document.visibilityState === 'visible' && document.body.dataset.view === 'lf-sleep' && sleepDay !== today() && !$$('input[type=time]').some(el => el.validity.badInput)) redrawSleep();
  });
  function sleepView() {
    const cfg = sleepCfg();
    const t = sleepDay = today(); const rec = cfg.log[t] || {};
    const days = lastDays(14);
    const rows = days.map(d => ({ d, w: keptWake(cfg, cfg.log[d]), b: keptBed(cfg, cfg.log[d]) }));
    const logged = rows.filter(r => r.w != null), kept = logged.filter(r => r.w).length;
    const bedLogged = rows.filter(r => r.b != null), bedKept = bedLogged.filter(r => r.b).length;
    const pct = logged.length ? Math.round(kept / logged.length * 100) : 0;
    // 연속일은 14일 창이 아니라 저장된 기록 전체로 세요. 오늘 아직 안 적었으면 어제부터
    let streak = 0; for (let d = keptWake(cfg, rec) == null ? addDays(t, -1) : t; keptWake(cfg, cfg.log[d]); d = addDays(d, -1)) streak++;
    const dur = ((toMin(cfg.wake) - toMin(cfg.bed)) + 1440) % 1440;
    const late = rec.wake ? toMin(rec.wake) - toMin(cfg.wake) : 0;
    app.innerHTML = head('생활 리듬', 'tools') + `
      <section class="card">
        <div class="ch"><h3>오늘 ${shortDay(t)} (${wd(t)})</h3><span class="muted">목표 기상 ${cfg.wake} · 취침 ${cfg.bed}</span></div>
        <div class="lf-row2">
          <div class="lf-stamp"><span>일어난 시각</span><b class="${rec.wake ? '' : 'lf-dim'}">${rec.wake ? esc(rec.wake) : '아직 입력하지 않았습니다.'}</b>
            <div class="lf-stampbtns">${rec.wake ? '' : '<button class="btn pri" id="lfsWakeNow">지금 기상</button>'}<input type="time" id="lfsWake" value="${esc(rec.wake || '')}" aria-label="일어난 시각 직접 입력"></div></div>
          <div class="lf-stamp"><span>어젯밤 잠든 시각</span><b class="${rec.bed ? '' : 'lf-dim'}">${esc(rec.bed || '선택 입력')}</b>
            <div class="lf-stampbtns"><input type="time" id="lfsBed" value="${esc(rec.bed || '')}" aria-label="어젯밤 잠든 시각"></div></div>
        </div>
        ${rec.wake ? `<p class="lf-verdict ${keptWake(cfg, rec) ? 'ok' : 'miss'}">${keptWake(cfg, rec) ? '목표를 지켰습니다.' : `목표보다 ${late}분 늦었습니다.`}</p>` : ''}
      </section>
      ${logged.length || bedLogged.length ? `<section class="grid4 lf-tiles">
        <div class="tile"><span>14일 기상 목표</span><b>${logged.length ? pct + '%' : '-'}</b><small>${kept}/${logged.length}일 지킴</small></div>
        <div class="tile"><span>연속으로 지킨 날</span><b>${streak}<small>일</small></b></div>
        <div class="tile"><span>14일 취침 목표</span><b>${bedLogged.length ? Math.round(bedKept / bedLogged.length * 100) + '%' : '-'}</b><small>${bedKept}/${bedLogged.length}일 지킴</small></div>
        <div class="tile"><span>목표 수면</span><b>${hm(dur * 60)}</b></div>
      </section>` : ''}
      <section class="card">
        <div class="ch"><h3>최근 14일 기상</h3><span class="lf-legend"><i class="lf-dot ok"></i>지킴 <i class="lf-dot miss"></i>늦음 <i class="lf-dot none"></i>기록 없음</span></div>
        ${logged.length ? `<ol class="lf-days">${rows.map(r => `<li class="${r.w == null ? 'none' : r.w ? 'ok' : 'miss'}"><span>${wd(r.d)}</span><i aria-hidden="true"></i><small>${esc(cfg.log[r.d]?.wake || '-')}</small><em class="lf-sr">${shortDay(r.d)} ${r.w == null ? '기록 없음' : r.w ? '지킴' : '늦음'}</em></li>`).join('')}</ol>`
        : empty('일어나서 "지금 기상"을 누르면 기록됩니다.')}
      </section>
      <section class="card">
        <div class="ch"><h3>목표 시각</h3></div>
        <div class="lf-row3">
          <label class="lf-field"><span>기상</span><input type="time" id="lfsTWake" value="${cfg.wake}"></label>
          <label class="lf-field"><span>취침</span><input type="time" id="lfsTBed" value="${cfg.bed}"></label>
          <label class="lf-field"><span>여유</span><select id="lfsTol">${[10, 15, 20, 30].map(v => `<option value="${v}" ${v === cfg.tol ? 'selected' : ''}>${v}분까지 지킴</option>`).join('')}</select></label>
        </div>
        <div class="lf-actions"><button class="btn pri" id="lfsSaveCfg">목표 저장</button></div>
      </section>`;
    const saveRec = patch => {
      const o = obj('lf.sleep'); const log = isObj(o.log) ? o.log : {};
      const now = today(); // 자정을 넘겼을 수 있어서 저장할 때 다시 읽어요
      log[now] = { ...(log[now] || {}), ...patch };
      if (!log[now].wake && !log[now].bed) delete log[now];
      Object.keys(log).sort().slice(0, -400).forEach(k => delete log[k]); // 연속일을 이 기록으로 세요
      store.set('lf.sleep', { ...o, log }); redrawSleep();
    };
    const wn = $('#lfsWakeNow'); if (wn) wn.onclick = () => { saveRec({ wake: nowHM() }); toast('기상 시각을 기록했습니다.'); };
    // 칸을 비우면 잘못 누른 기록을 지워요. 시각을 반만 적은 상태(badInput)는 기다려요
    const setAt = (k, e) => {
      const v = e.target.value; if (toMin(v) != null) return saveRec({ [k]: v });
      if (v === '' && !e.target.validity.badInput && obj('lf.sleep').log?.[today()]?.[k]) { saveRec({ [k]: undefined }); toast(k === 'wake' ? '오늘 기상 기록을 지웠습니다.' : '오늘 취침 기록을 지웠습니다.'); }
    };
    $('#lfsWake').onchange = e => setAt('wake', e);
    $('#lfsBed').onchange = e => setAt('bed', e);
    $('#lfsSaveCfg').onclick = () => {
      const w = $('#lfsTWake').value, b = $('#lfsTBed').value;
      if (toMin(w) == null || toMin(b) == null) { toast('시각을 모두 정해 주세요'); return; }
      store.set('lf.sleep', { ...obj('lf.sleep'), wake: w, bed: b, tol: +$('#lfsTol').value });
      toast('목표를 저장했습니다.'); sleepView();
    };
  }

  // ───────── 3. 긴장 풀기 호흡 ─────────
  const PATTERNS = {
    '478': { name: '4-7-8 호흡', desc: '4초 들이쉬고, 7초 멈추고, 8초 내쉽니다. 마음이 급할 때 적합합니다.', steps: [['in', '들이쉬기', 4], ['hold', '멈추기', 7], ['out', '내쉬기', 8]] },
    box: { name: '박스 호흡', desc: '4초씩 들이쉬기, 멈추기, 내쉬기, 멈추기를 반복합니다. 시험 직전에 짧게 하기 좋습니다.', steps: [['in', '들이쉬기', 4], ['hold', '멈추기', 4], ['out', '내쉬기', 4], ['rest', '멈추기', 4]] },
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
          <div class="lf-cue"><b id="lfCue" aria-live="polite">준비</b><span id="lfCount">${P.steps.map(s => s[2]).join('-')}</span><small id="lfRound">${B.rounds}번 반복 · 약 ${mins(B.rounds)}분</small></div>
        </div>
        <div class="lf-actions lf-center">
          <label class="lf-inline">반복<select id="lfRounds">${[3, 4, 6, 8].map(v => `<option value="${v}" ${v === B.rounds ? 'selected' : ''}>${v}번</option>`).join('')}</select></label>
          <button class="btn pri" id="lfGo">시작하기</button>
        </div>
        <p class="muted lf-small lf-centertx">어지럽거나 숨이 차면 바로 멈추고 편하게 숨 쉬세요.</p>
      </section>
      ${total ? `<section class="grid4 lf-tiles">
        <div class="tile"><span>오늘</span><b>${num(B.log[t])}<small>회</small></b></div>
        <div class="tile"><span>지금까지</span><b>${total}<small>회</small></b></div>
      </section>` : ''}
      <section class="card"><div class="ch"><h3>최근 7일</h3></div>
        ${total ? `<div class="lf-week">${days.map(d => { const v = num(B.log[d]); return `<div><i style="height:${Math.min(100, v * 25)}%" aria-hidden="true"></i><span>${wd(d)}</span><small>${v}회</small></div>`; }).join('')}</div>`
        : empty('아직 마친 호흡이 없습니다.')}
      </section>`;
    $$('[data-pat]').forEach(b => b.onclick = () => { store.set('lf.breath', { ...obj('lf.breath'), pat: b.dataset.pat }); breathView(); });
    $('#lfRounds').onchange = e => { store.set('lf.breath', { ...obj('lf.breath'), rounds: +e.target.value }); $('#lfRound').textContent = `${e.target.value}번 반복 · 약 ${mins(+e.target.value)}분`; };
    let done = false;
    $('#lfGo').onclick = () => {
      if (done) return; // 호흡을 마친 뒤 3초는 누를 수 없어요
      if (brTimer) { breathView(); return; }
      const rounds = +$('#lfRounds').value;
      const orb = $('#lfOrb'), cue = $('#lfCue'), cnt = $('#lfCount'), rd = $('#lfRound'), gb = $('#lfGo');
      gb.textContent = '멈추기'; $('#lfRounds').disabled = true; $$('[data-pat]').forEach(b => b.disabled = true);
      let r = 0, s = 0, left = 0;
      const finish = () => {
        brTimer = null; done = true;
        const o = obj('lf.breath'); const log = isObj(o.log) ? o.log : {}; log[t] = num(log[t]) + 1;
        Object.keys(log).sort().slice(0, -180).forEach(k => delete log[k]);
        store.set('lf.breath', { ...o, log });
        cue.textContent = '잘했습니다.'; cnt.textContent = '';
        rd.textContent = '어깨 힘을 빼고 평소처럼 숨 쉬세요';
        if (orb) { orb.style.transitionDuration = '2s'; orb.classList.remove('big'); }
        toast(`호흡 ${rounds}번을 마쳤습니다.`);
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
}
