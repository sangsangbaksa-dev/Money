// 새 시험을 만들 때 같은 반에서 불러온 구성만 씁니다. 이전 시험의 정답이나 학생 답안은 읽지 않습니다.
import { $, esc } from '../core/util.js';
import { askDiscard } from '../core/ui.js';
import { mendExam, parsePoints, parseTags, tagsText, r1, span } from '../domain/academy.js';

export function templateList(exams, org, cls) {
  if (!org?.id || !cls?.id || (cls.org_id && cls.org_id !== org.id)) return [];
  const options = [];
  for (const x of exams || []) {
    if (!x?.id || x.class_id !== cls.id || x.org_id !== org.id) continue;
    const n = +x.n, choices = +x.choices;
    if (!Number.isInteger(n) || n < 1 || n > 100 || ![4, 5].includes(choices)) continue;
    const points = mendExam({ n, points: x.points }).points || [];
    if (!Array.isArray(points) || (points.length && points.length !== n) ||
        points.some(p => p == null || p === '' || !Number.isFinite(+p) || +p < 0)) continue;
    const even = points.every(p => +p === +points[0]);
    const auto = !points.length || (even && r1(+points[0] * n) === 100) || String(points) === String(parsePoints('', n).points);
    const p = auto ? '' : even ? String(points[0]) : points.join(',');
    const tags = Array.from({ length: n }, (_, i) => Array.isArray(x.tags) && typeof x.tags[i] === 'string' ? x.tags[i].trim() : '');
    const raw = tagsText(tags), parsed = parseTags(raw, n);
    // 저장 시 구문 해석이 달라지는 옛 유형은 자동으로 적용하지 않습니다.
    const tg = parsed.every((value, i) => value === tags[i]) ? raw : '';
    const subject = String(x.subject || '').trim().slice(0, 20);
    const date = String(x.exam_date || '').replace(/^\d\d(\d\d)-(\d\d)-(\d\d)$/, '$1.$2.$3');
    options.push({
      id: x.id, label: [[date, subject].filter(Boolean).join(' '), x.title].filter(Boolean).join(' · ') || '제목 없는 시험',
      s: subject, n: String(n), k: String(choices), p, tg, tagged: tg ? tags.filter(Boolean).length : 0,
      total: auto ? 100 : r1(points.reduce((sum, v) => sum + +v, 0)),
    });
  }
  const counts = new Map();
  for (const x of options) counts.set(x.label, (counts.get(x.label) || 0) + 1);
  options.forEach((x, i) => { if (counts.get(x.label) > 1) x.label = `${i + 1}. ${x.label}`; });
  return options;
}

