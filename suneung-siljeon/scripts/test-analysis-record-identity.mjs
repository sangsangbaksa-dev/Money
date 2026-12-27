// 자정·새벽 공부·해가 바뀌는 12월 31일 → 1월 1일의 날짜 계산, 오래 쓴 기록의 보관, 저장 공간이 찼을 때
// 브라우저 없이 가짜 DOM과 정해 둔 시각(한국 시간)으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx3-study.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const noop = () => {}, mem = {}, toasts = [];
let room = Infinity; // 저장 공간(글자 수). 넘으면 브라우저처럼 QuotaExceededError
const size = o => Object.entries(o).reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; },
  setItem: (k, v) => { if (size({ ...mem, [k]: String(v) }) > room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); mem[k] = String(v); } };
const el = (o = {}) => ({ textContent: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  addEventListener: noop, setAttribute: noop, append: noop, remove: noop, focus: noop, click: noop, closest: () => null, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = s => { if (s === '#app') return app; if (s === '#tabs') return el(); const m = /^#([\w-]+)$/.exec(s); return m && html.includes(`id="${m[1]}"`) ? (seen[s] ||= el()) : null; };
const body = el({ dataset: { view: '' }, append: t => toasts.push(t.textContent) });
globalThis.document = { visibilityState: 'visible', querySelector: one, querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), addEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
const outside = new Set();
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: n => outside.add(n), removeEventListener: n => outside.delete(n), matchMedia: () => ({ matches: false, addEventListener: noop }) });
globalThis.setInterval = () => 0;
const RealDate = Date; let clock = 0;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const at = (...a) => { clock = new RealDate(...a).getTime(); };
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); }, clear = () => { for (const k in mem) delete mem[k]; };

at(2026, 11, 31, 23, 50);
const U = await import('../public/js/core/util.js'), { store, localChangesPending } = await import('../public/js/core/store.js'), M = await import('../public/js/domain/model.js');
const Q = await import('../public/js/domain/cardquiz.js'), P = await import('../public/js/lib/pomo-clock.js'), St = await import('../public/js/views/study.js'), Ch = await import('../public/js/views/challenge.js');
const { subjectSpec } = await import('../public/js/domain/data.js'), { shortRecord } = await import('../public/js/lib/exam-record.js');

const R=await import('../public/js/views/records.js');
const local={id:'shared:record',date:'2026-12-24',type:'suneung',sys:'y28',title:'합성 수학 시험',subject:'수학',score:70,max:100,total:30,wrong:[{q:7,a:'1',k:'2',s:false}],right:21,used:1000};
const foreign={...local,title:'합성 국어 시험',subject:'국어',score:90,total:45,wrong:[{q:7,a:'3',k:'4',s:false}],right:40};
const importedNote={status:'done',unit:'다른 시험 단원',memo:'합성 다른 시험 오답',tries:4,due:'2027-01-02',solved:'2026-12-25',tags:['계산 실수']};
const upload=async backup=>{html='id="exp" id="cp" id="imp"';seen={};R.bindBackup();const inp=one('#imp'),text=JSON.stringify(backup);inp.files=[{size:text.length,text:async()=>text}];await inp.onchange({target:inp});};
clear();put('records',[local]);await upload({v:2,records:[foreign],notes:{'shared:record:7':importedNote},cuts:{'shared:record':[90,80,70,60,50,40,30,20]}});assert.equal(M.wrongItems()[0].status,'open','different exam with same ID must not resolve current wrong note');

