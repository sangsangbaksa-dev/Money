// 이미 푼 시험의 일부를 같은 반의 새 시험으로 만듭니다. 원본과 학생 답안은 읽기만 합니다.
import { $, $$, esc, today } from '../core/util.js';
import { icon } from '../core/ui.js';
import { wireNumberSheet } from './academy-retest-numbers.js';
import { wireAcademyClip } from './academy-clip.js';
import { addOriginalReference } from './academy-original.js';
import { mendExam, r1, TAG_MAX } from '../domain/academy.js';
import { personalReview, watchSubmissions } from '../domain/academy-personal.js';
import { validDay } from '../lib/calendar-day.js';
import { retestDates } from './academy-retest-print.js';

const belongs = (row, x) => (!row.org_id || row.org_id === x.org_id) && (!row.class_id || row.class_id === x.class_id);
const choice = (value, k) => (typeof value === 'number' || typeof value === 'string') &&
  /^[0-5]$/.test(String(value)) && +value <= k ? +value : null;
const sourceKey = x => JSON.stringify([x.org_id, x.class_id, x.id, x.subject, x.title, x.exam_date, x.n, x.choices, x.answers, x.points, x.tags]);

// 제출한 빈칸(0)은 오답입니다. 문항 기록 자체가 없거나 중복된 학생은 그 문항의 집계에서 뺍니다.
export function retestItems(x, st, records) {
  const k = +x.choices, n = +x.n;
  if (![4, 5].includes(k) || !Number.isInteger(n) || n < 1 || n > 100 ||
    !Array.isArray(x.answers) || !Array.isArray(x.points) || x.tags != null && !Array.isArray(x.tags)) return [];
  const ids = new Set(st.filter(s => s?.id && belongs(s, x)).map(s => s.id)), seen = new Map();
  for (const row of Object.values(records || {})) {
    if (!row || !ids.has(row.roster_id) || !belongs(row, x) || row.exam_id && row.exam_id !== x.id) continue;
    seen.set(row.roster_id, seen.has(row.roster_id) ? null : row.answers);
  }
  const answers = [...seen.values()].filter(Array.isArray), items = [];
  for (let i = 0; i < n; i++) {
    const answer = choice(x.answers[i], k), points = x.points[i], tag = x.tags?.[i] ?? '';
    if (!answer || typeof points !== 'number' || !Number.isFinite(points) || points <= 0 ||
      typeof tag !== 'string' || tag.length > TAG_MAX) continue;
    let wrong = 0, total = 0;
    for (const a of answers) {
      const v = choice(a[i], k);
      if (v == null) continue;
      total++;
      if (v !== answer) wrong++;
    }
    if (wrong) items.push({ q: i + 1, answer, points, tag, wrong, total });
  }
  return items.sort((a, b) => b.wrong - a.wrong || a.q - b.q);
}

function review(x, cls, picked, demo) {
  const points = r1(picked.reduce((sum, p) => sum + p.points, 0));
  return `<h3 tabindex="-1">재시험 초안</h3>
    <p>${esc(cls.name)} · ${esc(x.subject || '과목 미지정')} · ${x.choices}지선다 · ${picked.length}문항 · ${points}점</p>
    <p class="muted small">원문 순서대로 1번부터 새로 매깁니다. 원문 번호는 저장되지 않습니다. 번호표가 필요하면 이 화면에서 인쇄하세요.</p>
    <table class="actable" aria-label="원문과 재시험 문항 대조"><thead><tr><th>재시험</th><th>원문</th><th>정답</th><th>배점</th><th>유형</th></tr></thead>
    <tbody>${picked.map((p, i) => `<tr><th scope="row">${i + 1}번</th><td>${p.q}번</td><td>${p.answer}</td><td>${p.points}</td><td>${esc(p.tag || '미지정')}</td></tr>`).join('')}</tbody></table>
    <button type="button" class="btn" id="acrd-numbers">${icon('print')} 학생용 번호표 인쇄</button>
    <p class="muted small">재시험 번호와 원문 번호만 인쇄합니다.</p>` + (demo ? '' : `
    <div class="acform">
      <label>재시험 이름<input id="acrd-title" maxlength="60" required value="${esc(String(x.title).slice(0, 56).trim() + ' 재시험')}"></label>
      <label>재시험 날짜<input id="acrd-day" type="date" min="${esc(x.exam_date)}" value="${x.exam_date > today() ? x.exam_date : today()}" required></label>
    </div>
    <label class="acrd-check"><input id="acrd-confirm" type="checkbox">원문 번호와 정답, 배점, 유형을 확인했습니다.</label>
    <button class="btn pri" type="button" id="acrd-save" disabled>새 시험 저장</button>
    <p role="status" id="acrd-status"></p>`);
}

