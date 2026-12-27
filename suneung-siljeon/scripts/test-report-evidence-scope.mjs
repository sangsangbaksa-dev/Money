// Actual synthetic report UI: score evidence and wrong-note evidence are distinct.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch();
const base={type:'suneung',sys:'y28',subject:'수학',total:30,max:100,score:100,wrong:[]};
const verified={...base,id:'valid',date:'2026-12-21',title:'확인 시험'},unknown={...base,id:'unknown',date:'2026-12-22',title:'미확인 시험',score:undefined,wrong:[{q:'07',a:'1',k:'2'},{q:9,a:'2',k:'3'},{q:999,a:'1',k:'2'}]},skip={...base,id:'skip',date:'2026-12-23',title:'제외 시험',score:80,wrong:[{q:1,a:'1',k:'2'}]},notes={'unknown:07':{status:'done',memo:'해결한 오답'}},rows=[verified,unknown,skip];
const p=await browser.newPage({serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
await p.addInitScript(({rows,notes})=>{if(!sessionStorage.getItem('scope-seeded')){sessionStorage.setItem('scope-seeded','1');localStorage.setItem('md.records',JSON.stringify(rows));localStorage.setItem('md.notes',JSON.stringify(notes));localStorage.setItem('md.statSkip',JSON.stringify({skip:true}));}},{rows,notes});
const view=async(skip,records=rows)=>{await p.evaluate(async({skip,records})=>{localStorage.setItem('md.records',JSON.stringify(records));localStorage.setItem('md.statSkip',JSON.stringify(skip));const {report}=await import('/views/report.js');report();},{skip,records});return p.locator('#app').innerText();};
try{
 await p.goto('http://localhost/#report');await p.waitForSelector('.rptable');let out=await p.locator('#app').innerText();
 assert.match(out,/점수\/만점 확인 필요 1회.*확인 가능한 오답은 포함/);assert.match(out,/직접 통계에서 제외한 1회/);assert.match(out,/정리 안 한 오답 1문항/);assert.match(out,/전체 평균 100%/);assert.match(out,/이 비교 범위에는 아직 틀린 문항이 없습니다/);assert.match(out,/오답노트에 남은 1문항 정리하기/);
 assert.doesNotMatch(await p.locator('.rptable').innerText(),/80/);
 out=await view({skip:true,valid:true});assert.match(out,/현재 점수 통계에 쓸 수 있는 시험은 없습니다/);assert.match(out,/직접 통계에서 제외한 2회/);assert.match(out,/정리 안 한 오답 1문항.*해결한 오답 1문항/);assert.equal(await p.locator('#app [data-go="notes"]').count(),1);assert.equal(await p.locator('.rptable').count(),0);
 out=await view({skip:true,valid:true,unknown:true});assert.match(out,/모든 시험 기록을 통계에서 제외했습니다/);assert.match(out,/직접 통계에서 제외한 3회/);assert.doesNotMatch(out,/점수\/만점 확인 필요|정리 안 한 오답/);assert.equal(await p.locator('#app [data-go="records"]').count(),1);
 out=await view({},[]);assert.match(out,/채점한 시험이 있어야/);assert.equal(await p.locator('#app [data-go="setup"]').count(),1);assert.deepEqual(errors,[]);
 console.log('REPORT EVIDENCE SCOPE OK · verified score statistics, valid unknown-score wrong notes, explicit skipped records, distinct empty states');
}finally{await browser.close();}
