import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';import {readFile} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
const date='2026-12-26',row={id:'same',date,subject:'수학',sec:'900',source:'원본'},rows=[row,{...row,sec:1800},{id:'lost',date:'unknown',sec:600,raw:'보존 필요'},null,{id:'bad-subject',date,sec:600,subject:{toString:0}},{id:'valid',date,subject:'국어',sec:'300'}];
try{
 async function make(raw){
  const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block',acceptDownloads:true}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(raw=>{if(!localStorage.getItem('md.mig')){localStorage.setItem('md.mig','1');localStorage.setItem('md.seenWelcome','true');if(raw!==null)localStorage.setItem('md.study',raw);}},raw);
  await p.clock.setFixedTime(new Date(date+'T12:00:00+09:00'));await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});await p.click('.rbackup summary');return {p,errors};
 }
 const download=async p=>{if(!await p.locator('.rbackup details').evaluate(el=>el.open))await p.click('.rbackup summary');const evt=p.waitForEvent('download');await p.click('#exp');return JSON.parse(await readFile(await(await evt).path(),'utf8'));};
 const upload=async(p,data)=>{await p.setInputFiles('#imp',{name:'analysis.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();await p.waitForSelector('#imp',{state:'attached'});};
 const get=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.study')));
 const evidence=p=>p.evaluate(async()=>{const m=await import('/js/domain/model.js');return {sec:m.studyToday(),unknown:m.studyCoverage('2026-12-26').incomplete};});
 const origin=await make(JSON.stringify(rows)),file=await download(origin.p);
 assert.equal(file.studyEvidence.raw,JSON.stringify(rows));assert.deepEqual(file.study,[{...rows.at(-1),sec:300}]);assert.deepEqual(await get(origin.p),rows);
 const restored=await make(null);await upload(restored.p,file);assert.deepEqual(await get(restored.p),rows);assert.deepEqual(await evidence(restored.p),{sec:300,unknown:true});await upload(restored.p,file);assert.deepEqual(await get(restored.p),rows);
 await restored.p.goto('http://localhost/#study');await restored.p.waitForSelector('#study-today-title');assert.match(await restored.p.locator('#study-today-title').textContent(),/확인 5분/);await restored.p.goto('http://localhost/#records');await restored.p.waitForSelector('#imp',{state:'attached'});
 const invalid='{legacy broken \\ raw';const corrupt=await make(invalid),badFile=await download(corrupt.p);assert.equal(badFile.studyEvidence.raw,invalid);assert.equal(await corrupt.p.evaluate(()=>localStorage.getItem('md.study')),invalid);
 const emptyBad=await make(null);await upload(emptyBad.p,badFile);assert.deepEqual(await get(emptyBad.p),[{rawStudyRecovery:invalid,recoveryVersion:1}]);assert.deepEqual(await evidence(emptyBad.p),{sec:0,unknown:true});
 await upload(restored.p,badFile);const result=await get(restored.p);assert.deepEqual(result.slice(0,rows.length),rows);assert.ok(result.some(r=>r?.rawStudyRecovery===invalid));assert.deepEqual(await evidence(restored.p),{sec:300,unknown:true});await upload(restored.p,badFile);assert.deepEqual(await get(restored.p),result);
 const exportedAgain=await download(restored.p),fresh=await make(null);await upload(fresh.p,exportedAgain);assert.deepEqual(await get(fresh.p),result);assert.deepEqual(await evidence(fresh.p),{sec:300,unknown:true});
 for(const {errors} of [origin,restored,corrupt,fresh,emptyBad])assert.deepEqual(errors,[]);
 console.log('ANALYSIS STUDY RECOVERY EXPORT OK');
}finally{await b.close();}