export function mountRetestDraft({ anchor, org, cls, st, exams, loaded, current, open }, io) {
  const demo = !io;
  if (!anchor || !org?.id || !cls?.id || cls.org_id && cls.org_id !== org.id || !current()) return;
  const sameClass = exams.filter(x => x?.id && x.org_id === org.id && x.class_id === cls.id && validDay(x.exam_date));
  const sources = sameClass.filter(x => loaded[x.id]).map(mendExam), dates = retestDates(sameClass);
  if (!sources.length) return;
  const panel = document.createElement('details');
  panel.id = 'acrd';
  panel.className = 'card';
  panel.innerHTML = `<summary>오답 문항으로 재시험 만들기</summary>
    <p class="muted small">${demo ? '예시 반에서 문항을 고르고 번호표나 개인 복습지를 인쇄해 보세요. 새 시험은 저장하지 않습니다.' : `기존 시험과 성적은 유지하고 ${esc(cls.name)}에 새 시험을 만듭니다.`}</p>
    ${sources.length > 1 ? `<label class="acform">기준 시험<select id="acrd-source">${sources.map((x, i) =>
      `<option value="${i}">${esc([dates.get(x.id), x.subject, x.title].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>`
      : `<p>기준 시험 · ${esc(dates.get(sources[0].id))} · ${esc(sources[0].title)}</p>`}
    <div id="acrd-list"></div><section id="acrd-review"></section>`;
  anchor.after(panel);
  const source = $('#acrd-source', panel), list = $('#acrd-list', panel), box = $('#acrd-review', panel);
  const live = () => panel.isConnected && current();
  let busy = false, cancelClip;

  async function save(x, key, picked, unchanged) {
    const agree = $('#acrd-confirm', box), status = $('#acrd-status', box);
    if (busy || !live() || !agree?.checked) return;
    if (!unchanged()) return;
    const title = $('#acrd-title', box).value.trim(), day = $('#acrd-day', box).value;
    if (!title || title.length > 60) { status.textContent = '재시험 이름을 입력해 주세요.'; return; }
    if (!validDay(day) || day < x.exam_date) { status.textContent = '기준 시험과 같거나 이후 날짜를 선택해 주세요.'; return; }
    cancelClip?.();
    const controls = $$('button:not(#acrd-personal button), input, select', panel);
    busy = true;
    controls.forEach(el => { el.disabled = true; });
    status.textContent = '기준 시험을 확인하고 있습니다.';
    let submitted = false, done = false;
    try {
      const prior = await io.exams(cls.id);
      if (!live() || !agree.isConnected || !unchanged()) return;
      const found = prior.find(e => e.id === x.id);
      if (!found || sourceKey(mendExam(found)) !== key || sourceKey(x) !== key) {
        status.textContent = '기준 시험이 변경되었거나 삭제됐습니다. 성적표를 다시 열어 주세요.';
        return;
      }
      if (prior.some(e => e.title.trim() === title && e.exam_date === day)) {
        status.textContent = '이 날짜에 같은 이름의 시험이 있습니다. 시험 목록을 확인하거나 다른 이름을 입력해 주세요.';
        return;
      }
      // 저장 응답이 끊겨도 기존 시험 ID로 이어 쓰지 않습니다.
      const next = { org_id: org.id, class_id: cls.id, title, subject: x.subject || '', exam_date: day,
        n: picked.length, choices: +x.choices, answers: picked.map(p => p.answer),
        points: picked.map(p => p.points), tags: picked.map(p => p.tag) };
      submitted = true;
      const saved = await io.saveExam(next);
      if (!live() || !agree.isConnected) return;
      if (!saved?.id || prior.some(e => e.id === saved.id) || sourceKey(saved) !== sourceKey({ ...next, id: saved.id }))
        throw Error('저장 결과 확인 필요');
      done = true;
      $('#acrd-save', box).hidden = true;
      $('#acrd-numbers', box).disabled = false;
      const clip = $('#acrd-clip', box);
      if (clip) clip.disabled = false;
      status.textContent = '새 시험을 저장했습니다. 원문 번호를 확인한 뒤 답안지를 준비해 주세요.';
      addOriginalReference(box, x, saved, picked, live);
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'btn pri'; go.id = 'acrd-open'; go.textContent = '재시험 답안지 보기';
      go.onclick = () => { if (live()) open(saved); };
      box.append(go);
      go.focus();
    } catch {
      if (live()) status.textContent = submitted ? '저장 결과를 확인할 수 없습니다. 시험 목록에 새 시험이 있는지 먼저 확인해 주세요.' :
        '기준 시험을 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
    } finally {
      if (!done && live()) {
        busy = false;
        controls.forEach(el => { el.disabled = false; });
        agree.checked = false;
        $('#acrd-save', box).disabled = true;
      }
    }
  }

  function selectSource() {
    if (busy || !live()) return;
    cancelClip?.();
    cancelClip = null;
    box.replaceChildren();
    const x = sources[source?.selectedIndex || 0], key = sourceKey(x);
    const records = loaded[x.id], items = retestItems(x, st, records);
    if (!items.length) {
      list.innerHTML = '<p>재시험에 넣을 문항이 없습니다. 정답과 배점이 있는 객관식 문항의 오답만 표시합니다.</p>';
      return;
    }
    const sameRows = watchSubmissions(st, records), classOrg = cls.org_id;
    const inDemo = demo && x.org_id === 'demo-o' && x.class_id === 'demo-c';
    const matches = exams.filter(e => e?.id === x.id);
    const allowed = matches.length === 1 && (inDemo || classOrg === org.id);
    const sameSource = () => {
      const now = exams.filter(e => e?.id === x.id);
      return sources[source?.selectedIndex || 0] === x && org.id === x.org_id && cls.id === x.class_id &&
        cls.org_id === classOrg && sourceKey(x) === key && now.length === matches.length &&
        now.every((e, i) => e === matches[i]) && (!allowed || sourceKey(mendExam(now[0])) === key) && sameRows(loaded[x.id]);
    };
    const changed = '기준 시험이 변경되었거나 명단·답안이 달라졌습니다. 성적표를 다시 열어 주세요.';
    list.innerHTML = `<p class="muted small">오답이 많은 순서입니다. 제출한 빈칸은 오답에 포함하고, 정답이나 배점이 없는 문항은 뺍니다.</p>
      <div class="acsendrow"><button type="button" class="link" id="acrd-top">${items.length > 5 ? '오답 상위 5문항' : '전체 선택'}</button>
      <button type="button" class="link" id="acrd-clear" hidden>선택 해제</button></div>
      <div class="acmany-checks">${items.map(p => `<label><input type="checkbox" value="${p.q}"><span>${p.q}번 · ${p.total}명 중 ${p.wrong}명 오답${p.tag ? ' · ' + esc(p.tag) : ''}</span></label>`).join('')}</div>
      <button type="button" class="btn" id="acrd-preview" disabled>문항을 선택해 주세요</button>`;
    const inputs = $$('input', list), preview = $('#acrd-preview', list);
    const chosen = () => items.filter((p, i) => inputs[i].checked).sort((a, b) => a.q - b.q);
    // 같은 기준 시험에서 문항을 다시 고르면 이름과 날짜만 남기고 대조 확인은 다시 받습니다.
    let title, day;
    const update = () => {
      if (busy) return;
      if (!demo && $('#acrd-title', box)) {
        title = $('#acrd-title', box).value;
        day = $('#acrd-day', box).value;
      }
      cancelClip?.();
      cancelClip = null;
      box.replaceChildren();
      const n = chosen().length;
      $('#acrd-clear', list).hidden = !n;
      preview.disabled = !n;
      preview.textContent = n ? `${n}문항 재시험 초안 보기` : '문항을 선택해 주세요';
    };
    list.onchange = update;
    for (const [id, n] of [['#acrd-top', 5], ['#acrd-clear', 0]]) $(id, list).onclick = () => {
      if (busy) return;
      inputs.forEach((el, i) => { el.checked = i < n; });
      update();
    };
    preview.onclick = () => {
      const picked = chosen();
      if (!live() || busy || !picked.length) return;
      if (!sameSource()) {
        cancelClip?.();
        const message = document.createElement('p');
        message.setAttribute('role', 'status');
        message.textContent = changed;
        box.replaceChildren(message);
        preview.disabled = true;
        return;
      }
      if (box.childElementCount) return $('h3', box).focus();
      box.innerHTML = review(x, cls, picked, demo);
      const numbers = picked.map(p => p.q), sheet = $('#acrd-numbers', box);
      const group = allowed ? personalReview(x, st, records, numbers, inDemo) :
        { personal: [], invalid: st.length };
      let expired = false;
      const unchanged = () => {
        if (!sheet.isConnected || !live() || expired) return false;
        const selected = chosen();
        if (sameSource() && selected.length === picked.length && selected.every((p, i) => p === picked[i])) return true;
        expired = true;
        $('#acrd-personal', box)?.remove();
        const note = $('#acrd-clip-note', box) || $('#acrd-status', box);
        if (note) note.textContent = changed;
        return false;
      };
      const ready = () => panel.open && unchanged();
      wireNumberSheet(sheet, numbers, ready);
      cancelClip = wireAcademyClip(sheet, numbers, ready, group, st);
      $('h3', box).focus();
      if (demo) return;
      if (title != null) $('#acrd-title', box).value = title;
      if (day != null) $('#acrd-day', box).value = day;
      const agree = $('#acrd-confirm', box), button = $('#acrd-save', box);
      box.oninput = e => { if (e.target !== agree) agree.checked = false; button.disabled = !agree.checked; };
      button.onclick = () => save(x, key, picked, unchanged);
    };
  }
  if (source) source.onchange = selectSource;
  panel.ontoggle = () => {
    if (!panel.open) cancelClip?.();
    else if (!list.childElementCount) selectSource();
  };
}
