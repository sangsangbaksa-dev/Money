import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, dayDiff, esc, fmt, hm, rich, today } from '../core/util.js';
import { goalsData, isDay, isObj, num, photoNotes, recs, revive, setGrade, studyLog, todos, week, wrongItems } from '../domain/model.js';
import { aiBtn, aiLeft, askAI, isPlus } from '../services/ai.js';
import { cleanTags, exportStats, gradeOf, importStats, maxOf, nextExam, renderCutEditor, renderHeatmap, renderReportCard, renderTagStats, sameMax, tagCounts, targetMax } from '../widgets/stats.js';
import { bindReflect } from '../exam/reflect.js';
import { markingByQuestion, normAns, replayFor, sameAns, sameExam } from '../exam/score.js';
import { replayed } from './replay.js';
import { cleanRecord, isKey as key } from '../lib/clean-record.js';
import { cleanPhotoNotes, PHOTO_MAX } from '../domain/photo.js';
// 기기에 못 쓰면 바로 멈춰요. 메모리에만 두고 불러왔다고 하지 않아요
const FULL = 'full', put = (k, v) => { if (!store.set(k, v, { durable: true })) throw FULL; };

// ───────── 분석 ─────────
const PAGE = 20; let shown = PAGE, shownFor = ''; // 시험 기록 목록은 나눠서 그려요
export function records() {
  const R = recs().sort((a, b) => a.date.localeCompare(b.date)), subs = [...new Set(R.map(r => r.subject))];
  const recentSubject = R[R.length - 1]?.subject || '';
  let pick = store.get('recPick', recentSubject);
  if (!subs.includes(pick)) pick = recentSubject;
  if (!R.length) {
    app.innerHTML = pageTitle('분석') + `<div class="card empty"><p>시험을 한 번 치르면 점수 흐름과 약한 구간을 분석해 드립니다.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>` + backupCard();
    return bindBackup();
  }
  if (pick !== shownFor) { shownFor = pick; shown = PAGE; }
  const rs = R.filter(r => r.subject === pick), tgt = goalsData().targets[pick];
  const latest = rs[rs.length - 1], similar = rs.filter(r => sameExam(r, latest));
  const retries = new Map(rs.map(r => [r, replayFor(r).length]));
  const offer = retries.get(latest) && !replayed(latest.id);
  // 점수는 가장 최근 시험과 만점이 같은 것끼리만 계산해요. 목표도 만점이 맞을 때만 견줘요
  const cmp = sameMax(rs), full = maxOf(cmp.at(-1)), mixed = cmp.length < rs.length, unit = mixed ? ` (${full}점 만점)` : '';
  const tgtMax = targetMax(pick, rs, tgt), goal = tgtMax === full ? tgt : null;
  const avg = Math.round((cmp.reduce((a, r) => a + r.score, 0) / cmp.length) * 10) / 10, best = Math.max(...cmp.map(r => r.score));
  const total = Math.max(...rs.map(r => num(r.total) || 0)), bins = [];
  // 문항 수가 다른 시험이 섞여도 그 구간에 실제 있던 문항만 분모로 센다
  for (let s = 1; s <= total; s += 10) { const e = Math.min(total, s + 9); let wrong = 0, seen = 0; rs.forEach(r => { const t = num(r.total) || 0; if (t >= s) seen += Math.min(e, t) - s + 1; r.wrong.forEach(w => w.q >= s && w.q <= e && w.q <= t && wrong++); }); bins.push({ s, e, rate: seen ? wrong / seen : 0 }); }
  // 오답률이 같은 구간이 여럿이면 하나만 골라 말하지 않아요
  const pct = b => Math.round(b.rate * 100), top = Math.max(0, ...bins.map(pct)), worst = bins.filter(b => pct(b) === top), nm = worst.map(b => `${b.s}~${b.e}번`).join(', ');
  const unitCount = {}; wrongItems().filter(w => w.rec.subject === pick && w.unit).forEach(w => (unitCount[w.unit] = (unitCount[w.unit] || 0) + 1));
  const units = Object.entries(unitCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const timed = rs.filter(r => r.used > 0), avgUsed = timed.length ? Math.round(timed.reduce((a, r) => a + r.used, 0) / timed.length) : 0;
  const tip = [!top ? '' : worst.length > 2 ? `한 구간에 몰리지 않고 여러 구간에서 비슷하게 틀립니다 (${nm} 오답률 ${top}%).` : `${nm} 구간에서 가장 많이 틀립니다 (오답률 ${top}%).`, units[0] ? `오답노트에서 가장 많이 나온 단원은 "${esc(units[0][0])}"입니다.` : '틀린 문항에 단원을 적어 두면 약한 단원도 찾아 드립니다.'].filter(Boolean).join(' ');
  app.innerHTML = pageTitle('분석', '과목별 점수 흐름과 약한 곳') + `
  <div class="chips">${subs.map(s => `<button class="chipb ${s === pick ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  <section class="grid4">
    <div class="tile"><span>응시</span><b>${rs.length}<small>회</small></b></div>
    <div class="tile"><span>평균${unit}</span><b>${avg}</b></div>
    <div class="tile"><span>최고${unit}</span><b>${best}</b></div>
    <div class="tile"><span>평균 소요</span><b>${avgUsed ? fmt(avgUsed) : '-'}</b></div>
  </section>
  ${offer ? `<section class="mark-replay"><div><b>최근 시험에서 놓친 ${retries.get(latest)}칸</b><p>시험지에서 맞힌 답을 OMR에 다르게 옮겼습니다. 원래 번호로 다시 연습하세요.</p></div><button class="btn" data-replay="${esc(latest.id)}">다시 마킹</button></section>` : ''}
  <div class="card insight"><div class="ch"><b>한 줄 진단</b>${aiBtn('aidx', '실전쌤 진단')}</div><p>${tip}</p><div class="aiout" id="dxout" hidden></div></div>
  <div class="card insight aiwp"><div class="ch"><b>취약 단원 · 다음 시험 전략</b>${aiBtn('aiwp', '실전쌤 전략 짜기')}</div><p class="muted">과목별 점수 흐름과 구간 오답률로 약한 곳 순위와 시험까지 날짜별 계획을 짜 드립니다 · 오늘 실전쌤 ${aiLeft()}번 남음</p><div class="aiout" id="wpout" hidden></div></div>
  <section class="two">
    <div class="card"><div class="ch"><h3>점수 흐름</h3>${tgt ? `<span class="muted">목표 ${tgt}점${mixed && tgtMax ? ` (${tgtMax}점 만점)` : ''}</span>` : `<button class="link" data-go="goals">목표 정하기</button>`}</div>${similar.length !== rs.length ? '<p class="muted">최근 시험과 유형·체제·선택과목·문항 수·만점이 같은 기록만 비교합니다.</p>' : ''}${trendLine(similar, goal)}${chart(similar, goal)}</div>
    <div class="card"><h3>문항 구간별 오답률</h3>${bins.map(b => `<div class="goalrow"><span>${b.s}~${b.e}번</span><div class="meter warn"><i style="width:${Math.round(b.rate * 100)}%"></i></div><b>${Math.round(b.rate * 100)}%</b></div>`).join('')}
      <h3 class="mt">약한 단원</h3>${units.length ? units.map(([u, n]) => `<div class="goalrow"><span>${esc(u)}</span><div class="meter warn"><i style="width:${(n / units[0][1]) * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="muted">오답노트에서 단원을 적으면 여기에 모입니다.</p>'}</div>
  </section>
  <section class="two">
    <div class="card"><h3>번호별 오답 지도</h3><div id="heat"></div></div>
    <div class="card"><div class="ch"><h3>오답 유형</h3>${aiBtn('aimis', '실전쌤 오답 원인')}</div><div id="tagst"></div><div class="aiout" id="misout" hidden></div></div>
  </section>
  <button class="card rlink" data-go="report"><b>종합 성적 리포트</b><span>과목별 흐름, 자주 틀리는 구간, 옮겨 적기 손실, 다음 시험 할 일을 A4 한 장으로${isPlus() ? '' : ' · 플러스'}</span></button>
  <div class="rcprint"><div class="ch"><h3 class="mt">모의고사 성적표</h3><button class="btn" id="rcpr">${icon('print')}인쇄</button></div><div id="rcard"></div></div>
  <h3 class="mt">시험 기록</h3>
  <div class="nlist">${rs.slice().reverse().slice(0, shown).map(r => `
    <details class="card rec"><summary><span>${esc(r.date)}</span><b>${esc(String(r.title).startsWith(r.date) && String(r.title).slice(r.date.length).trim() || r.title)}${typeof r.memo === 'string' && r.memo ? ' <i class="memodot" title="메모 있음" aria-label="메모 있음"></i>' : ''}</b><strong>${esc(r.score)}<small>/${esc(r.max)}</small>${deltaPill(rs, r)}</strong></summary>
    <p class="muted">${[r.right != null && r.right !== '' && `${esc(r.right)}/${esc(r.total)} 맞음`, r.used > 0 && fmt(r.used), gradeOf(r) && `${esc(gradeOf(r))}등급`, r.choice && esc(r.choice)].filter(Boolean).join(' · ')}</p>
    ${typeof r.memo === 'string' && r.memo ? `<p class="rmemo-v">메모 · ${esc(r.memo)}</p>` : ''}
    ${retries.get(r) ? `<button class="btn replay-past" data-replay="${esc(r.id)}">놓친 ${retries.get(r)}칸 다시 마킹</button>` : ''}
    ${r.wrong.length ? `<p class="wl">틀린 번호 ${esc(r.wrong.map(w => w.q).join(', '))} <button class="link" data-renote="${esc(r.id)}">오답 다시 풀기</button></p><button class="btn ai sm" data-reflect="${esc(r.id)}">${icon('spark')}실전쌤 복기 질문</button><div class="aiout reflect" data-rflout="${esc(r.id)}" hidden></div>` : ''}
    ${typeof r.coach === 'string' && r.coach ? `<div class="card coachcard"><p class="xh">AI 시험 코치</p><div class="aiout">${rich(r.coach)}</div></div>` : ''}
    <div data-cut="${esc(r.id)}"></div>
    <button class="link danger" data-del="${esc(r.id)}">기록 지우기</button></details>`).join('')}${rs.length > shown ? `<button class="btn" id="rmore">${Math.min(PAGE, rs.length - shown)}개 더 보기 · 남은 ${rs.length - shown}개</button>` : ''}</div>` + backupCard();
  renderHeatmap($('#heat'), R, pick); renderTagStats($('#tagst'), pick, R); renderReportCard($('#rcard'), R);
  $('#rcpr').onclick = () => { document.body.classList.add('printing-report'); try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있습니다. 웹사이트에서 열어 인쇄해 주세요'); } setTimeout(() => document.body.classList.remove('printing-report'), 500); };
  const more = $('#rmore'); if (more) more.onclick = () => { const at = shown, y = scrollY; shown += PAGE; records(); scrollTo(0, y); $$('details.rec')[at]?.querySelector('summary').focus({ preventScroll: true }); };
  // 등급컷 칸은 기록을 펼칠 때 만들어요(기록이 수백 개면 화면이 늦게 열려요)
  $$('details.rec').forEach(dt => dt.addEventListener('toggle', () => { const el = $('[data-cut]', dt), r = rs.find(x => String(x.id) === el.dataset.cut); if (dt.open && r && !el.firstChild) renderCutEditor(el, r, g => { setGrade(r.id, g); records(); }); }));
  $$('[data-s]').forEach(b => b.onclick = () => { store.set('recPick', b.dataset.s); records(); });
  $$('[data-replay]').forEach(b => b.onclick = () => {
    const r = rs.find(x => String(x.id) === b.dataset.replay);
    if (r) go('drill', { replayId: r.id });
  });
  $$('[data-renote]').forEach(b => b.onclick = () => { const r = rs.find(x => String(x.id) === b.dataset.renote); if (r) { store.set('noteF', { st: 'open', s: '전체', u: '전체', r: r.id }); go('notes'); } });
  $$('[data-reflect]').forEach(b => { const r = rs.find(x => String(x.id) === b.dataset.reflect); if (r) bindReflect(b, [...document.querySelectorAll('[data-rflout]')].find(o => o.dataset.rflout === String(r.id)), r); });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (await ask('이 시험 기록을 지우시겠습니까? 이 시험의 오답노트도 함께 사라집니다.', '지우기')) { const dl = store.get('deleted', []); store.set('deleted', (Array.isArray(dl) ? dl : []).concat(b.dataset.del).slice(-500)); store.set('records', recs().filter(r => String(r.id) !== b.dataset.del)); { const n = store.get('notes', {}); if (isObj(n)) store.set('notes', Object.fromEntries(Object.entries(n).filter(([k]) => !k.startsWith(b.dataset.del + ':')))); } records(); } });
  $('#aidx').onclick = async e => {
    const j = await askAI('diagnose', { subject: pick, scores: rs.slice(-10).map(r => `${r.date} ${r.score}/${r.max}${r.used > 0 ? ` (${fmt(r.used)})` : ''}`), target: goal || null, bins: bins.map(b => `${b.s}~${b.e}번 ${Math.round(b.rate * 100)}%`), units, study: hm(week().reduce((a, x) => a + x.sec, 0)) }, e.currentTarget);
    const o = $('#dxout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  $('#aimis').onclick = async e => {
    const j = await askAI('mistakes', mistakesPayload(R), e.currentTarget);
    const o = $('#misout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  $('#aiwp').onclick = async e => {
    const j = await askAI('weakplan', weakplanPayload(R), e.currentTarget);
    const o = $('#wpout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  bindBackup();
}
// AI 오답 원인 분석 · 취약 단원 전략에 보낼 기록 (이름·학교 같은 개인 정보는 넣지 않아요)
export const pct = r => Math.round(Math.min(100, (r.score / (r.max || 100)) * 100));
export const bySubject = R => { const m = {}; R.forEach(r => (m[r.subject] ||= []).push(r)); return m; };
export function mistakesPayload(R) {
  const { counts } = tagCounts('전체', R), m = bySubject(R);
  return {
    tags: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
    wrong: Object.fromEntries(Object.entries(m).slice(0, 8).map(([s, l]) => [s, l.slice(-3).map(r => `${r.date}: ${r.wrong.map(w => w.q).slice(0, 30).join(',') || '없음'}`)])),
    scores: R.slice(-10).map(r => `${r.date} ${r.subject} ${r.score}/${r.max}`),
  };
}
export function weakplanPayload(R) {
  const m = bySubject(R), g = goalsData(), nx = nextExam();
  const subjects = Object.entries(m).slice(0, 8).map(([s, l]) => { const last = l.slice(-5).map(pct); return { 과목: s, 최근: last.map(p => p + '%'), 흐름: last.length > 1 ? `${last[last.length - 1] - last[0] >= 0 ? '+' : ''}${last[last.length - 1] - last[0]}%p` : '-', ...(targetMax(s, l, g.targets[s]) ? { 목표: `${g.targets[s]}/${targetMax(s, l, g.targets[s])}점` } : {}) }; });
  const bins = Object.fromEntries(Object.entries(m).slice(0, 8).map(([s, l]) => { const rs = l.slice(-10), total = Math.max(...rs.map(r => r.total)), out = [];
    for (let a = 1; a <= total; a += 10) { const b = Math.min(total, a + 9); let w = 0, n = 0; rs.forEach(r => { if (r.total >= a) { n += Math.min(b, r.total) - a + 1; r.wrong.forEach(x => x.q >= a && x.q <= b && w++); } }); out.push(`${a}~${b}번 ${n ? Math.round((w / n) * 100) : 0}%`); }
    return [s, out]; }));
  const days = nx ? nx.dday : g.dday.date && dayDiff(g.dday.date) >= 0 ? dayDiff(g.dday.date) : null;
  return { subjects, bins, days, exam: nx ? String(nx.name).slice(0, 30) : g.dday.date ? g.dday.label : '' };
}
export const backupCard = () => `<div class="card tools"><span class="muted">시험 기록·오답노트·공부 시간을 파일로 따로 보관할 수 있습니다. 암기 카드까지 모두 담으려면 <button class="link" data-go="lf-backup">전체 백업</button>을 쓰세요.</span><div class="row"><button class="btn" id="exp">백업 파일 저장</button><button class="btn" id="cp">백업 복사</button><label class="btn file">불러오기<input type="file" id="imp" accept=".json,application/json" hidden></label></div></div>`;
// 백업의 답은 시험지·OMR에 실제로 남을 수 있는 값만 비교합니다. 배열이나 객체는 답으로 바꾸지 않습니다.
function backupAnswer(value, omr = false) {
  if (typeof value !== 'string' && !Number.isInteger(value)) return null;
  const s = String(value).trim();
  if (omr && (s === '중복' || s === '오류')) return s;
  return /^(?:[①-⑤]|\d{1,3}|-)$/.test(s) ? normAns(s) : null;
}

function restoreMarking(raw, rec) {
  if (rec.type === 'suneung' && ['y27', 'y28'].includes(raw.sys)) rec.sys = raw.sys;
  if (raw.transfer === null || (Number.isInteger(raw.transfer) && raw.transfer >= 0 && raw.transfer <= 36000)) rec.transfer = raw.transfer;
  if (!Array.isArray(raw.mis)) return rec;
  const wrong = markingByQuestion(raw.wrong, rec.total), mis = [];
  for (const [q, m] of markingByQuestion(raw.mis, rec.total)) {
    if (!m || !Number.isFinite(m.lost) || m.lost < 0 || m.lost > Math.min(rec.max, Number.MAX_SAFE_INTEGER)) continue;
    const s = backupAnswer(m.s), o = backupAnswer(m.o, true), w = wrong.get(q);
    if (!s || !o || s === o || sameAns(s, o) || w === null) continue;
    if (w && (o !== backupAnswer(w.a, true) || (w.s != null && typeof w.s !== 'boolean'))) continue;
    if (w?.s === false && (!/^[1-5-]$/.test(s) || !/^(?:[1-5-]|중복)$/.test(o))) continue;
    // 시험지에서 정답을 골랐다는 근거가 있을 때만 놓친 점수를 복원합니다.
    if (m.lost > 0 && (!w || !sameAns(s, backupAnswer(w.k)))) continue;
    mis.push({ q, s, o, lost: m.lost });
  }
  if (mis.length || !raw.mis.length) rec.mis = mis;
  return rec;
}

export function bindBackup() {
  const data = () => JSON.stringify({ v: 2, records: recs(), notes: store.get('notes', {}), study: studyLog(), goals: goalsData(), todos: todos(), photoNotes: photoNotes(), ...exportStats() });
  $('#exp').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data()], { type: 'application/json' })); a.download = `suneungsiljeon-${today()}.json`; a.click(); } catch { toast('이 화면에서는 파일 저장이 막혀 있습니다. 백업 복사를 써 주세요'); } };
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(data()); toast('백업을 복사했습니다. 메모 앱에 붙여 넣어 두세요'); } catch { toast('이 화면에서는 복사가 막혀 있습니다'); } };
  $('#imp').onchange = async e => {
    try {
      const f = e.target.files[0];
      if (f.size > 10e6) return toast('백업 파일이 너무 큽니다. 수능실전에서 내보낸 파일인지 확인해 주세요');
      let skip = 0, cut = 0, lost = 0;
      const d = JSON.parse(await f.text()), inR = Array.isArray(d) ? d : d?.records;
      if (!Array.isArray(inR)) throw 0;
      // 백업 파일은 그대로 믿지 않아요: 형식이 맞는 줄만 받고, 숫자·글자로 바꾸고, 길이를 잘라요
      const S = (v, n = 60) => String(v ?? '').slice(0, n);
      const ids = new Set(recs().map(r => String(r.id)));
      const answer = (v, fallback) => backupAnswer(v, true) ?? (key(v) ? S(v, 12) : fallback);
      // 칸마다 다듬은 뒤, 옮겨 적기 기록은 답과 앞뒤가 맞는 것만 되살려요
      const restored = r => { const { mis, transfer, ...rec } = cleanRecord(r); return restoreMarking(r, { ...rec, wrong: rec.wrong.map(w => ({ ...w, a: answer(w.a, '-'), k: answer(w.k, '?') })) }); };
      const inRecs = inR.filter(r => isObj(r) && key(r.id) && (isDay(r.date) || (skip++, false)) && !ids.has(S(r.id, 40)) && ids.add(S(r.id, 40))).map(restored);
      put('records', recs().concat(inRecs).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id)));
      revive(inRecs.map(r => r.id));
      if (isObj(d.notes)) {
        const add = {}, cur = store.get('notes', {});
        for (const [k, v] of Object.entries(d.notes)) if (isObj(v) && k.length <= 80) add[k] = { status: v.status === 'done' ? 'done' : 'open', unit: S(v.unit, 30), memo: S(v.memo, 400), tries: Math.max(0, Math.round(num(v.tries))), ai: S(v.ai, 6000), sim: S(v.sim, 6000), tags: cleanTags(v.tags), ...(isDay(v.due) ? { due: v.due } : {}), ...(isDay(v.solved) ? { solved: v.solved } : {}) };
        put('notes', { ...add, ...(isObj(cur) ? cur : {}) });
      }
      if (Array.isArray(d.study)) {
        const sid = new Set(studyLog().map(x => String(x.id)));
        const add = d.study.filter(x => isObj(x) && isDay(x.date) && num(x.sec) > 0).map(x => ({ id: S(key(x.id) ? x.id : Math.random().toString(36).slice(2), 40), date: x.date, subject: S(x.subject || '기타', 20), sec: Math.min(86400, Math.round(num(x.sec))), ...(x.manual ? { manual: 1 } : {}) })).filter(x => !sid.has(x.id) && sid.add(x.id));
        const all = studyLog().concat(add);
        cut = Math.max(0, all.length - 2000);
        put('study', all.slice(-2000));
      }
      if (isObj(d.goals) && !goalsData().dday.date) {
        const dd = isObj(d.goals.dday) ? d.goals.dday : {}, tg = isObj(d.goals.targets) ? d.goals.targets : {};
        put('goals', { dday: { label: S(dd.label ?? '수능', 16), date: isDay(dd.date) ? dd.date : '' }, targets: Object.fromEntries(Object.entries(tg).filter(([k, v]) => k.length <= 30 && key(v) && Number.isFinite(+v)).map(([k, v]) => [k, Math.min(1000, Math.max(0, +v))])) });
      }
      if (isObj(d.todos)) {
        const t = todos();
        for (const [k, l] of Object.entries(d.todos)) {
          if (!isDay(k) || !Array.isArray(l) || (Array.isArray(t[k]) && t[k].length)) continue;
          const v = l.filter(x => isObj(x) && String(x.t ?? '').trim()).slice(0, 50).map(x => ({ t: S(x.t).trim(), done: !!x.done, ...(num(x.min) > 0 ? { min: Math.min(600, Math.round(num(x.min))) } : {}) }));
          if (v.length) t[k] = v;
        }
        const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; put('todos', t);
      }
      if (Array.isArray(d.photoNotes)) {
        const cur = photoNotes(), have = new Set(cur.map(x => x.id));
        const add = cleanPhotoNotes(d.photoNotes.slice(0, 500), today()).map(x => ({ ...x, id: S(x.id, 40), subject: S(x.subject, 20), title: S(x.title), k: S(x.k, 12), ai: S(x.ai, 6000), sim: S(x.sim, 6000), memo: S(x.memo, 400) })).filter(x => !have.has(x.id) && have.add(x.id));
        const room = Math.max(0, PHOTO_MAX - cur.length); lost = Math.max(0, add.length - room);
        if (room && add.length) put('photoNotes', [...add.slice(-room), ...cur]);
      }
      try { importStats(d); } catch {}
      const note = [skip && `날짜가 깨진 기록 ${skip}개는 건너뛰었습니다`, cut && `오래된 순공 기록 ${cut}개는 2000개 한도라 빠졌습니다`, lost && `사진 풀이 ${lost}개는 ${PHOTO_MAX}개 한도라 빠졌습니다`].filter(Boolean).join('. ');
      toast(note ? `불러왔습니다. ${note}` : '불러왔습니다'); records();
    } catch (x) { toast(x === FULL ? '저장 공간이 부족해 백업을 다 불러오지 못했습니다. 필요 없는 기록을 지운 뒤 다시 불러오세요' : '백업 파일을 읽지 못했습니다'); if (x === FULL) records(); }
  };
}
const r1 = v => Math.round(v * 10) / 10, sg = d => (d > 0 ? '+' : d < 0 ? '-' : '±') + Math.abs(d);
// 최근 3회 평균과 그 앞 3회 평균 비교 (기록이 4개 미만이면 숨겨요)
function trendLine(rs, tgt) {
  const ok = rs.filter(r => Number.isFinite(+r.score));
  if (ok.length < 4) return '';
  const avgOf = a => a.reduce((t, r) => t + +r.score, 0) / a.length;
  const cur = r1(avgOf(ok.slice(-3))), prev = r1(avgOf(ok.slice(-6, -3))), d = r1(cur - prev);
  const gap = +tgt > 0 ? r1(+tgt - cur) : null;
  const goal = gap === null ? '' : gap <= 0 ? ' · 목표 달성' : ` · 목표까지 ${gap}점`;
  return `<p class="trendln">최근 3회 평균 ${cur} · 이전 ${ok.length >= 6 ? 3 : ok.length - 3}회보다 <b class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${sg(d)}</b>${goal}</p>`;
}
// 같은 시험 체제와 유형, 문항 수, 만점의 이전 기록과 비교해요.
function deltaPill(rs, r) {
  let p;
  for (let i = rs.indexOf(r) - 1; i >= 0; i--) if (sameExam(rs[i], r)) { p = rs[i]; break; }
  if (!p || !Number.isFinite(+r.score) || !Number.isFinite(+p.score)) return '';
  const d = r1(r.score - p.score);
  return ` <em class="rdlt ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${sg(d)}</em>`;
}
export function chart(rs, tgt) {
  if (rs.length < 2) return `<p class="muted">기록이 두 번 이상 쌓이면 그래프가 그려집니다.</p>`;
  // 만점이 다른 시험이 섞이거나 목표가 첫 시험 만점보다 높아도 점과 목표선이 그래프 밖으로 나가지 않게 가장 큰 값에 맞춰요
  const tg = +tgt > 0 ? +tgt : 0, W = 340, H = 170, L = 30, T = 18, B = 24, n = rs.length;
  const max = Math.max(1, ...rs.map(r => +r.max || 100), ...rs.map(r => +r.score || 0), tg);
  const x = i => L + (i * (W - L - 14)) / (n - 1), y = v => T + (1 - v / max) * (H - T - B);
  const pts = rs.map((r, i) => `${x(i)},${y(r.score)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="점수 흐름">
    ${[0, .5, 1].map(f => `<line x1="${L}" x2="${W - 6}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${Math.round(max * f * 10) / 10}</text>`).join('')}
    ${tg ? `<line x1="${L}" x2="${W - 6}" y1="${y(tg)}" y2="${y(tg)}" class="tgt"/>` : ''}
    <polygon points="${L},${y(0)} ${pts} ${x(n - 1)},${y(0)}" class="area"/>
    <polyline points="${pts}" class="line"/>
    ${rs.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.score)}" r="3.5" class="dot"/>${n <= 8 || i === n - 1 ? `<text x="${x(i)}" y="${y(r.score) - 9}" text-anchor="middle" class="val">${esc(r.score)}</text>` : ''}`).join('')}
  </svg>`;
}