assert.equal(get('records')[0].subject,'수학');assert.equal(M.wrongItems()[0].memo,'');assert.deepEqual(get('cuts'),{});assert.match(toasts.join(' '),/시험 ID가 같지만 내용이 다른/);assert.match(toasts.join(' '),/연결하지/);
// Exact same exam through a legacy alias or changed mutable grade/memo is
// still a valid note source, not a false collision.
clear();toasts.length=0;const current={...local,grade:3,memo:'현재 메모',editAt:400,memoAt:500,examAt:1766548800000};put('records',[current]);const same={...local,grade:1,memo:'옛 메모',editAt:1,memoAt:2,right:undefined,wrong:[{q:'07',a:'①',k:'2'}]};await upload({v:2,records:[same],notes:{'shared:record:07':{...importedNote,memo:'같은 시험 오답'}},cuts:{'shared:record':[90,80,70,60,50,40,30,20]}});assert.deepEqual(get('records'),[current]);assert.equal(M.wrongItems()[0].status,'done');assert.equal(M.wrongItems()[0].memo,'같은 시험 오답');assert.equal(get('notes')['shared:record:7'].tries,4);assert.equal(get('cuts')['shared:record'][0],90);
// Older generated IDs contain a creation timestamp, not necessarily the
// explicit exam start recorded by a newer client. Missing legacy time is
// not contradictory when the full grading body matches.
clear();const legacyId='1766900000000-legacy',timedCurrent={...local,id:legacyId,examAt:1766548800000};put('records',[timedCurrent]);await upload({v:2,records:[{...same,id:legacyId}],notes:{[legacyId+':07']:importedNote}});assert.deepEqual(get('records'),[timedCurrent]);assert.equal(M.wrongItems()[0].status,'done');
// A current legacy note must beat an incoming canonical note for same Q.
clear();put('records',[local]);put('notes',{'shared:record:07':{...importedNote,memo:'현재 학습 메모'}});await upload({v:2,records:[same],notes:{'shared:record:7':{...importedNote,memo:'가져오기 메모'}}});assert.equal(M.wrongItems()[0].memo,'현재 학습 메모');
// Same ID different actual answer/key or array/date/known exam timestamp
// must not attach a note/cut, even if score and subject match.
for(const altered of [{...local,wrong:[{q:7,a:'1',k:'3',s:false}]},{...local,mathLayout:'sample28'},{...local,date:'2026-12-25'},{...local,examAt:1766548800001}]){
 clear();put('records',[{...local,examAt:1766548800000}]);await upload({v:2,records:[altered],notes:{'shared:record:7':importedNote},cuts:{'shared:record':[90]}});assert.equal(M.wrongItems()[0].status,'open');assert.deepEqual(get('cuts'),{});
}
// Conflicting duplicate IDs entirely within the incoming file are withheld
// instead of choosing the first; unrelated valid records restore normally.
const idLong='1766548800000-'+('a'.repeat(36)),other={...local,id:idLong,title:'별도 시험',score:60,wrong:[{q:9,a:'2',k:'3',s:false}]};
clear();await upload({v:2,records:[local,foreign,other],notes:{'shared:record:7':importedNote,[idLong+':9']:{...importedNote,memo:'별도 오답'},[idLong+':8']:importedNote,'orphan:1':importedNote},cuts:{'shared:record':[90],[idLong]:[85,75,65,55,45,35,25,15],orphan:[80]}});assert.deepEqual(get('records').map(r=>r.id),[idLong]);assert.equal(M.wrongItems()[0].memo,'별도 오답');assert.equal(get('notes')['shared:record:7'],undefined);assert.equal(get('notes')[idLong+':8'],undefined);assert.equal(get('notes')['orphan:1'],undefined);assert.equal(get('cuts')[idLong][0],85);assert.equal(get('cuts')['shared:record'],undefined);assert.equal(get('cuts').orphan,undefined);
// An unrelated valid import must not normalize away the current raw record
// or its unrelated fields when a same-ID conflict is withheld.
clear();const rawCurrent={...local,memo:'유지할 메모',grade:3,metadata:'원본 보존'};put('records',[rawCurrent]);put('notes',{'shared:record:7':{...importedNote,memo:'현재 노트'}});put('cuts',{'shared:record':[93]});await upload({v:2,records:[foreign,other],notes:{'shared:record:7':importedNote,[idLong+':9']:importedNote},cuts:{'shared:record':[90],[idLong]:[85]}});assert.deepEqual(get('records').find(r=>r.id===local.id),rawCurrent);assert.equal(get('notes')['shared:record:7'].memo,'현재 노트');assert.deepEqual(get('cuts')['shared:record'],[93]);assert.equal(get('records').length,2);
// Same incoming ID and exact grading identity may repeat; add once, keep
// linked data. An invalid-date competing identity cannot be selected.
clear();await upload({v:2,records:[local,{...local,grade:2,memo:'다른 메모'}],notes:{'shared:record:7':importedNote}});assert.equal(get('records').length,1);assert.equal(M.wrongItems()[0].status,'done');
clear();await upload({v:2,records:[local,{...local,date:'broken'}],notes:{'shared:record:7':importedNote}});assert.equal((get('records')||[]).length,0);assert.deepEqual(get('notes'),{});
// The calendar merge can explicitly refuse unreadable original bytes.
// When that guard is available (integrated calendar commit), even an
// unrelated pending memory edit must not flush over blocked source bytes.
const stats=await import('../public/js/widgets/stats.js');stats.useStore(store);
clear();mem['md.exams']='{broken calendar';const probe=stats.importStats({exams:[]},noop);
if(probe?.examSourceBlocked===true){
 const pendingExam=[{id:'pending',name:'未 저장 일정'.repeat(20),date:'2027-01-05',memo:''}],pendingReflect={'2026-12-24':{learn:'未 저장 학습'.repeat(20)}};
 room=size(mem)+1;store.set('exams',pendingExam);store.set('reflect',pendingReflect);room=Infinity;assert.equal(localChangesPending(),true);assert.equal(mem['md.exams'],'{broken calendar');assert.deepEqual(store.get('exams'),pendingExam);
 await upload({v:2,records:[other],notes:{[idLong+':9']:importedNote},cuts:{[idLong]:[85]},exams:[{id:'new-event',name:'별도 일정',date:'2027-01-06'}]});
 assert.equal(mem['md.exams'],'{broken calendar');assert.deepEqual(store.get('exams'),pendingExam);assert.deepEqual(store.get('reflect'),pendingReflect);assert.equal(mem['md.reflect'],undefined);assert.equal(localChangesPending(),true);assert.equal(M.wrongItems()[0].status,'done');assert.equal(get('cuts')[idLong][0],85);assert.match(toasts.join(' '),/시험 일정 원본을 읽을 수 없어/);
 console.log('COMBINED BACKUP CALENDAR HOLD OK · blocked disk and unrelated pending memory kept, independent record/note/cut restored');
}
console.log('ANALYSIS RECORD IDENTITY OK · actual import: conflicting ID/answer/array/date/time, legacy exact and mutable fields, current alias, independent long-ID cuts, orphan/invalid links');process.exit(0);
