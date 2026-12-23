import { store } from '../core/store.js';
import { NOISE_PRESETS, stepGain, stepRate } from '../domain/data.js';
import { setFreq, setMaster, startNoise } from '../lib/noise.js';

// 설정 미리듣기와 실제 시험에 같은 값 적용. 옛 저장값에 빠진 항목은 보통으로 채웁니다.
export function examLevels({ noise, nstep }) {
  if (noise === 'off') return null;
  const lv = { ...NOISE_PRESETS.normal };
  delete lv.name;
  const mix = noise === 'custom' ? store.get('noiseLv', {}) : NOISE_PRESETS[noise];
  for (const k in lv) if (Number.isFinite(mix?.[k])) lv[k] = mix[k];
  if (+nstep) lv.step = +nstep;
  return lv;
}

// 소음 설정(lv)대로 시험장 소리를 켜요. lv.step은 빈도 단계, 크기는 고정
export const nzStart = lv => { setFreq(stepRate(lv.step)); startNoise(lv); setMaster(stepGain()); };
// 빈도 단계만 바꿔요(이미 예약된 다음 소리까지 남은 시간도 새 빈도에 맞춰요)
export const nzFreq = step => setFreq(stepRate(step));
