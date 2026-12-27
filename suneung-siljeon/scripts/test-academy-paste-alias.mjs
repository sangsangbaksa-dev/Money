// Actual grade-paste wire with synthetic DOM only; no account or network.
import assert from 'node:assert/strict';import {registerHooks} from 'node:module';
const els={},noop=()=>{},f=v=>({value:v,defaultValue:v,disabled:false,textContent:'',focus:noop,dispatchEvent:noop,querySelector:()=>null});
globalThis.document={querySelector:s=>els[s]||null,querySelectorAll:()=>[]};globalThis.window=globalThis;
const uri=s=>'data:text/javascript,'+encodeURIComponent(s);registerHooks({resolve(spec,context,next){if(spec.endsWith('/store.js'))return {url:uri('export const store={get:()=>null,set:()=>true};'),shortCircuit:true};if(spec.endsWith('/ui.js'))return {url:uri('export const toast=()=>{};'),shortCircuit:true};return next(spec,context);}});
const P=await import('../public/js/views/academy-paste.js'),D=await import('../public/js/domain/academy.js');
const roster=[{id:'a',name:'합성학생',grade:'고3',parent_contact:''},{id:'b',name:'합성학생',grade:'고3',parent_contact:''},{id:'literal',name:'합성학생 (A)',grade:'고3',parent_contact:''}];
function render(st,txt){const tx=f(txt),pv=f(''),go=f(''),rows=st.map(s=>{const input=f('');return {dataset:{sid:s.id},querySelector:()=>input,input};});Object.assign(els,{'#acpastetx':tx,'#acpastepv':pv,'#acpastego':go});document.querySelectorAll=s=>s==='.acgr'?rows:[];P.wirePaste({n:2,choices:5},st);tx.oninput();return {tx,pv,go,rows};}
let v=render(roster,'합성학생 (A)\t12');v.go.onclick();assert.ok(v.rows.every(r=>r.input.value===''),'old ambiguous label must not fill literal student');

assert.equal(v.go.disabled,true);assert.match(v.pv.textContent,/같은 이름/);
const labels=D.nameLabels(roster,true);assert.equal(new Set(Object.values(labels)).size,3);assert.notEqual(labels.a,labels.literal);assert.doesNotMatch(JSON.stringify(labels),/010-/);
v=render(roster,`${labels.a}\t12\n${labels.literal}\t34`);assert.equal(v.go.disabled,false);v.go.onclick();assert.deepEqual(v.rows.map(r=>r.input.value),['12','','34']);
const big=Array.from({length:27},(_,i)=>({id:'id'+String(i).padStart(2,'0'),name:'같은 학생',grade:'고3',parent_contact:'010-0000-0000'}));const old=D.nameLabels(big,true,true),next=D.nameLabels(big,true);assert.equal(old.id00,old.id26);assert.equal(new Set(Object.values(next)).size,27);assert.doesNotMatch(JSON.stringify(next),/010-0000/);
v=render(big,`${old.id00}\t12`);assert.equal(v.go.disabled,true);v.go.onclick();assert.ok(v.rows.every(r=>r.input.value===''));v=render(big,`${next.id26}\t34`);v.go.onclick();assert.equal(v.rows.find(r=>r.dataset.sid==='id26').input.value,'34');assert.equal(v.rows.filter(r=>r.input.value).length,1);
const ordinary=[{id:'a',name:'김연습',grade:'고1',parent_contact:'010-0000-1234'},{id:'b',name:'김연습',grade:'고2',parent_contact:'010-0000-5678'}];const ol=D.nameLabels(ordinary,true);assert.deepEqual(ol,{a:'김연습 (고1)',b:'김연습 (고2)'});v=render(ordinary,`${ol.b}\t23`);v.go.onclick();assert.deepEqual(v.rows.map(r=>r.input.value),['','23']);
console.log('ambiguous literal/generated old label and 27th-name wrap blocked, current unique labels fill exact row, ordinary labels unchanged');
