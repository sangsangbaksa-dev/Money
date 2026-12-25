// 마킹 연습 추천. 답안이나 점수를 따로 복사하지 않고 지금 열린 기기의 기록만 읽어요.
import { store } from '../../../public/js/core/store.js';
import { today } from '../../../public/js/core/util.js';
import { isObj, num } from '../../../public/js/domain/model.js';
import { replayFor } from '../../../public/js/lib/exam-record.js';
import { onAuth, userId } from '../../../public/js/lib/account.js';

// 이 탭에서 오늘 마친 연습만 기억해요. 같은 계정의 정보 갱신은 그대로 둬요.
const practiced = new Set();
let practicedDay, owner;
function practicedFor(day = today(), uid = userId()) {
  if (practicedDay !== day || owner !== uid) {
    practiced.clear();
    practicedDay = day; owner = uid;
  }
  return practiced;
}
onAuth(user => practicedFor(today(), user?.id || ''));
export const replayed = id => practicedFor().has(id);
export function finishReplay(id) { practicedFor().add(id); }

export const sizes = [
  [5, '워밍업', '짧게 시작하는 연습'],
  [20, '한국사', '제2외국어·한문도 20문항'],
  [25, '통합탐구', '통합사회·통합과학 각 25문항'],
  [30, '내신 연습', '5지선다 객관식'],
  [45, '국어 · 영어', '한 과목 분량']
];

// 기존 연습 기록을 보존하고, 홈에는 정상적으로 끝낸 연습만 보여 줘요.
export function drillData() {
  const x = store.get('drill', {});
  // 음수·0·숫자가 아닌 최고 기록은 버려요. 남아 있으면 새 최고 기록이 영영 저장되지 않아요.
  const best = isObj(x?.best) ? Object.fromEntries(Object.entries(x.best).filter(([, v]) => num(v) > 0)) : {}, log = Array.isArray(x?.log) ? x.log.filter(isObj).slice(-30) : [];
  const last = log.slice().reverse().find(t => sizes.some(([n]) => n === t.n) && num(t.sec) > 0 && Number.isInteger(t.miss) && t.miss >= 0 && t.miss <= t.n);
  return { best, log, last };
}

// 마지막 교시가 깨끗해도 앞 교시에 남은 칸을 찾고, 한 번에 한 시험만 권해요.
export function replayStep(records, day = today()) {
  const done = practicedFor(day);
  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (rec?.date !== day || done.has(rec.id)) continue;
    const n = replayFor(rec).length;
    if (!n || records.some((other, j) => j !== i && other?.id === rec.id)) continue;
    return { kind: 'replay', id: rec.id, label: `${rec.subject} · 마킹 점검`, title: `놓친 ${n}칸 다시 마킹`,
      detail: '시험지에서 맞힌 답을 원래 번호에 다시 옮기세요.', btn: '다시 마킹' };
  }
  return null;
}

export function drillStep(history) {
  const { last } = history;
  const count = last ? last.n === 5 && !last.miss ? 25 : last.n : 5;
  const step = { kind: 'drill', count, btn: `${count}칸 연습` };
  if (!last) return { ...step, label: '마킹 워밍업', title: '먼저 다섯 칸만', detail: '답을 옮기고 시간과 실수를 확인하세요.' };
  if (last.miss) return { ...step, label: '지난 마킹 연습', title: `${last.n}칸 중 ${last.miss}칸 실수`, detail: '이번에는 다섯 칸씩 끊어 번호를 확인하며 옮겨 보세요.' };
  if (last.n === 5) return { ...step, label: '5칸 마킹 성공', title: '다음은 통합탐구', detail: '통합사회와 통합과학은 각각 25문항입니다. 한 과목 분량을 연습하세요.' };
  return { ...step, label: '지난 마킹 연습', title: `실수 없이 ${last.n}칸`, detail: `지난 기록은 ${num(last.sec).toFixed(1)}초입니다. 같은 문항 수로 다시 연습하세요.` };
}
