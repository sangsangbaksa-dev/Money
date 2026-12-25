// 여러 화면이 함께 바꾸는 상태. 다른 모듈은 S.run처럼 이 객체의 칸을 읽고 써요 (ES 모듈의 let은 밖에서 다시 대입할 수 없어서).
import { SYSTEMS } from '../domain/data.js';

export const S = {
  SYSK: 'y28',
  run: null,
  tick: null,
  sTick: null,
  fTick: null,
  paperView: null,
  printUrls: [],
  cur: 1,
  curSess: null,
};
// 수능 체제 (y28 = 2028~ 통합형, y27 = ~2027 선택과목)
const systemKey = k => typeof k === 'string' && Object.hasOwn(SYSTEMS, k) ? k : 'y28';
export const setSys = k => (S.SYSK = systemKey(k));
export const SUBJ = (sys = S.SYSK) => SYSTEMS[systemKey(sys)].SUBJECTS;
// 여러 과목을 잇는 연습에도 설정 요약과 실행 큐가 같은 시간표를 씁니다.
export function DAY(scope, sys = S.SYSK) {
  sys = systemKey(sys);
  const day = SYSTEMS[sys].DAY;
  if (sys !== 'y28') return day;
  if (scope === 'fourth') return day.slice(day.findIndex(x => x.key === 'hist'));
  if (scope === 'day5') {
    const { start, end } = SUBJ(sys).lang2;
    return [...day, { brk: '쉬는 시간', min: 25 }, { key: 'lang2', start, end }];
  }
  return day;
}
