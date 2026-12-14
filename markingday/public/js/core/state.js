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
export const setSys = k => (S.SYSK = SYSTEMS[k] ? k : 'y28');
export const SUBJ = () => SYSTEMS[S.SYSK].SUBJECTS;
export const DAY = () => SYSTEMS[S.SYSK].DAY;
