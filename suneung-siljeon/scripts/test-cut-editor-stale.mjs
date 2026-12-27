// Actual score-cut widget; synthetic storage/form, no account or network.
import assert from 'node:assert/strict';
const cp=v=>structuredClone(v),noop=()=>{},values=new Map(),events=new EventTarget();globalThis.addEventListener=events.addEventListener.bind(events);globalThis.dispatchEvent=events.dispatchEvent.bind(events);globalThis.localStorage={getItem:k=>k==='md.owner'?values.get('owner')??null:null};
const {renderCutEditor,useStore,gradeDetail}=await import('../public/js/widgets/stats.js');
const r={id:'r',date:'2026-12-27',type:'suneung',sys:'y28',subject:'국어',choice:null,score:95,max:100,total:45,grade:null,editAt:1};
let data,calls,failWrite=false;useStore({get:(k,d)=>cp(data[k]??d),set:(k,v)=>{if(failWrite)return false;data[k]=cp(v);return true;}});
function reset(){data={records:[cp(r)],cuts:{r:[90,80,70,60,50,40,30,20]}};calls=[];failWrite=false;values.set('owner','synthetic-a');}
function render(rec){const inputs=Array.from({length:8},(_,i)=>({value:String(data.cuts.r?.[i]??''),validity:{badInput:false}})),button={disabled:false},out={textContent:'',className:''};const form={elements:Object.fromEntries(inputs.map((x,i)=>['c'+(i+1),x])),querySelectorAll:()=>inputs,querySelector:()=>button};const container={isConnected:true,innerHTML:'',querySelector:s=>s==='form'?form:s==='.cutres'?out:null};renderCutEditor(container,cp(rec),g=>{calls.push(g);data.records=data.records.map(x=>String(x.id)===String(rec.id)?{...x,grade:g,editAt:x.editAt+1}:x);});return {inputs,button,out,form,container,submit:()=>form.onsubmit({preventDefault:noop}),clear:()=>form.onclick({target:{closest:()=>true}})};}
reset();let v=render(r);data.records[0].score=50;data.records[0].editAt=2;v.inputs[0].value='92';v.submit();assert.equal(calls.length,0,'stale editor must not set grade from old score');

assert.equal(data.records[0].grade,null);assert.deepEqual(data.cuts.r,[90,80,70,60,50,40,30,20]);assert.equal(v.inputs[0].value,'92');assert.match(v.out.textContent,/바뀌/);
reset();v=render(r);data.cuts.r[0]=93;v.inputs[0].value='92';v.submit();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],93);v.clear();assert.equal(data.cuts.r[0],93);
reset();v=render(r);data.records[0].grade=2;data.records[0].editAt=2;v.clear();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);assert.equal(data.records[0].grade,2);
reset();v=render(r);data.records=[];v.submit();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);
reset();v=render(r);data.records.push({...r,score:60});v.submit();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);
reset();v=render(r);values.set('owner','synthetic-b');v.submit();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);
reset();v=render(r);dispatchEvent(new Event('md-user'));v.clear();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);
reset();v=render(r);v.container.isConnected=false;v.submit();assert.equal(calls.length,0);
reset();v=render(r);failWrite=true;v.inputs[0].value='92';v.submit();assert.equal(calls.length,0);assert.equal(data.cuts.r[0],90);assert.match(v.out.textContent,/저장하지 못/);assert.equal(v.inputs[0].value,'92');
reset();v=render(r);data.records[0].memo='다른 화면에 메모 추가';v.inputs[0].value='92';v.submit();assert.deepEqual(calls,[1]);assert.equal(data.cuts.r[0],92);assert.equal(data.records[0].memo,'다른 화면에 메모 추가');assert.equal(gradeDetail(data.records[0]).grade,1);
// Result view may still hold its prior editAt after its own successful save;
// the fresh displayed score/grade, not that old edit timestamp, is the basis
// of the new editor's initial snapshot.
let shown={...data.records[0],editAt:1};v=render(shown);v.inputs[0].value='96';v.submit();assert.deepEqual(calls,[1,2]);assert.equal(data.records[0].grade,2);
reset();v=render(r);v.clear();assert.equal(calls.length,1);assert.equal(calls[0],null);assert.equal(data.cuts.r,undefined);
console.log('CUT EDITOR STALE OK · score/revision, changed cuts, removed/duplicate ID, account epoch, detached form, storage failure, normal save/clear and unrelated memo');
