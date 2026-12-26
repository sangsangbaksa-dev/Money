// 고교학점제 과목 선택: 학교가 여는 과목·희망 학과로 학기별 과목 조합 2~3안, 수능 겹침, 대학별 권장 과목(출처 있는 것만)
import { store } from '../core/store.js';
import { pageTitle, toast } from '../core/ui.js';
import { $, $$, app, esc, rich } from '../core/util.js';
import { catalogNames, makePlans, matchMajor, parseOffered, suneungSet } from '../domain/course.js';
import { isObj, recs } from '../domain/model.js';
import { aiBtn, askAI } from '../services/ai.js';

const TEXT_MAX = 20000; // 편성표를 통째로 붙여 넣어도 들어가는 길이
let DATA = null, loading = null;
const load = () => (DATA ? Promise.resolve(DATA) : (loading ||= fetch('data/course-reco.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => (DATA = d)).finally(() => { loading = null; })));
const saved = () => { const s = store.get('course', {}); return isObj(s) ? s : {}; };
const save = patch => store.set('course', { ...saved(), ...patch });
const seg = (name, list, on) => `<div class="seg" data-seg="${name}">${list.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(v) === String(on) ? 'on' : ''}" aria-pressed="${String(v) === String(on)}">${l}</button>`).join('')}</div>`;
const srcLink = (s, id) => { const x = s?.[id]; return x ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.org)}</a> · ${esc(x.kind)} · 확인 ${esc(x.checked)}` : '출처 미확인'; };

export function course() {
  app.innerHTML = pageTitle('고교학점제 과목 선택', '학교가 여는 과목과 희망 학과로 학기별 조합을 만들어 봅니다.') + `<p class="muted" id="cLoad">과목 자료를 불러오는 중입니다…</p>`;
  load().then(d => { if (document.body.dataset.view === 'course') draw(d); }).catch(() => {
    const p = $('#cLoad'); if (!p) return;
    p.innerHTML = '과목 자료를 불러올 수 없습니다. 인터넷에 연결한 뒤 다시 불러와 주세요. <button class="btn" id="cRetry">다시 불러오기</button>';
    $('#cRetry').onclick = course;
  });
}

