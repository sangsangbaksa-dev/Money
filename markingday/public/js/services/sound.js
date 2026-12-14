import { stepGain } from '../domain/data.js';
import { setMaster, startNoise } from '../lib/noise.js';

// 소음 단계(lv)대로 시험장 소리를 켜고 전체 크기를 맞춰요
export const nzStart = lv => { startNoise(lv); setMaster(stepGain(lv.step)); };
