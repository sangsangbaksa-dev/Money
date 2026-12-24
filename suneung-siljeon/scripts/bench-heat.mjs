import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { heatData as current } from '../public/js/widgets/stats-parts.js';
// 선택 벤치마크: 기준 커밋에서 stats-parts.js만 .mjs 파일로 꺼내 경로를 넘깁니다.
// 실제 학생 데이터 없이 동일 결과를 먼저 비교하고 교대로 7회 실행한 중앙값을 출력합니다.
if(!process.argv[2]){console.error('사용법: node scripts/bench-heat.mjs <기준 stats-parts.mjs>');process.exit(2);}
const { heatData: old }=await import(pathToFileURL(resolve(process.argv[2])).href);
const med=x=>x.slice().sort((a,b)=>a-b)[Math.floor(x.length/2)];
const fixture=n=>Array.from({length:n},(_,i)=>({subject:'국어',total:200,wrong:Array.from({length:15},(_,j)=>({q:(i*7+j*13)%200+1})),qt:Object.fromEntries(Array.from({length:20},(_,j)=>[j*7+1,(i+j)%70+1]))}));
for(const size of [1000,5000,10000]){
 const rows=fixture(size);assert.deepEqual(current(rows,'국어'),old(rows,'국어'));
 for(let i=0;i<2;i++){current(rows,'국어');old(rows,'국어');}
 const times={before:[],after:[]};
 for(let i=0;i<7;i++)for(const [name,fn] of (i%2?[['after',current],['before',old]]:[['before',old],['after',current]])){
  const t=performance.now();fn(rows,'국어');times[name].push(performance.now()-t);
 }
 const before=med(times.before),after=med(times.after);
 console.log(JSON.stringify({records:size,questions:200,iterations:7,medianBeforeMs:+before.toFixed(2),medianAfterMs:+after.toFixed(2),ratio:+(before/after).toFixed(2),sameResult:true}));
}