export function templateHtml(templates, preferred) {
  if (!templates.length) return '';
  return `<details id="actpl">
    <summary>이전 시험 구성과 유형 가져오기</summary>
    <label>같은 반의 시험<select id="actpl-source">${templates.map((x, i) =>
      `<option value="${i}"${x.id === preferred ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
    <div id="actpl-preview" class="small" aria-live="polite"></div>
    <label class="actpl-check"><input type="checkbox" id="actpl-tags" value="1">유형과 문항 순서가 같습니다.</label>
    <p class="small muted">시험 이름과 날짜, 정답은 바뀌지 않습니다.</p>
    <button type="button" class="btn" id="actpl-apply">구성 가져오기</button>
  </details><p id="actpl-msg" class="small muted" role="status" hidden></p>`;
}

export const reviewHtml = `<div id="actpl-review" hidden>
  <p class="small" role="status"></p>
  <label class="actpl-check"><input type="checkbox" id="actpl-checked" value="1">변경한 시험에 맞게 정답, 배점과 문항 유형을 확인했습니다.</label>
</div>`;

const names = { s: '과목', n: '문항 수', k: '보기 수', p: '배점', tg: '문항 유형' };
const shape = ['s', 'n', 'k'];
const changed = (a, b) => shape.filter(key => a[key] != null && a[key] !== b[key]);

export function wireTemplate(form, templates, hasPreset, refresh, saving) {
  const panel = $('#actpl', form), select = $('#actpl-source', form), tags = $('#actpl-tags', form);
  const apply = $('#actpl-apply', form), msg = $('#actpl-msg', form);
  const review = $('#actpl-review', form), checked = $('#actpl-checked', review);
  const fields = form.elements;
  const read = () => Object.fromEntries([...Object.keys(names), 'a'].map(key => [key, fields[key].value]));
  const original = read();
  let base = null, busy = false, last = '';
  const notify = text => { msg.hidden = !text; msg.textContent = text; };
  function preview() {
    const x = templates[select.selectedIndex];
    tags.checked = false;
    tags.closest('label').hidden = !x.tg;
    apply.textContent = '구성 가져오기';
    $('#actpl-preview', panel).innerHTML = `${x.label.length > 18 ? `<p class="actpl-source-name">${esc(x.label)}</p>` : ''}
      <b>${x.n}문항 · ${x.k}지선다 · ${x.total}점${x.p ? '' : ' 균등 배분'}</b>
      ${x.p ? `<p>${x.p.includes(',') ? '문항별 배점 ' + esc(x.p) : '문항당 ' + esc(x.p) + '점'}</p>` : ''}
      ${x.tg ? `<p>유형 지정 ${x.tagged}/${x.n}문항</p><div>${esc(x.tg)}</div>` : '<p>가져올 문항 유형이 없습니다.</p>'}`;
  }
  if (panel) {
    select.onchange = preview;
    tags.onchange = () => { apply.textContent = tags.checked ? '구성과 유형 가져오기' : '구성 가져오기'; };
    preview();
  }

  // 이전 구성으로 넣은 범위가 달라지면 다시 확인해야 합니다. 확인 후 수정했거나 입력 이벤트 없이 바뀐 경우도 검사합니다.
  function update() {
    if (!base) return;
    const current = read(), diff = changed(base, current);
    const key = JSON.stringify(current);
    if (last !== key) { checked.checked = false; last = key; }
    review.hidden = !diff.length;
    if (review.hidden) return;
    const n = +current.n;
    const outside = parseTags(current.tg, 100).flatMap((tag, i) => tag && i >= n ? [i + 1] : []);
    $('p', review).textContent = `${diff.map(k => names[k]).join('·')} 설정이 달라졌습니다. ${outside.length
      ? `지금 저장하면 ${span(outside)}번 유형은 제외됩니다.`
      : '가져온 배점과 유형이 새 시험에 맞는지 확인해 주세요.'}`;
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  if (apply) apply.onclick = async () => {
    if (busy || saving()) return;
    busy = true;
    apply.disabled = true;
    try {
      const x = templates[select.selectedIndex], withTags = !!(x.tg && tags.checked);
      const before = read(), keys = [...shape, 'p', ...(withTags ? ['tg'] : [])];
      const replace = keys.filter(k => x[k] !== before[k] && before[k].trim() &&
        (hasPreset || base || before[k] !== original[k] || k === 'tg'));
      const resizing = before.n !== x.n || before.k !== x.k;
      const warning = before.a.trim() && resizing ? '입력한 정답은 그대로 남습니다. 문항 수와 보기 번호를 확인해 주세요.' : '';
      if (replace.length || warning) {
        const question = replace.length ? `${replace.map(k => names[k]).join('·')} 값을 바꿀까요?` : '시험 구성을 바꿀까요?';
        if (!await askDiscard(`${question} ${warning}`.trim(), '가져오기')) return;
      }
      if (!form.isConnected || saving()) return;
      if (x !== templates[select.selectedIndex] || withTags !== !!(x.tg && tags.checked) || JSON.stringify(before) !== JSON.stringify(read())) {
        notify('확인하는 동안 입력 내용이 바뀌었습니다. 다시 확인해 주세요.');
        return;
      }
      // 직접 적은 유형이 남아 있다면 새 설정에 맞는지 확인합니다.
      if (withTags || !before.tg.trim()) base = x;
      else if (!base || changed(before, x).length) base = before;
      for (const k of keys) fields[k].value = x[k];
      last = '';
      refresh();
      update();
      notify(`${withTags ? `구성과 ${x.tagged}문항의 유형을 가져왔습니다.` : '시험 구성을 가져왔습니다.'} ${warning}`.trim());
      tags.checked = false;
      tags.onchange();
      panel.open = false;
      $('summary', panel).focus();
    } finally { busy = false; apply.disabled = false; }
  };

  return {
    update,
    // 이전 시험이 없어도, 붙여 넣은 정답표와 이후 변경한 시험 구성을 대조합니다.
    useTable() {
      base = read();
      if (!base.s) base.s = null;
      last = '';
      if (msg) notify('');
      update();
    },
    ready() {
      if (busy) return false;
      update();
      if (review.hidden || checked.checked) return true;
      checked.focus();
      return false;
    },
  };
}
