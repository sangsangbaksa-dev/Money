import { latestComparable } from './exam-record.js';

// 상담표에는 숫자와 날짜만 전달합니다. 시험 제목, 메모, 정오답 내용은 제외합니다.
export function consultData(rows, subject, questions) {
  const records = latestComparable(rows.filter(r => r.subject === subject)).slice(-4);
  if (!records.length) return null;
  const last = records.at(-1), bins = new Map();
  const exams = records.map((r, i) => {
    const items = questions(r);
    const left = items.filter(w => w.status === 'open').map(w => w.q).sort((a, b) => a - b);
    for (const q of left) {
      const from = Math.floor((q - 1) / 5) * 5 + 1;
      const bin = bins.get(from) || { from, to: Math.min(from + 4, last.total), count: 0, visits: new Set() };
      bin.count++;
      bin.visits.add(i);
      bins.set(from, bin);
    }
    // 옛 기록에 문항 정보가 빠진 경우 0개로 단정하지 않습니다.
    const complete = r.right != null && r.total - r.right === items.length;
    return {
      date: r.date, score: r.score, used: r.used > 0 && r.used <= 86400 ? Math.round(r.used) : null,
      left, complete,
    };
  });
  const zone = [...bins.values()].sort((a, b) => b.visits.size - a.visits.size || b.count - a.count || a.from - b.from)[0];
  const focus = zone ? { from: zone.from, to: zone.to, times: zone.visits.size, count: zone.count } : null;
  const repeat = exams.flatMap((exam, i) => {
    const qs = focus ? exam.left.filter(q => q >= focus.from && q <= focus.to) : [];
    return qs.length ? [{ i, qs }] : [];
  });
  return { exams, focus, repeat, total: last.total, max: last.max };
}

// 앱에 저장하지 않는 가상 시험입니다. 실제 상담표와 같은 계산과 출력 경로를 사용합니다.
export function sampleConsult() {
  const records = [
    [6, 82, 4790, [4, 9, 16, 17, 34, 37, 42]],
    [13, 87, 4685, [8, 14, 16, 26, 41]],
    [20, 84, 4800, [1, 16, 30, 33, 38, 40]],
    [27, 90, 4760, [7, 17, 29, 42]],
  ].map(([day, score, used, wrong]) => ({
    subject: '국어', date: `2026-06-${String(day).padStart(2, '0')}`, score, used, wrong, right: 45 - wrong.length,
    total: 45, max: 100, type: 'suneung', sys: 'y28',
  }));
  return consultData(records, '국어', r => r.wrong.map(q => ({ q, status: q === 16 || q === 17 || q === 42 ? 'open' : 'done' })));
}
