// Pure schedule boundary tests: use only the saved bell anchor, never now.
import assert from 'node:assert/strict';
import {DAY,SUBJ} from '../public/js/core/state.js';
import {prepSeconds} from '../public/js/lib/broadcast.js';
import {relativeScheduleEnd} from '../public/js/exam/timing.js';
const at=Date.parse('2026-12-27T08:40:00+09:00'),minute=60000,clone=x=>JSON.parse(JSON.stringify(x));
const fixture=prep=>{const cfg={scope:'day',real:'0',sys:'y28',prep},queue=DAY('day','y28').map(x=>x.brk?{brk:x.brk,min:x.min}:{key:x.key,spec:{min:SUBJ('y28')[x.key].min},marks:{},edits:0});queue[0].t0=at+prepSeconds('kor',cfg)*1000;return {mode:'suneung',cfg,queue,i:0,done:[]};};
for(const [prep,seconds] of [['60',60],['300',300],['pre',900],['in',1800]]){
 const r=fixture(prep),snapshot=clone(r);assert.equal(prepSeconds('kor',r.cfg),seconds);assert.equal(relativeScheduleEnd(r,at),r.queue[0].t0+510*minute);assert.deepEqual(r,snapshot);
 const exact=clone(r);exact.queue[0].t0=at+seconds*1000+1;assert.equal(relativeScheduleEnd(exact,at),null);
 const savedLate=clone(r);assert.equal(relativeScheduleEnd(savedLate,at+seconds*1000-1),savedLate.queue[0].t0+510*minute);
}
const r=fixture('300');
const candidate=clone(r);candidate.queue[0].name='가상 수험생';candidate.queue[0].hw='가상 필적';candidate.queue[0].idText=['1','2','3','4','5','6','1','8'];candidate.queue[0].idInk={nm:[[1,1,2,2]],hw:[[3,3,4,4]]};candidate.queue[0].marks={id0:[1],id2:['３'],id6:[1],id7:[],form:[2]};
assert.equal(relativeScheduleEnd(candidate,at),candidate.queue[0].t0+510*minute);
for(const marks of [{id0:[0]},{id2:[9]},{id6:[3]},{id1:[1,2]},{form:[3]},{form:['x']},{id0:true},{id8:[]},{unknown:[]},{1:[]},{'22_1':[2]}]){const bad=clone(r);bad.queue[0].marks=marks;assert.equal(relativeScheduleEnd(bad,at),null);}
const noForm=clone(r);noForm.queue[0].key='tam1';noForm.queue[0].marks={form:[1]};assert.equal(relativeScheduleEnd(noForm,at),null);

for(const prep of ['0','999','999999','',null,{},['300']]){const bad=clone(r);bad.cfg.prep=prep;assert.equal(relativeScheduleEnd(bad,at),null);}
for(const mutate of [q=>delete q.t0,q=>q.t0=NaN,q=>q.t0+=.5,q=>q.said={start:1},q=>q.endedAt=at,q=>q.marks={1:[3]},q=>q.edits=1,q=>q.tm={1:1},q=>q.tx=at,q=>q.laps=[{t:1}],q=>q.key='bad']){const bad=clone(r);mutate(bad.queue[0]);assert.equal(relativeScheduleEnd(bad,at),null);}
assert.equal(relativeScheduleEnd(r,NaN),null);assert.equal(relativeScheduleEnd(r,at+.5),null);
const done=fixture('0');assert.equal(relativeScheduleEnd(done,at),done.queue[0].t0+510*minute);
const noPrep=fixture('0');noPrep.queue[0].t0=at+1;assert.equal(relativeScheduleEnd(noPrep,at),null);
console.log('RELATIVE PREP ANCHOR OK · exact configured 60/300/pre/in, malformed/future-work/unanchored rejected, no mutation');
