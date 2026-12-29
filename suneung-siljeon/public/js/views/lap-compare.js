// ‘여기까지’는 시험 시작부터 버튼을 누를 때까지의 시간입니다.
// 종이에서 직접 입력한 번호와 화면 OMR에서 읽은 번호가 모두 있어 풀이 완료로 보지 않습니다.
import { recordCountEvidence, sameExam, validExamAt } from '../lib/exam-record.js';
import { recordWrongNumbers } from '../lib/note-record.js';

function checkpoints(r, total) {
  const times = new Map();
  let previous = 0, previousQ;
  for (const lap of r.laps) {
    const t = lap?.t, raw = lap?.q;
    const q = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
    if (!Number.isSafeInteger(t) || t < previous || t > r.used) return new Map();
    // 같은 초에 두 번 눌렀거나 같은 번호를 다시 입력했다면 어느 쪽도 고르지 않습니다.
    if (previousQ && t === previous) times.set(previousQ, null);
    const valid = Number.isInteger(q) && q >= 1 && q <= total;
    if (valid) times.set(q, times.has(q) || t === previous ? null : t);
    previous = t;
    previousQ = valid ? q : null;
  }
  return new Map([...times].filter(([, t]) => t !== null));
}

function misses(r, q) {
  const { total, right } = recordCountEvidence(r);
  if (right === null || !Array.isArray(r.wrong) || right + r.wrong.length !== total) return null;
  if (r.wrong.some(w => !Number.isInteger(w?.q) && !(typeof w?.q === 'string' && /^\d+$/.test(w.q)))) return null;
  const wrong = recordWrongNumbers(r);
  return wrong.length === r.wrong.length ? wrong.filter(n => n <= q).length : null;
}

// 같은 날 시작 시각을 모르는 기록과 응시 시간이 겹치는 기록은 순서를 추정하지 않습니다.
function conflicts(rows) {
  const days = new Set(), repeated = new Set(), omit = new Set();
  let prior;
  for (const r of rows) {
    if (days.has(r.date)) repeated.add(r.date);
    days.add(r.date);
    if (r.examAt == null) continue;
    // used는 초 단위 반올림이므로 다음 시험을 즉시 시작한 경우의 오차를 뺍니다.
    const end = r.examAt + r.used * 1000 - 500;
    if (prior && r.examAt < prior.end) {
      omit.add(prior.id);
      omit.add(r.id);
    }
    if (!prior || end > prior.end) prior = { id: r.id, end };
  }
  for (const r of rows) if (r.examAt == null && repeated.has(r.date)) omit.add(r.id);
  return omit;
}

const duration = s => [Math.floor(s / 60) && Math.floor(s / 60) + '분', s % 60 && s % 60 + '초'].filter(Boolean).join(' ');

function change(previous, current) {
  const time = current.t - previous.t;
  const timing = time === 0 ? '직전 기록과 같은 시간에 눌렀습니다.' :
    `직전 기록보다 ${duration(Math.abs(time))} ${time < 0 ? '일찍' : '늦게'} 눌렀습니다.`;
  if (previous.misses === null || current.misses === null) return timing;
  const n = current.misses - previous.misses;
  return timing + (n === 0 ? ' 오답 수는 같습니다.' : ` 오답은 ${Math.abs(n)}개 ${n > 0 ? '늘었습니다' : '줄었습니다'}.`);
}