function draw(D) {
  const s = saved(), names = catalogNames(D), checks = new Set(Array.isArray(s.checks) ? s.checks : []);
  const groups = (D.catalog?.groups || []).map(g => `<fieldset class="cgrp"><legend>${esc(g.area)} · ${esc(g.kind)}</legend>${g.names.map(n => `<label class="cchk"><input type="checkbox" value="${esc(n)}" ${checks.has(n) ? 'checked' : ''}>${esc(n)}</label>`).join('')}</fieldset>`).join('');
  app.innerHTML = pageTitle('고교학점제 과목 선택', '학교가 여는 과목과 희망 학과로 학기별 조합을 만들어 봅니다.') + `
  <section class="card course-in">
    <h2>지금 학년</h2>${seg('g', [[1, '1학년'], [2, '2학년'], [3, '3학년']], s.g || 1)}
    <h2>희망 계열</h2>${seg('track', [['nat', '자연·공학·의약'], ['hum', '인문·사회·상경'], ['', '미정']], s.track ?? '')}
    <label class="cfld"><b>희망 학과</b><input id="cMajor" maxlength="30" placeholder="예: 컴퓨터공학과, 간호학과, 경영학과" value="${esc(s.major || '')}"></label>
    <p class="muted" id="cMatch"></p>
    <label class="cfld"><b>학기마다 직접 고르는 과목 수</b><select id="cPer">${[3, 4, 5, 6].map(n => `<option ${+(s.per || 4) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="cfld"><b>학교가 여는 선택 과목</b><textarea id="cText" rows="4" maxlength="${TEXT_MAX}" placeholder="학교 교육과정 편성표의 과목 이름 붙여 넣기 (줄바꿈이나 쉼표로 구분)">${esc(s.text || '')}</textarea></label>
    <details class="cdet"${checks.size ? ' open' : ''}><summary>목록에서 체크하기</summary><p class="muted">${esc(D.catalog?.note || '')}</p>${groups}</details>
    <p class="muted">붙여 넣은 과목과 체크한 과목을 합쳐 사용합니다. 둘 다 비어 있으면 위 목록 전체에서 선택합니다.</p>
    <button class="btn pri big" id="cGo">조합 만들기</button>
  </section>
  <div id="cOut"></div>
  <section class="card cfoot"><p><b>최종 선택은 꼭 학교 진로 선생님과 확인하세요.</b> 학교마다 여는 과목·학기·학점이 다르고, 대학 권장 과목은 바뀔 수 있습니다. 여기 표시된 조합은 참고용입니다.</p></section>`;
  const major = () => matchMajor($('#cMajor').value, D.majors);
  const showMatch = () => { const m = major(), v = $('#cMajor').value.trim(); $('#cMatch').textContent = !v ? '' : m ? `학과 묶음: ${m.label}` : '맞는 학과 묶음을 찾을 수 없습니다. 대학별 권장 과목은 "미확인"으로 표시됩니다.'; };
  // 적는 대로 저장해요. 다른 탭에 다녀와도 남아 있게
  const keep = () => save(entered(read(names)));
  $$('[data-seg] button').forEach(b => b.addEventListener('click', () => { const box = b.parentElement; box.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); keep(); }));
  $('.course-in').addEventListener('input', keep);
  $('#cMajor').addEventListener('input', showMatch); showMatch();
  $('#cGo').addEventListener('click', () => run(D, names, major()));
  if (s.done) run(D, names, major(), true);
}

function read(names) {
  const segv = n => $(`[data-seg="${n}"] .on`)?.dataset.v ?? '';
  const checks = $$('.cdet input:checked').map(x => x.value);
  const text = $('#cText').value;
  const offered = [...new Set([...parseOffered(text, names), ...checks])];
  return { g: +segv('g') || 1, track: segv('track'), major: $('#cMajor').value.trim(), per: +$('#cPer').value || 4, text, checks, offered };
}

const entered = f => ({ g: f.g, track: f.track, major: f.major, per: f.per, text: f.text.slice(0, TEXT_MAX), checks: f.checks });

function run(D, names, m, quiet) {
  const f = read(names);
  save({ ...entered(f), done: true });
  const R = makePlans(D, { grade: f.g, track: f.track, major: m, offered: f.offered, records: recs(), per: f.per });
  const sun = suneungSet(D);
  const tag = n => `<span class="csub${sun.has(n) ? ' sun' : ''}${R.reco.core.has(n) ? ' core' : R.reco.rec.has(n) ? ' rec' : ''}">${esc(n)}</span>`;
  const sc = R.score.by, scKeys = Object.keys(sc);
  const scoreCard = scKeys.length
    ? `<section class="card"><h2>내 수능실전 기록</h2><p>${scKeys.map(a => `${a} 최근 ${sc[a].n}회 평균 <b>${sc[a].pct}%</b>`).join(' · ')}</p>${R.score.weak ? `<p class="muted">가장 약한 ${esc(R.score.weak)}의 수능 범위 과목을 더 포함한 안이 있습니다.</p>` : ''}</section>`
    : `<section class="card"><h2>내 수능실전 기록</h2><p class="muted">아직 국어·수학·영어 시험 기록이 없습니다. 모의고사를 한 번 보면 약한 영역도 함께 반영합니다.</p></section>`;
  const plans = R.plans.map((p, i) => `<section class="card cplan"><h2>${i + 1}안 · ${esc(p.title)}</h2>
    <p class="muted">수능 범위 ${p.sunCount}개 · 핵심 ${p.coreCount}개 · 권장 ${p.recCount}개</p>
    <div class="csems">${p.sems.map(x => `<div class="csem"><b>${esc(x.label.replace('-', '학년 '))}학기</b><div>${x.subjects.length ? x.subjects.map(tag).join('') : '<span class="muted">-</span>'}</div></div>`).join('')}</div>
    <ul class="cpro">${p.pros.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${p.cons.length ? `<ul class="ccon">${p.cons.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</section>`).join('');
  const rows = R.rows.length
    ? `<div class="ctbl"><table><thead><tr><th>대학·모집단위</th><th>핵심</th><th>권장·안내</th><th>출처</th></tr></thead><tbody>${R.rows.map(r => `<tr><td><b>${esc(r.univ)}</b> ${esc(r.unit)}</td><td>${r.core.length ? esc(r.core.join(', ')) : '-'}</td><td>${esc([r.rec.join(', '), r.note].filter(Boolean).join(' / ') || '-')}</td><td class="csrc">${srcLink(D.sources, r.src)}</td></tr>`).join('')}</tbody></table></div>`
    : `<p><b>미확인</b>: ${m ? `${esc(m.label)} 묶음은` : '이 학과는'} 출처를 확인한 대학 자료가 아직 없습니다. 지원할 대학 입학처의 권장 과목 안내를 직접 확인해 주세요.</p>`;
  const miss = R.missing.length ? `<p class="muted">학교 목록에 없는 권장 과목: ${esc(R.missing.join(', '))}. 다른 방법으로 수강할 수 있는지 학교에 문의하세요.</p>` : '';
  const sunCard = `<section class="card"><h2>2028 수능 과목</h2><p class="muted">${esc(D.suneung?.note || '')}</p><ul class="csun">${(D.suneung?.areas || []).map(a => `<li><b>${esc(a.area)}</b> ${esc(a.subjects.join(', '))}</li>`).join('')}</ul><p class="muted csrc">출처: ${(D.suneung?.src || []).map(id => srcLink(D.sources, id)).join(' / ')}</p></section>`;
  $('#cOut').innerHTML = scoreCard +
    `<p class="clegend"><span class="csub sun">수능 범위</span><span class="csub core">핵심</span><span class="csub rec">권장</span> 표시는 아래 대학 자료 기준입니다.</p>` +
    (R.plans.length ? plans : '<section class="card"><p>과목이 너무 적어 조합을 만들 수 없습니다. 과목을 더 입력해 주세요.</p></section>') +
    (R.plans.length === 1 ? '<p class="muted">학교 과목 수와 고를 과목 수가 비슷해서 조합이 하나뿐입니다. 학기마다 고르는 과목 수를 줄이거나 과목을 더 추가해 보세요.</p>' : '') +
    `<section class="card"><h2>대학별 권장 과목${m ? ` · ${esc(m.label)}` : ''}</h2><p class="muted">${esc(D.about || '')}</p>${rows}${miss}</section>` +
    `<section class="card"><h2>실전쌤에게 질문하기</h2><p class="muted">${R.plans.length > 1 ? `위 ${R.plans.length}개 안을 비교해 나에게 맞는 안을 추천받습니다.` : '이 안이 나에게 맞는지 살펴봅니다.'} 하루 AI 횟수를 1번 사용합니다.</p>${aiBtn('cAi', R.plans.length > 1 ? '어떤 안이 좋은지 묻기' : '이 안이 괜찮은지 묻기')}<div id="cAiOut" class="cai"></div></section>` +
    sunCard;
  $('#cAi').addEventListener('click', async e => {
    // 답을 기다리는 동안 화면을 떠나거나 조합을 다시 만들면 이 칸은 없어져요. 그땐 넣지 않아요
    const out = $('#cAiOut');
    const j = await askAI('course', {
      grade: f.g, track: f.track || m?.track || '', major: f.major, group: m?.label || '',
      weak: R.score.weak, scores: Object.fromEntries(scKeys.map(a => [a, sc[a].pct])),
      plans: R.plans.map(p => ({ title: p.title, sems: p.sems.map(x => ({ s: x.label, l: x.subjects })), pros: p.pros, cons: p.cons })),
      reco: R.rows.slice(0, 8).map(r => `${r.univ} ${r.unit}: 핵심 ${r.core.join(', ') || '-'} / ${[r.rec.join(', '), r.note].filter(Boolean).join(' / ')}`),
      missing: R.missing,
    }, e.currentTarget);
    if (j?.text && out?.isConnected) out.innerHTML = rich(j.text);
  });
  if (!quiet) { toast(R.plans.length ? `조합 ${R.plans.length}안을 만들었습니다.` : '과목을 더 입력해 주세요'); $('#cOut').scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }
}
