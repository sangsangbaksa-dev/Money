// 선생님용 확인표와 학생에게 잘라 줄 복습표에 필요한 값만 남깁니다.
import { esc } from '../core/util.js';

const compact = value => value.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const privateText = /@|(?:\d+(?:\.\d+)?)\s*(?:점|등급|%|\/\s*\d+)|(?:전화|연락처|점수|성명)\s*[:：]/u;
const ROWS = 4;

// 명단 순서로 학생 번호를 구분하고, 사진을 다시 채점해 문항이 바뀐 복습표도 구분합니다.
// 이름·연락처·원본 답안 대신 확인표와 복습표에 실제로 나오는 내용만 추가합니다.
export function checkMark(st, first, next, dates, { subject, count, withheld, groups, slips }) {
  const source = [first.org_id, first.class_id, first.id, next.id, st.map(s => s.id),
    dates.get(first), dates.get(next), subject, count, withheld, groups, slips];
  return printMark(source);
}

export async function printMark(source) {
  const data = new TextEncoder().encode(JSON.stringify(source));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const letters = Array.from(hash.slice(0, 8), byte => alphabet[byte % alphabet.length]).join('');
  return letters.slice(0, 4) + '-' + letters.slice(4);
}

// 명단의 A·B는 내부 ID의 정렬 순서일 뿐입니다. 교사가 실제로 구분 가능한 학년이나 끝자리가 필요합니다.
export function heldSeats(st) {
  const groups = new Map(), hold = new Set();
  const key = value => String(value || '').normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').toLowerCase();
  st.forEach((s, i) => {
    const name = key(s.name);
    if (!name) { hold.add(i + 1); return; }
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(i);
  });
  for (const indices of groups.values()) {
    if (indices.length === 1) continue;
    const distinct = values => values.every(Boolean) && new Set(values).size === values.length;
    if (distinct(indices.map(i => key(st[i].grade)))) continue;
    if (distinct(indices.map(i => String(st[i].parent_contact || '').replace(/\D/g, '').match(/\d{4}$/)?.[0]))) continue;
    indices.forEach(i => hold.add(i + 1));
  }
  return hold;
}

function questionLines(numbers) {
  // 번호를 하나도 생략하지 않고, 연속한 세 문항 이상은 범위로 줄여 씁니다.
  const lines = [];
  let line = '';
  for (let i = 0; i < numbers.length; i++) {
    const from = numbers[i];
    while (numbers[i + 1] === numbers[i] + 1) i++;
    const to = numbers[i];
    const part = from === to ? String(from) : from + (to > from + 1 ? '~' : ', ') + to;
    if (line && line.length + 2 + part.length > 36) { lines.push(line); line = ''; }
    line += (line ? ', ' : '') + part;
  }
  if (line) lines.push(line);
  return lines;
}

export function printCopies(report, subject, studentNames, hold) {
  const names = studentNames.map(name => compact(String(name || ''))).filter(Boolean);
  const groups = [], labels = new Set(), students = new Map(), slips = [], withheld = new Set();
  let changed = false;
  function label(value, fallback) {
    const text = String(value || '').normalize('NFKC').replace(/\p{Cf}/gu, '').trim();
    const flat = compact(text);
    if (!flat || /\d{7}/.test(flat) || privateText.test(text) || names.some(name => flat.includes(name))) {
      changed = true;
      return fallback;
    }
    if ([...text].length > 20) {
      changed = true;
      return `${[...text].slice(0, 10).join('')}… (${fallback})`;
    }
    return text;
  }
  const printedSubject = label(subject, '과목');
  for (const g of report.groups) {
    if (!g.repeat) continue;
    let index = labels.size + 1;
    let tag = label(g.tag, `유형 ${index}`);
    while (labels.has(tag)) { changed = true; tag = `유형 ${index++}`; }
    labels.add(tag);
    const rows = [];
    let skipped = 0;
    for (const r of g.rows) {
      if (!r.again) continue;
      if (hold.has(r.seat)) { withheld.add(r.seat); skipped++; continue; }
      const seat = String(r.seat).padStart(2, '0');
      const wrong = [...new Set(r.wrong)].sort((a, b) => a - b);
      rows.push({ seat, wrong });
      if (!students.has(seat)) students.set(seat, []);
      for (const line of questionLines(wrong)) students.get(seat).push({ tag, line });
    }
    groups.push({ tag, rows, skipped });
  }
  for (const [seat, lines] of [...students].sort(([a], [b]) => +a - +b)) {
    const total = Math.ceil(lines.length / ROWS);
    for (let i = 0; i < total; i++) {
      slips.push({ seat, part: i + 1, total, lines: lines.slice(i * ROWS, (i + 1) * ROWS) });
    }
  }
  return { subject: printedSubject, groups, slips, count: students.size, withheld: withheld.size, changed };
}

export function slipsHtml(copies, date, mark) {
  return copies.slips.map(slip => `<article class="acf-slip">
    <div class="acf-slip-head"><strong>학생 ${slip.seat}${slip.total > 1 ? ` <small>(${slip.part}/${slip.total})</small>` : ''}</strong>
      <span>${esc(copies.subject)} · ${esc(date)}</span><span class="acf-mark">대조 ${esc(mark)}</span>
      <span class="acf-sign">선생님 확인</span></div>
    ${slip.lines.map(({ tag, line }) => `<div class="acf-task"><b>${esc(tag)}</b><span>${line}번</span><span class="acf-check">복습</span></div>`).join('')}
  </article>`).join('');
}
