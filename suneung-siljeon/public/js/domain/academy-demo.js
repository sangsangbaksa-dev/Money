// 학원용 "예시 반 둘러보기"에 쓰는 가짜 반: 학생 8명, 3주 동안 본 시험 3개와 채점 결과.
// 서버에 아무것도 묻지 않고 화면에서만 만들어요. 채점은 실제 채점과 같은 grade()를 써요.
import { grade } from '../lib/academy.js';

const N = 20, KEY = [3, 1, 4, 2, 5, 2, 3, 1, 5, 4, 1, 3, 2, 4, 5, 3, 2, 1, 4, 5];
const TAGS = ['주제와 제목', '어법', '빈칸 추론', '순서와 삽입'];
// 고2 영어 독해. 문항 1~5 주제와 제목, 6~10 어법, 11~15 빈칸 추론, 16~20 순서와 삽입
const tagOf = i => TAGS[Math.floor(i / 5)];
const EXAMS = [['1주차 모의고사', 14], ['2주차 모의고사', 7], ['3주차 모의고사', 0]];

// 이름, 시험마다 틀린 문항 수(null은 그 시험 결과 없음), 약한 유형 순서, 2주차에 달랐던 순서
// 한예린은 2주째에 들어온 학생, 정우진은 마지막 시험을 빠진 학생, 최하은은 마지막에 크게 떨어진 학생,
// 강지민은 최근 평균이 40% 아래라 상담을 먼저 잡을 학생이에요
const KIDS = [
  ['김민준', [2, 3, 1], [3, 2, 1, 0], [2, 3, 1, 0]],
  ['이서연', [4, 5, 6], [2, 3, 0, 1]],
  ['박지호', [7, 5, 3], [1, 3, 2, 0], [3, 1, 2, 0]],
  ['최하은', [5, 6, 13], [3, 2, 1, 0]],
  ['정우진', [7, 8, null], [2, 1, 3, 0]],
  ['강지민', [12, 13, 14], [3, 1, 2, 0]],
  ['윤서준', [3, 2, 4], [0, 3, 2, 1], [1, 3, 2, 0]],
  ['한예린', [null, 7, 6], [3, 2, 0, 1]],
];

const day = (now, back) => { const d = new Date(now); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// 약한 유형 문항부터 틀려요. 시험마다 조금씩 다른 문항이 틀리게 순서를 돌려요
function answersFor(wrong, order, e) {
  const idx = order.flatMap(t => [0, 1, 2, 3, 4].map(j => t * 5 + (j + e) % 5));
  const miss = new Set(idx.slice(0, wrong));
  return KEY.map((k, i) => (miss.has(i) ? (k % 5) + 1 : k));
}

// 돌려주는 것: { org, cls, roster, data: { exams(최신순), results: {examId: {rosterId: result}} } }
export function demoClass(now = new Date()) {
  const roster = KIDS.map(([name], i) => ({ id: `demo-s${i + 1}`, name, grade: '고2', parent_contact: '', user_id: null }));
  const exams = EXAMS.map(([title, back], e) => ({
    id: `demo-x${e + 1}`, class_id: 'demo-c', org_id: 'demo-o', title, subject: '영어', exam_date: day(now, back),
    n: N, choices: 5, answers: [...KEY], points: Array(N).fill(5), tags: KEY.map((_, i) => tagOf(i)),
  }));
  const results = {};
  exams.forEach((x, e) => {
    results[x.id] = {};
    KIDS.forEach(([, wrongs, order, second = order], i) => {
      if (wrongs[e] == null) return;
      const answers = answersFor(wrongs[e], e === 1 ? second : order, e), sid = roster[i].id;
      results[x.id][sid] = { id: `demo-r${e + 1}-${i + 1}`, roster_id: sid, answers, ...grade(x, answers) };
    });
  });
  return { org: { id: 'demo-o', name: '예시 학원', role: 'owner' }, cls: { id: 'demo-c', name: '예시 반', grade: '고2' }, roster, data: { exams: [...exams].reverse(), results } };
}
