// 학원 시험지를 문항 단위 데이터로: 엑셀 문항표(번호·정답·배점·유형·내용)를 읽어요. 화면 없이 도는 순수 함수
import { TAG_MAX } from './academy.js';

const MAXQ = 100, TEXT_MAX = 260;
const CIRCLE = '①②③④⑤';
// 머리줄 낱말 → 칸 이름. 머리줄이 없으면 번호·정답·배점·유형·내용 순서로 읽어요
const HEAD = [['text', /내용|문제|발문/], ['q', /^(번호|문항|문항\s*번호|no\.?)$/i], ['a', /^정답(?!률)|^답$/], ['p', /배점|점수/], ['tag', /유형|단원|영역|개념/]];
const ORDER = ['q', 'a', 'p', 'tag', 'text'];

// 쉼표 구분이면 "..."로 감싼 칸(문항 내용에 쉼표가 있을 때)을 한 칸으로 읽어요. 우리 CSV가 수식 막으려 붙인 앞 '는 떼요
const csvSplit = line => { const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"' && !cur.trim()) q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out; };
const cellsOf = (line, sep) => (sep === '\t' ? line.split('\t') : sep === ',' ? csvSplit(line) : line.trim().split(/\s+/)).map(c => c.replace(/^\s*'(?=[=+\-@])/, ''));
const ansOf = (s, k) => { const t = String(s).trim(), c = t ? CIRCLE.indexOf(t) : -1; const v = c >= 0 ? c + 1 : /^\d$/.test(t) ? +t : 0; return v >= 1 && v <= k ? v : 0; };

export function parseQTable(txt, k = 5) {
  const lines = String(txt || '').replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  const sep = lines.some(l => l.includes('\t')) ? '\t' : lines.some(l => l.includes(',')) ? ',' : ' ';
  let cols = ORDER, start = 0;
  const first = lines[0] ? cellsOf(lines[0], sep).map(c => c.trim()) : [];
  if (first.length && !/^\d{1,3}$/.test(first[0])) {
    const mapped = first.map(h => HEAD.find(([, re]) => re.test(h))?.[0] || '');
    if (mapped.includes('q')) cols = mapped;
    start = 1;
  }
  const rows = new Map(), bad = [];
  for (let i = start; i < lines.length; i++) {
    const c = cellsOf(lines[i], sep), get = key => { const j = cols.indexOf(key); return j < 0 ? '' : (key === 'text' && sep === ' ' ? c.slice(j).join(' ') : c[j] ?? '').trim(); };
    const q = +get('q');
    if (!Number.isInteger(q) || q < 1 || q > MAXQ) { bad.push(i + 1); continue; }
    const pRaw = get('p'), p = pRaw === '' ? null : Number(pRaw);
    rows.set(q, { q, a: ansOf(get('a'), k), p: Number.isFinite(p) && p >= 0 ? p : null, tag: get('tag').replace(/[:：]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX), text: get('text').slice(0, TEXT_MAX) });
  }
  const list = [...rows.values()].sort((x, y) => x.q - y.q);
  return { rows: list, bad, n: list.length ? list[list.length - 1].q : 0 };
}

// 읽은 표 → 시험 칸 값. 배점은 모든 줄에 있을 때만 채우고, 빈 문항은 정답 0(미입력)
export function qtableFill(t) {
  const n = t.n, by = new Map(t.rows.map(r => [r.q, r]));
  const at = (i, key, none) => by.get(i + 1)?.[key] ?? none;
  const answers = Array.from({ length: n }, (_, i) => at(i, 'a', 0));
  const ps = Array.from({ length: n }, (_, i) => at(i, 'p', null));
  const points = ps.every(v => v != null) ? (ps.every(v => v === ps[0]) ? [ps[0]] : ps) : null;
  const tags = Array.from({ length: n }, (_, i) => at(i, 'tag', ''));
  const texts = Array.from({ length: n }, (_, i) => at(i, 'text', ''));
  return { n, answers, points, tags: tags.some(Boolean) ? tags : null, texts: texts.some(Boolean) ? texts : null, missing: answers.filter(v => !v).length };
}

// 채점한 시험 → 문항표(엑셀용 줄들). 붙여 넣기로 다시 읽을 수 있는 같은 칸 순서에 정답률·많이 고른 오답을 덧붙여요
// got: 채점된 학생 [{ r: { answers } }], rate: 문항별 정답률(%)
export function qtableRows(x, rate, got, texts = []) {
  const head = ['번호', '정답', '배점', '유형', '정답률(%)', '많이 고른 오답', '문항 내용'];
  const rows = Array.from({ length: x.n }, (_, i) => {
    const key = +x.answers?.[i] || 0, cnt = new Map();
    for (const g of got) { const v = +g.r?.answers?.[i] || 0; if (v && v !== key) cnt.set(v, (cnt.get(v) || 0) + 1); }
    const top = [...cnt].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return [i + 1, key || '', x.points?.[i] ?? '', x.tags?.[i] || '', key && got.length ? rate[i] : '', top ? `${top[0]}번(${top[1]}명)` : '', texts[i] || ''];
  });
  return [head, ...rows];
}
