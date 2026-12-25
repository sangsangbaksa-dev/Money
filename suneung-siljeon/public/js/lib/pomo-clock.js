import { validDay } from './calendar-day.js';
// 뽀모도로 집중 시간을 실제 공부한 날짜에 기록합니다. 멈춘 시간은 포함하지 않아요.
const num = v => ['number','string'].includes(typeof v) && Number.isFinite(+v) ? +v : 0;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const clamp = (x, max) => Math.max(0, Math.min(max, x));
const day = ms => { const d = new Date(ms), z = n => String(n).padStart(2,'0'); return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate()); };
const budget = r => object(r.days) ? clamp(num(r.left),num(r.dur)) : num(r.dur);
export const pomoId = r => r.sid || Math.round(num(r.start)).toString(36)+'-'+(num(r.cycle)||1);
export function pomoLeft(r, now=Date.now()) {
  const max = num(r.dur), left = r.paused ? num(r.left) : budget(r) - Math.max(0,(now-num(r.start))/1000);
  return clamp(left,max);
}
export function pomoDays(r, now=Date.now()) {
  const out = {}, add = (d, s) => { if (s>0) out[d]=(out[d]||0)+s; };
  if (object(r.days)) for(const [d,s] of Object.entries(r.days)) if(validDay(d)) add(d,num(s));
  const start=num(r.start);
  if(start>0 && (!r.paused || !object(r.days))){
    const secs = r.paused ? Math.max(0,num(r.dur)-pomoLeft(r,now)) : Math.max(0,budget(r)-pomoLeft(r,now));
    const end=start+secs*1000;
    for(let a=start;a<end;){const d=new Date(a),k=day(a);d.setHours(24,0,0,0);const b=Math.min(end,d.getTime());add(k,(b-a)/1000);a=b;}
  }
  return out;
}
export function pausePomo(r, now=Date.now()) {
  const last = r.paused ? num(r.pausedAt) || num(r.start)+(num(r.dur)-pomoLeft(r,now))*1000 : Math.min(now,num(r.start)+budget(r)*1000);
  return {...r,sid:pomoId(r),left:pomoLeft(r,now),days:pomoDays(r,now),paused:true,pausedAt:last};
}
export function resumePomo(r,now=Date.now()){
  const p=pausePomo(r,now);return {...p,start:now,paused:false,pausedAt:null};
}
export function pomoRows(r, full, now=Date.now()) {
  const frozen=pausePomo(r,now), days=Object.entries(frozen.days).filter(([,s])=>s>0).sort();
  if(days.reduce((sum,[,v])=>sum+Math.round(v*1000),0)<60000)return [];
  // 1분 최소 기준은 전체 집중에 적용합니다. 자정의 짧은 조각을 다른 날로 옮기지 않습니다.
  let elapsed=0,recorded=0;
  const rounded=days.map(([d,s])=>{
    elapsed+=Math.round(s*1000);const total=Math.round(elapsed/1000),part=total-recorded;recorded=total;return [d,part];
  }).filter(([,s])=>s>0);
  return rounded.map(([date,sec],i)=>({id:'pomo-'+pomoId(frozen)+'-'+date,date,subject:r.subject||'기타',sec,full:!!full&&i===rounded.length-1,at:i===rounded.length-1?frozen.pausedAt:new Date(date+'T23:59:59.999').getTime()}));
}