export function lapReview(api, records, b, raw, order, selected) {
  if (!Array.isArray(b.laps) || !b.laps.length || !api.isDay(b.date) || b.date > api.today()) return '';
  if (b.type === 'suneung') {
    if (!['y27', 'y28'].includes(b.sys)) return '';
    if (b.sys === 'y27' && ['국어', '수학'].includes(b.subject) && !(typeof b.choice === 'string' && b.choice.trim())) return '';
  } else if (b.type !== 'naesin') return '';
  const start = api.addDays(b.date, -29), skipped = api.store.get('statSkip', {}), now = Date.now();
  // recs()가 보정한 날짜·오답 대신 저장 원본을 확인합니다. 비교 대상과 통계 제외 설정은 변경하지 않습니다.
  const rows = [];
  for (const row of records) {
    const r = raw.get(String(row.id));
    if (!r || r.id !== row.id || r.subject !== row.subject || skipped?.[r.id] === true || !sameExam(b, row)) continue;
    if (!api.isDay(r.date) || r.date < start || r.date > b.date || !Array.isArray(r.laps) || !r.laps.length) continue;
    if (r.choice != null && typeof r.choice !== 'string') continue;
    if (r.mathLayout != null && !['', 'sample28'].includes(r.mathLayout)) continue;
    if (!b.total || !Number.isSafeInteger(r.limit) || r.limit !== b.limit || r.limit > 86400) continue;
    if (!Number.isSafeInteger(r.used) || r.used < 1 || r.used > r.limit) continue;
    if (r.examAt != null) {
      if (!validExamAt(r.examAt) || r.examAt > now) continue;
      // 저장된 응시일은 기기를 다른 시간대로 옮겨도 유지됩니다.
      const utc = new Date(r.examAt).toISOString().slice(0, 10);
      if (utc !== r.date && utc !== api.addDays(r.date, -1) && utc !== api.addDays(r.date, 1)) continue;
    }
    rows.push(r);
  }
  const at = rows.findIndex(r => r.id === b.id), omit = conflicts(rows);
  if (at < 0 || omit.has(b.id)) return '';
  const groups = new Map();
  for (let i = at; i >= 0; i--) {
    const r = rows[i];
    if (omit.has(r.id)) continue;
    for (const [q, t] of checkpoints(r, b.total)) {
      if (i === at) groups.set(q, []);
      const group = groups.get(q);
      if (group && group.length < 4) group.push({ r, t });
    }
  }
  // 여러 번 기록한 번호가 두 개 이상일 때만 선택 칸을 엽니다.
  const options = [...groups].filter(([, group]) => group.length > 1);
  const best = options.find(([q]) => q === selected) ||
    [...groups].sort((a, b) => b[1].length - a[1].length)[0];
  if (!best) return '';
  const [q, group] = best;
  const subject = [b.subject, b.choice].filter(Boolean).map(api.esc).join(' · ');
  if (group.length === 1) {
    const hint = `다음 ${subject} 시험에서도 ${q}번에서 ‘여기까지’를 눌러 보세요.`;
    return order ? `<p class="card ex-lap-next">${hint}</p>` : `<span class="ex-lap-next">${hint}</span>`;
  }
  const points = group.reverse().map(({ r, t }) => ({ r, t, misses: misses(r, q) }));
  const showWrong = points.some(p => p.misses !== null);
  const unknown = showWrong && points.some(p => p.misses === null);
  const range = q === 1 ? '1번' : `1~${q}번`;
  const picker = options.length < 2 ? '' : `<select id="exc-lap-q" aria-label="비교할 문항 번호">
    ${options.map(([n]) => `<option value="${n}"${q === n ? ' selected' : ''}>${n}번</option>`).join('')}
  </select>`;
  return `<section class="card ex-lap" aria-labelledby="exc-lap-h">
    <div class="ex-lap-head"><h3 id="exc-lap-h"><span>${q}번 </span>‘여기까지’ 기록</h3>${picker}</div>
    <p class="ex-note">${subject} ${duration(b.limit)} · ${api.dayText(b.date)} 기준 최근 30일 중 ${points.length}회</p>
    <div class="ex-tablewrap" role="region" aria-label="‘여기까지’ 기록 표" tabindex="0">
      <table class="ex-table" aria-label="${q}번 경과 시간 비교">
        <thead><tr><th scope="col">시험일</th><th scope="col" class="ex-num">경과 시간</th>${showWrong ? `<th scope="col" class="ex-num">${range} 오답</th>` : ''}</tr></thead>
        <tbody>${points.map(({ r, t, misses }) => `<tr>
          <th scope="row"><time datetime="${r.date}">${api.dayText(r.date)}</time>${order.has(r.id) ? `<br> <small>${order.get(r.id)}</small>` : ''}</th>
          <td class="ex-num"><time datetime="PT${t}S" aria-label="${duration(t)}">${api.fmt(t)}</time></td>
          ${showWrong ? `<td class="ex-num"${misses === null ? ' aria-label="오답 번호 확인 필요"' : ''}>${misses === null ? '—' : misses + '개'}</td>` : ''}
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <p class="ex-note ex-lap-delta">${change(points.at(-2), points.at(-1))}</p>
    <p class="muted ex-foot">${showWrong ? '시간은 시험 시작부터, 오답은 최종 채점 기준입니다.' : '시험 시작부터 버튼을 누를 때까지의 시간입니다.'}${unknown ? ' — 표시는 오답 번호 확인이 필요합니다.' : ''}</p>
  </section>`;
}
