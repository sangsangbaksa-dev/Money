// 실제 배포용 연습 방송 MP3를 브라우저에서 모두 디코딩합니다. 스피커로 재생하거나 외부 요청을 하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdir, readFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../public/sounds/practice/', import.meta.url);
const files = (await readdir(root)).filter(f=>f.endsWith('.mp3')).sort();
assert.ok(files.length >= 45);
const browser = await chromium.launch();
try {
  const p = await browser.newPage();
  await p.route('**/*', r=>r.abort());
  const stats=[];
  for (const name of files) {
    const data = (await readFile(new URL(name, root))).toString('base64');
    const result=await p.evaluate(async encoded=>{
      const ctx=new OfflineAudioContext(1,24000,24000), bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      const clip=await ctx.decodeAudioData(bytes.buffer);let sum=0,peak=0,n=0;
      for(let c=0;c<clip.numberOfChannels;c++)for(const s of clip.getChannelData(c)){peak=Math.max(peak,Math.abs(s));sum+=s*s;n++;}
      return { seconds:clip.duration, peak, rmsDb:20*Math.log10(Math.sqrt(sum/n)), channels:clip.numberOfChannels };
    },data);
    assert.ok(result.seconds>1&&result.seconds<20, `${name}: 방송 길이 ${result.seconds}`);
    assert.ok(Number.isFinite(result.rmsDb)&&result.rmsDb>-35&&result.rmsDb<-8, `${name}: 방송 음량 ${result.rmsDb}`);
    assert.ok(result.peak>.05&&result.peak<.99, `${name}: 무음 또는 클리핑 ${result.peak}`);
    stats.push(result);
  }
  const levels=stats.map(x=>x.rmsDb);
  assert.ok(Math.max(...levels)-Math.min(...levels)<6,'연습 방송끼리 평균 음량 차이가 6dB 이상입니다.');
  console.log(`PRACTICE CLIPS OK (${files.length}) · 브라우저 디코딩·길이·평균 음량·피크`);
} finally {await browser.close();}
