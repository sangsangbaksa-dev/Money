import { stepGain, stepRate } from '../domain/data.js';
import { setFreq, setMaster, startNoise } from '../lib/noise.js';

// 소음 설정(lv)대로 시험장 소리를 켜요. lv.step은 빈도 단계, 크기는 고정
export const nzStart = lv => { setFreq(stepRate(lv.step)); startNoise(lv); setMaster(stepGain()); };
// 빈도 단계만 바꿔요(다음 소리부터 적용)
export const nzFreq = step => setFreq(stepRate(step));
