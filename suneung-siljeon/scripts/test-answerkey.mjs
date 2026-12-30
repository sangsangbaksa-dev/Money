// 정답 붙여넣기 테스트: node suneung-siljeon/scripts/test-answerkey.mjs
import assert from 'node:assert/strict';
import { keyNote, parseKey } from '../public/js/domain/answer-key.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const kor = { q: 45 }, math = { q: 30, short: [16, 17, 18, 19, 20, 21, 22, 29, 30] };
const vals = r => Object.values(r.key).join(',');
t('한 줄 정답: 붙여 쓰기·띄어쓰기·동그라미', () => {
  assert.equal(vals(parseKey('13524', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('13 5 24', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('①③⑤②④', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('1,3,5,2,4', { q: 5 })), '1,3,5,2,4');
});
t('모르는 문항(-, x, 0)은 비우고 자리는 지킴', () => assert.equal(vals(parseKey('1-5x0', { q: 5 })), '1,,5,,'));
t('보기에 없는 숫자·넘친 개수 알림', () => {
  const r = parseKey('1652431', { q: 5, nch: { 3: 4 } });
  assert.deepEqual(r.over, [2, 3]); assert.equal(r.extra, 2);
  assert.match(keyNote(r, 5), /2, 3번은 보기에 없는 숫자/); assert.match(keyNote(r, 5), /2개 더/);
});
t('수학: 쉼표로 하나씩', () => {
  const k = [...'135241352413524', 12, 3, 24, 5, 18, 40, 7, ...'352413', 28, 110];
  const r = parseKey(k.join(','), math);
  assert.equal(vals(r), k.join(',')); assert.equal(r.extra, 0);
});
t('수학: 객관식은 붙여 쓰고 단답형은 띄어쓰기', () => {
  const r = parseKey('13524 13524 13524 12 3 24 5 18 40 7 352413 28 110', math);
  assert.equal(r.key[15], '4'); assert.equal(r.key[16], '12'); assert.equal(r.key[22], '7'); assert.equal(r.key[23], '3'); assert.equal(r.key[28], '3'); assert.equal(r.key[29], '28'); assert.equal(r.key[30], '110');
});
t('정답표: 번호·정답·배점 (단을 나눠 뒤섞인 순서)', () => {
  const rows = [...Array(15)].flatMap((_, i) => [i + 1, i + 16, i + 31].map(q => `${q}\t${'①②③④⑤'[q % 5]}\t${q % 9 === 0 ? 3 : 2}`));
  const r = parseKey('문항번호 정답 배점\n' + rows.join('\n'), kor);
  assert.equal(r.table, true); assert.equal(Object.keys(r.key).length, 45);
  assert.equal(r.key[1], '2'); assert.equal(r.key[45], '1'); assert.equal(r.pts[9], 3); assert.equal(r.pts[10], 2);
  assert.match(keyNote(r, 45), /정답표에서 45문항.*배점 포함/);
});
t('정답표: "1번 ③", "1) 3" 처럼 번호와 정답만', () => {
  const r = parseKey([...Array(20)].map((_, i) => `${i + 1}번 ${'①②③④⑤'[i % 5]}`).join('\n'), { q: 20 });
  assert.equal(r.table, true); assert.equal(r.key[20], '5'); assert.deepEqual(r.pts, {});
  assert.equal(parseKey('1) 3 2) 5 3) 1 4) 2 5) 4 6) 4', { q: 25 }).key[6], '4');
});
t('일부 문항만 번호:답으로 적으면 순서나 문항 수와 무관하게 그 번호만 채움', () => {
  for (const text of ['1:3 4:5', '4:⑤\n1:③', '정답: １：３，４：５', '국어 영역 (짝수형)\n4번 : 5; 1번: 3']) {
    const r = parseKey(text, kor);
    assert.deepEqual(r.key, { 1: '3', 4: '5' }, text);
    assert.deepEqual(r.pts, {}); assert.equal(r.table, true); assert.equal(r.extra, 0);
  }
  assert.deepEqual(parseKey('45:⑤', kor).key, { 45: '5' });
  assert.deepEqual(parseKey('16:120 2:- 22:0 29:x 30:999', math).key, { 2: '', 16: '120', 22: '0', 29: '', 30: '999' });
  const full = Array.from({ length: 45 }, (_, i) => [45 - i, String(i % 5 + 1)]);
  assert.deepEqual(parseKey(full.map(row => row.join(':')).join(', '), kor).key, Object.fromEntries(full));
});
t('중복·범위 밖 번호나 모호한 짧은 표를 한 줄 정답으로 다시 읽지 않음', () => {
  for (const text of [
    '1:3 1:5', '1:3 01:3', '0:3 4:5', '1:3 46:5', '1:3 4:6', '1:3 4:', '1:3 4: 7:2', '1:3 4 5',
    '홀수형\n1:3\n짝수형\n4:5', '1:3\n해설 4:5', '1:3 2:1 3:2 4:5 5:3 6:1 3:3 7:5 8:1',
    '번호 정답\n1 3\n4 5', '1번 ③ 4번 ⑤', '1) 3 4) 5', '1. ③ 4. ⑤', '1③ 4⑤'
  ]) {
    const r = parseKey(text, kor);
    assert.deepEqual(r.key, {}, text); assert.deepEqual(r.pts, {}, text); assert.match(r.why, /채우지 않았습니다/, text);
  }
  assert.deepEqual(parseKey('1:4 4:5', { q: 45, nch: { 4: 4 } }).key, {});
  assert.deepEqual(parseKey('16:1234', math).key, {});
  for (const text of ['1 3 4 5', '1345', '1,3,4,5', '정답: 1345']) assert.equal(vals(parseKey(text, kor)), '1,3,4,5');
});
t('정답표: 소수 배점(2028 탐구 1.5점)과 수학 단답형', () => {
  const r = parseKey([...Array(25)].map((_, i) => `${i + 1} ${i % 5 + 1} ${i % 5 ? 2 : 1.5}`).join(' '), { q: 25 });
  assert.equal(r.pts[1], 1.5); assert.equal(r.pts[2], 2);
  const m = parseKey([...Array(30)].map((_, i) => `${i + 1} ${math.short.includes(i + 1) ? (i + 1) * 4 : 3} 4`).join(' '), math);
  assert.equal(m.key[30], '120'); assert.equal(m.key[1], '3');
});
t('한 줄 정답을 정답표로 잘못 읽지 않음', () => {
  assert.equal(parseKey('1 2 3 4 5 1 2 3 4 5 1 2 3 4 5 1 2 3 4 5', { q: 20 }).table, false);
  assert.equal(parseKey('3,1,5,2,4,1,3,2,5,4,1,2', { q: 45 }).table, false);
});
t('빈 글·글자뿐이면 안내', () => { assert.match(keyNote(parseKey('', kor), 45), /읽을 수 없습니다/); assert.match(keyNote(parseKey('정답', kor), 45), /읽을 수 없습니다/); });
const rows = (n, at = {}) => [...Array(n)].map((_, i) => `${i + 1}\t${at[i + 1] ?? '①②③④⑤'[i % 5]}\t2`).join('\n');
const want = (n, blank = []) => [...Array(n)].map((_, i) => blank.includes(i + 1) ? '' : String(i % 5 + 1)).join(',');
t('제목 줄의 숫자는 답으로 읽지 않음', () => {
  for (const head of ['2028학년도 수능 수학 영역', '2026년 3월 12일 고3 전국연합학력평가\n제 2 교시 수학 영역 (홀수형)']) {
    const r = parseKey(`${head}\n문항번호\t정답\t배점\n${rows(20)}`, { q: 20 });
    assert.equal(r.table, true); assert.equal(vals(r), want(20));
    assert.equal(vals(parseKey(`${head}\n13524 13524`, { q: 10 })), '1,3,5,2,4,1,3,5,2,4');
  }
  for (const s of ['정답: 13524', '국어 정답: 13524', '수학 영역 정답 ① ③ ⑤ ② ④', '홀수형 1 3 5 2 4']) assert.equal(vals(parseKey(s, { q: 5 })), '1,3,5,2,4', s);
});
t('2028 예시 자료집 세로 목차와 표를 함께 복사해도 실제 답란만 읽음', () => {
  // 실제 문제와 정답은 포함하지 않고 공개 자료집 홀수 쪽의 목차와 행 배치만 재현합니다.
  const side=['Ⅰ','Ⅱ','부록',...'2028학년도수능예시문항문제지・정답표'];
  const title=['www.kice.re.kr   www.suneung.re.kr','2028학년도 대학수학능력시험 예시문항','정 답 표','<국어> 영역'];
  const header=['문항      문항      문항','정답 배점  정답 배점  정답 배점','번호      번호      번호'];
  const answers=Array.from({length:15},(_,i)=>[i+1,i+16,i+31].map(q=>`${q}  ${'①②③④⑤'[(q-1)%5]}  2`).join('    '));
  const raw=[...side,...title,...header,...answers].join('\n');
  assert.equal(vals(parseKey(raw,kor)),want(45));
  const tableLines=[...header,...answers],layout=title.slice();
  for(let i=0;i<side.length;i++)layout.push((tableLines.shift()||'').padEnd(72,' ')+side[i]);
  layout.push(...tableLines);
  assert.equal(vals(parseKey(layout.join('\n'),kor)),want(45));
  const broken=layout.map(l=>l.endsWith('부록')?l.slice(0,-2)+'기타':l).join('\n');
  assert.equal(Object.keys(parseKey(broken,kor).key).length,0,'알 수 없는 여백까지 추정해 채우면 안 됨');
  const sparse=Array.from({length:7},(_,i)=>[i+1,i+8,i+15,i+22].filter(q=>q<=25).map(q=>`${q}  ${'①②③④⑤'[(q-1)%5]}  ${q%2?1.5:2.5}`).join('    '));
  const tab=[...header,...sparse];
  const social=[...title.slice(0,-1),'<사회탐구> 영역',...side.map(c=>(tab.shift()||'').padEnd(83,' ')+c),...tab].join('\n');
  const result=parseKey(social,{q:25});
  assert.equal(vals(result),want(25));assert.equal(result.pts[1],1.5);assert.equal(result.pts[24],2.5);

});
t('복수 정답은 그 문항만 비우고 나머지는 제자리', () => {
  for (const multi of ['①, ③', '①,③', '①③', '1, 3', '1/3', '① 또는 ③', '①, ③ (복수 정답)']) {
    const r = parseKey(rows(20, { 3: multi }), { q: 20 });
    assert.equal(vals(r), want(20, [3]), multi); assert.deepEqual(r.multi, [3], multi);
    assert.match(keyNote(r, 20), /3번은 복수 정답/);
  }
  for (const text of ['① ② ①,③ ④ ⑤', '① ② ①, ③ ④ ⑤', '①\n②\n①, ③\n④\n⑤', '12 1/3 45', '1 2 3또는4 4 5']) {
    const r = parseKey(text, { q: 5 });
    assert.equal(vals(r), '1,2,,4,5', text); assert.deepEqual(r.multi, [3], text);
  }
  assert.equal(vals(parseKey('①, ②, ③, ④, ⑤', { q: 5 })), '1,2,3,4,5');
  assert.equal(vals(parseKey('1,2,3,4,5 1,2,3,4,5', { q: 10 })), '1,2,3,4,5,1,2,3,4,5');
});
t('확신할 수 없으면 채우지 않고 이유를 안내', () => {
  const bad = [
    '13524\n모름 3\n13524', // 답 가운데 글자가 섞인 줄
    '제2교시 수학 영역 1 3 5 2 4', // 숫자 붙은 제목과 답이 한 줄
    rows(20, { 7: '⑨' }), // 번호를 짝지을 수 없는 표
    rows(4), // 표의 일부만 붙임
    '1번 ① 2번 ② 3번 ③',
  ];
  for (const text of bad) {
    const r = parseKey(text, { q: 20 });
    assert.equal(vals(r), '', text); assert.match(keyNote(r, 20), /채우지 않았습니다/, text);
  }
});
t('표 가운데 버린 줄은 그 번호만 비움', () => {
  const r = parseKey(rows(20, { 7: '없음' }), { q: 20 });
  assert.equal(r.table, true); assert.equal(r.key[7], undefined); assert.equal(r.key[8], '3'); assert.equal(Object.keys(r.key).length, 19);
});
// 자주 쓰는 모양을 무작위 정답으로 많이 돌려요. 하나라도 밀리거나 거부하면 안 돼요
let sd = 7; const rnd = n => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) % n;
const C = '①②③④⑤', by5 = (a, sep, end) => a.map((x, i) => x + ((i + 1) % 5 ? sep : i + 1 < a.length ? end : '')).join('');
t('무작위 정답: 5개씩 줄바꿈·탭·쉼표·동그라미·빗금', () => {
  for (const n of [10, 20, 25, 45]) for (let i = 0; i < 300; i++) {
    const a = [...Array(n)].map(() => 1 + rnd(5)), c = a.map(x => C[x - 1]), h = Math.floor(n / 10) * 5;
    for (const text of [by5(a, ' ', '\n'), by5(a, '\t', '\n'), by5(a, '', ' '), by5(a, '', '\n'), by5(c, ' ', '\n'), by5(c, '', ' '), by5(c, '', ', '), by5(c, '', '/'),
      c.slice(0, h).join('') + ', ' + c.slice(h).join(''), c.slice(0, h).join(' ') + ', ' + c.slice(h).join(' '), c.slice(0, h).join('') + ' / ' + c.slice(h).join('')]) {
      const r = parseKey(text, { q: n }); assert.equal(vals(r), a.join(','), JSON.stringify([n, text, r.why]));
    }
  }
});
t('무작위 정답: 번호 붙은 표는 가로·세로 모두 제자리', () => {
  for (const n of [10, 20, 45]) for (let i = 0; i < 100; i++) {
    const a = [...Array(n)].map(() => 1 + rnd(5)), five = f => { const o = []; for (let k = 0; k < n; k += 5) o.push(f(k)); return o.join('\n'); }, nums = k => [1, 2, 3, 4, 5].map(x => x + k).join(' ');
    for (const text of [a.map((x, k) => `${k + 1} ${x} 2`).join('\n'), five(k => `문항 ${nums(k)}\n정답 ${a.slice(k, k + 5).join(' ')}`), five(k => `문항 ${nums(k)}\n정답 ${a.slice(k, k + 5).map(x => C[x - 1]).join(' ')}\n배점 2 2 3 2 2`),
      five(k => `${nums(k)}\n${a.slice(k, k + 5).join(' ')}`), `문항 ${a.map((_, k) => k + 1).join(' ')} 정답 ${a.join(' ')}`]) {
      const r = parseKey(text, { q: n }); assert.equal(r.table, true, text); assert.equal(vals(r), a.join(','), text);
    }
  }
  assert.match(parseKey('문항 1 2 3 4 5\n정답 1 3 5 2', { q: 5 }).why, /짝지을 수 없어/);
});
t('무작위 정답: 범위(1~5 13524)와 정답 줄이 위에 있는 표', () => {
  for (const n of [10, 20, 45]) for (let i = 0; i < 100; i++) {
    const a = [...Array(n)].map(() => 1 + rnd(5)), five = f => { const o = []; for (let k = 0; k < n; k += 5) o.push(f(k, a.slice(k, k + 5))); return o; }, nums = k => [1, 2, 3, 4, 5].map(x => x + k).join(' ');
    for (const text of [five((k, v) => `${k + 1}~${k + 5} ${v.join('')}`).join('\n'), five((k, v) => `${k + 1}~${k + 5} ${v.join('')}`).join(' '), five((k, v) => `${k + 1}-${k + 5} ${v.map(x => C[x - 1]).join('')}`).join('\n'), five((k, v) => `${k + 1}번~${k + 5}번: ${v.join(' ')}`).join('\n'),
      `1~${n}번 정답\n${by5(a, '', ' ')}`, `1~${n}번 정답: ${by5(a, '', ' ')}`, five((k, v) => `정답 ${v.join(' ')}\n문항 ${nums(k)}`).join('\n')]) assert.equal(vals(parseKey(text, { q: n })), a.join(','), JSON.stringify([n, text]));
  }
  assert.match(parseKey('1~5 13524\n6~10 1352', { q: 10 }).why, /짝지을 수 없어/);
  assert.equal(vals(parseKey('1 3 - 2 4 5 1', { q: 7 })), '1,3,,2,4,5,1');
});
t('무작위 정답: 이름 없는 번호 줄, 줄마다 시작 번호, 가운뎃점', () => {
  for (const n of [10, 20, 45]) for (let i = 0; i < 200; i++) {
    const a = [...Array(n)].map(() => 1 + rnd(5)), o = []; for (let k = 0; k < n; k += 5) o.push([k + 1, a.slice(k, k + 5)]);
    for (const text of [`${a.map((_, k) => k + 1).join(' ')}\n${a.join(' ')}`, `${a.map((_, k) => k + 1).join('\t')}\n${a.map(x => C[x - 1]).join('\t')}`, o.map(([k, v]) => `${k} ${v.join(' ')}`).join('\n'), o.map(([k, v]) => `${k}. ${v.join('')}`).join('\n'), o.map(([k, v]) => `${k} ${v.map(x => C[x - 1]).join('')}`).join('\n'), a.join('·'), a.map(x => C[x - 1]).join(' · ')]) assert.equal(vals(parseKey(text, { q: n })), a.join(','), JSON.stringify([n, text]));
  }
});
t('무작위 정답: 군데군데 복수 정답이 있거나 덜 적어도 밀리지 않음', () => {
  for (const [n, q] of [[45, 45], [34, 45], [20, 25], [20, 20]]) for (let i = 0; i < 400; i++) {
    const a = [...Array(n)].map(() => 1 + rnd(5)), two = new Set([rnd(n), ...(i % 2 ? [rnd(n)] : [])]);
    const r = parseKey(a.map((x, k) => (two.has(k) ? `${C[x - 1]}, ${C[x % 5]}` : C[x - 1])).join(' '), { q });
    for (let k = 0; k < n; k++) assert.ok(!r.key[k + 1] || (!two.has(k) && r.key[k + 1] === String(a[k])) || (n + two.size === q), JSON.stringify([n, q, [...two], k, r]));
  }
});
t('수학: 빗금으로 하나씩 나눈 정답', () => {
  const short = [16, 17, 18, 19, 20, 21, 22, 29, 30];
  for (let i = 0; i < 200; i++) { const a = [...Array(30)].map((_, k) => (short.includes(k + 1) ? 6 + rnd(120) : 1 + rnd(5))); assert.equal(vals(parseKey(a.join('/'), { q: 30, short })), a.join(',')); }
});
t('문제지 전체나 비정상적으로 긴 숫자는 분석하지 않고, 200문항 정답표는 읽음', () => {
  for (const text of ['1'.repeat(100000), '1 '.repeat(100000), '1/3 '.repeat(100000), '1'.repeat(1025)]) {
    const r = parseKey(text, { q: 45 }); assert.deepEqual(r.key, {}); assert.deepEqual(r.pts, {}); assert.match(r.why, /너무 깁니다/);
  }
  const rows = Array.from({ length: 200 }, (_, i) => `${i+1}\t${i%5+1}\t2`).join('\n');
  const r = parseKey(rows, { q: 200 }); assert.equal(Object.keys(r.key).length, 200); assert.equal(r.key[200], '5'); assert.equal(r.pts[200], 2);
});
t('4자리 단답은 입력으로 인정하지 않음', () => {
  const r = parseKey('1 1234 2', { q: 3, short: [2] }); assert.equal(r.key[1],'1'); assert.equal(r.key[2],''); assert.equal(r.key[3],'2'); assert.deepEqual(r.over,[2]);
});
t('단답형이 섞인 두 수학 배열: 가로·세로·범위와 붙여 쓴 객관식', () => {
  for (const short of [[16,17,18,19,20,21,22,29,30],[22,23,24,25,26,27,28,29,30]]) {
    for (let i=0;i<300;i++) {
      const a=Array.from({length:30},(_,k)=>String(short.includes(k+1)?rnd(1000):rnd(5)+1));
      const groups=[]; for(let k=0;k<a.length;k+=5) groups.push([k+1,a.slice(k,k+5)]);
      const compact=[];let run='';for(let k=0;k<a.length;k++){if(short.includes(k+1)){if(run)compact.push(run);run='';compact.push(a[k]);}else run+=a[k];}if(run)compact.push(run);
      for(const text of [a.join(' '),compact.join(' '),a.map((v,k)=>`${k+1} ${v} 3`).join('\n'),
        groups.map(([k,v])=>`문항 ${v.map((_,j)=>k+j).join(' ')}\n정답 ${v.join(' ')}`).join('\n'),
        groups.map(([k,v])=>`${k}~${k+v.length-1} ${v.join(' ')}`).join('\n')]) assert.equal(vals(parseKey(text,{q:30,short})),a.join(','),text);
    }
  }
});
t('단답형에 붙어 있는 답을 객관식처럼 쪼개 잘못 채우지 않음', () => {
  const spec = { q:6, short:[4,5,6] };
  for (const text of ['1~3 123\n4~6 123','문항 1 2 3\n정답 123\n문항 4 5 6\n정답 123','12312345']) assert.deepEqual(parseKey(text,spec).key,{},text);
  assert.deepEqual(parseKey('123123',spec).key,{1:'1',2:'2',3:'3',4:'123'});
  assert.equal(vals(parseKey('１２３ １２３ ４５ ６',spec)), '1,2,3,123,45,6');
});
t('200문항 가로 표와 명시된 내신 소수 배점', () => {
  const a=Array.from({length:200},(_,i)=>String(i%5+1));
  assert.equal(vals(parseKey(`문항 ${a.map((_,i)=>i+1).join(' ')}\n정답 ${a.join(' ')}`,{q:200})),a.join(','));
  const r = parseKey('문항번호 정답 배점\n1 1 12.25\n2 2 0\n3 3 17.75\n4 4 35\n5 5 35',{q:5});
  assert.deepEqual(r.pts,{1:12.25,2:0,3:17.75,4:35,5:35});
  assert.equal(vals(r),'1,2,3,4,5');
});
t('배점이 정답보다 앞에 있는 표를 거꾸로 읽지 않음', () => {
  for (const mark of [k => k % 5 + 1, k => C[k % 5]]) for (const row of [k => `${k + 1}\t${k % 2 + 2}\t${mark(k)}`, k => `${k + 1}번(${k % 2 + 2}점) ${mark(k)}`]) {
    const body = [...Array(20)].map((_, k) => row(k)).join('\n');
    for (const head of body.includes('점)') ? [''] : ['번호 배점 정답\n', '문항번호\t배점\t정답\n']) {
      const r = parseKey(head + body, { q: 20 });
      assert.equal(vals(r), want(20), head + body); assert.equal(r.pts[1], 2); assert.equal(r.pts[2], 3);
    }
  }
  const r = parseKey('배점, 정답\n번호 정답 배점\n' + rows(20), { q: 20 }); assert.equal(vals(r), want(20)); assert.equal(r.pts[4], 2);
});
t('번호 없이 정답·배점 두 칸만 복사하면 배점을 답으로 채우지 않음', () => {
  for (const mark of [k => k % 5 + 1, k => C[k % 5]]) for (const head of ['', '정답\t배점\n']) {
    const r = parseKey(head + [...Array(20)].map((_, k) => `${mark(k)}\t2`).join('\n'), { q: 20 });
    assert.equal(vals(r), ''); assert.match(keyNote(r, 20), /채우지 않았습니다/);
  }
});
// 아래는 실제 입력에서 답이 밀리던 모양들이에요. flat: 휴대폰 자판의 붙여넣기는 줄바꿈이 띄어쓰기로 바뀌어 한 줄로 들어와요
const flat = x => x.replace(/\s+/g, ' ').trim(), A = k => (k * 7 + 2) % 5 + 1;
const right = n => [...Array(n)].map((_, k) => A(k)).join(',');
t('배점이 앞에 있는 표를 한 줄로 붙이거나 머리글 없이 복사해도 배점이 답이 되지 않음', () => {
  const body = f => [...Array(20)].map((_, k) => `${k + 1}\t${k % 2 + 2}\t${f(A(k))}`).join('\n');
  for (const text of [flat('번호\t배점\t정답\n' + body(x => x)), flat('국어 번호 배점 정답\n' + body(x => x)), body(x => x), flat(body(x => x)), body(x => C[x - 1]), flat(body(x => C[x - 1]))]) {
    const r = parseKey(text, { q: 20, max: 50 }); assert.equal(vals(r), right(20), text); assert.equal(r.pts[1], 2); assert.equal(r.pts[2], 3);
  }
  const r = parseKey([...Array(20)].map((_, k) => `${k + 1}\t${A(k)}\t${k % 2 + 2}`).join('\n'), { q: 20, max: 50 }); // 번호 정답 배점은 그대로
  assert.equal(vals(r), right(20)); assert.equal(r.pts[2], 3);
});
t('"1-3" 줄은 제목이 아니라 1번 답, "1-10" 다음에 "11-20"이 오면 범위', () => {
  for (const n of [6, 20, 45]) for (const sep of ['-', ' - ', '번-', '.']) assert.equal(vals(parseKey([...Array(n)].map((_, k) => `${k + 1}${sep}${A(k)}`).join('\n'), { q: n })), right(n), sep);
  const half = a => [...Array(10)].map((_, k) => A(k + a)).join(' ');
  for (const sep of ['-', '~']) for (const text of [`1${sep}10\n${half(0)}\n11${sep}20\n${half(10)}`, `1${sep}20번 정답 ${half(0)} ${half(10)}`, `1${sep}20번 정답\n${half(0)}\n${half(10)}`]) assert.equal(vals(parseKey(text, { q: 20 })), right(20), text);
  assert.equal(vals(parseKey('1-5번 정답\n13524', { q: 45 })), '1,3,5,2,4');
});
t('단답형도 "16.120"처럼 점으로 붙여 적으면 번호와 답으로 읽음', () => {
  for (const short of [math.short, [22, 23, 24, 25, 26, 27, 28, 29, 30]]) {
    const a = [...Array(30)].map((_, k) => (short.includes(k + 1) ? k * 4 : A(k)));
    assert.equal(vals(parseKey(a.map((x, k) => `${k + 1}.${short.includes(k + 1) ? x : C[x - 1]}`).join(' '), { q: 30, short })), a.join(','));
  }
});
t('마침표·세미콜론·모점으로 나눈 한 줄 정답', () => { for (const sep of ['.', ';', '、']) assert.equal(vals(parseKey([3, 1, 5, 2, 4, 1, 3].join(sep), { q: 7 })), '3,1,5,2,4,1,3', sep); });
t('번호·배점·다른 시험 답이 섞여 두 배 이상이면 밀려서 채우지 않음', () => {
  const pair = [...Array(20)].map((_, k) => `${A(k)} ${k % 2 + 2}`).join(' '), row = [...Array(20)].map((_, k) => A(k)).join(' ');
  for (const text of [pair, `홀수형 ${row}\n짝수형 ${row}`, [...Array(20)].map((_, k) => (k === 6 ? '7 모두 정답' : `${k + 1} ${A(k)}`)).join(' ')]) {
    const r = parseKey(text, { q: 20, max: 50 }); assert.equal(vals(r), '', text); assert.match(keyNote(r, 20), /채우지 않았습니다/);
  }
  assert.equal(parseKey('13524 13', { q: 5 }).extra, 2); // 조금 넘친 것은 전처럼 앞에서부터 읽고 알려요
});
const { bindBulk } = await import('../public/js/exam/score-input.js');
t('실전 정답·내 답 입력 시 부분 정답은 기존의 다른 칸과 배점을 보존하고 잘못된 표는 거부', () => {
  for (const includePoints of [true, false]) {
    const input = { value: '' }, target = { 2: '4', 3: '2' }, pts = { 2: 3, 4: 2 }, noop = () => {};
    let warning;
    bindBulk({ input, target, pts, includePoints, spec: kor, msg: {}, draw: noop, remember: noop, setWarning: s => warning = s });
    const paste = text => { input.onfocus(); input.value = text; input.oninput({ inputType: 'insertFromPaste' }); };
    paste('1:3 4:5');
    assert.deepEqual(target, { 1: '3', 2: '4', 3: '2', 4: '5' });
    paste('1:5 1:2');
    assert.match(warning, /채우지 않았습니다/);
    assert.deepEqual(target, { 1: '3', 2: '4', 3: '2', 4: '5' });
    assert.deepEqual(pts, { 2: 3, 4: 2 });
  }
});
t('붙여 넣은 뒤 표에서 고친 답은 상자에 더 적어도 그대로이고, 다시 붙여 넣으면 새 표를 따름', () => {
  const input = { value: '' }, msg = {}, target = {}, pts = {}, noop = () => {};
  const type = (v, inputType = 'insertText') => { input.value = v; input.oninput({ inputType }); };
  const reset = bindBulk({ input, target, pts, includePoints: true, spec: { q: 5 }, msg, draw: noop, remember: noop });
  input.onfocus(); type('1352', 'insertFromPaste'); assert.deepEqual(target, { 1: '1', 2: '3', 3: '5', 4: '2' });
  target[2] = '4'; input.onfocus(); type('13524'); assert.equal(target[2], '4', '직접 고친 2번이 옛 답으로 돌아감'); assert.equal(target[5], '4');
  type('12524'); assert.equal(target[2], '2'); // 상자에서 그 문항을 고치면 상자를 따라요
  target[2] = '4'; input.onfocus(); type('13524', 'insertFromPaste'); assert.equal(target[2], '3');
  reset(); assert.equal(input.value, '');
});
t('5개마다 시작 번호를 적은 정답은 한 줄로 붙어도 번호가 답으로 밀리지 않음', () => {
  const a5 = n => [...Array(n)].map((_, i) => '13524'[i % 5]), rows = a => a.reduce((o, v, i) => (i % 5 ? o[o.length - 1].push(v) : o.push([v]), o), []);
  for (const q of [20, 25, 45]) for (const j of ['', ' ', ', ']) for (const n of ['', '.', '번']) for (const br of [' ', '\n', ' / '])
    assert.equal(vals(parseKey(rows(a5(q)).map((r, i) => `${i * 5 + 1}${n} ${r.join(j)}`).join(br), { q, max: 50 })), a5(q).join(','), `${q} ${j} ${n} ${br}`);
  // 우연히 "번호 정답 배점" 세 칸으로도 말이 되는 답
  const tricky = [...'12343', ...'23142', ...'14253', ...'25134'];
  assert.equal(vals(parseKey(rows(tricky).map((r, i) => `${i * 5 + 1} ${r.join(' ')}`).join(' '), { q: 20, max: 50 })), tricky.join(','));
  const m = [...'135241352413524', 12, 3, 240, 5, 18, 40, 7, ...'352413', 28, 110].map(String);
  assert.equal(vals(parseKey(rows(m).map((r, i) => `${i * 5 + 1}. ${r.join(' ')}`).join(' '), math)), m.join(','));
  assert.equal(vals(parseKey('1. 13524 6. 13524 11. 13524 16. 12 3 240 5 18 21. 40 7 352 26. 413 28 110', math)), m.join(','));
});
t('묶음을 나눈 줄표·마침표는 빈 문항으로 세지 않고, 모르는 문항의 -는 그대로 비움', () => {
  assert.equal(vals(parseKey('13524-13524-13524-13524', { q: 20 })), [...'13524135241352413524'].join(','));
  assert.equal(vals(parseKey('1.3.5.2.4\n1.3.5.2.4', { q: 10 })), [...'1352413524'].join(','));
  assert.equal(vals(parseKey('13524-13524-13524-12-3-240-5-18-40-7-352413-28-110', math)), [...'135241352413524', 12, 3, 240, 5, 18, 40, 7, ...'352413', 28, 110].join(','));
  assert.equal(vals(parseKey('1352- 13-24', { q: 10 })), '1,3,5,2,,1,3,,2,4');
  assert.equal(parseKey('13524 1-3524 13524 135241', { q: 20 }).extra, 2); // 빈 문항이 섞인 채 넘치면 예전처럼 알려요
});
t('머리글이 칸마다 한 줄씩 복사된 "번호 배점 정답" 표', () => {
  const r = parseKey('문항번호\n배점\n정답\n' + [...Array(20)].map((_, i) => `${i + 1}\n${i % 2 ? 3 : 2}\n${'13524'[i % 5]}`).join('\n'), { q: 20, max: 50 });
  assert.equal(r.key[2], '3'); assert.equal(r.key[3], '5'); assert.equal(r.pts[2], 3);
});
t('상자를 비우고 다른 시험의 정답을 새로 치면 앞에서 고친 칸이 남지 않음', () => {
  const input = { value: '' }, target = {}, noop = () => {}, type = v => { input.value = v; input.oninput({ inputType: 'insertText' }); };
  bindBulk({ input, target, pts: {}, includePoints: true, spec: { q: 5 }, msg: {}, draw: noop, remember: noop });
  input.onfocus(); type('13524'); target[2] = '4'; input.onfocus(); type(''); assert.equal(target[2], '4');
  type('23145'); assert.deepEqual(target, { 1: '2', 2: '3', 3: '1', 4: '4', 5: '5' });
});
t('채점 재개: 원래 분석값을 복구해 정답과 배점의 수동 교정을 유지', () => {
  const input = { value: '1 1 2 2 3 3' }, target = {1:'1',2:'4'}, pts = {1:2,2:4}, noop = () => {};
  // 구형 입력이 평탄화된 문자열을 다시 해석하기 전에 원래 분석 결과를 우선합니다.
  const restoredSeen = {key:{1:'1',2:'3'},pts:{1:2,2:3}};
  const reset = bindBulk({input,target,pts,includePoints:true,spec:{q:3},msg:{},draw:noop,remember:noop,restoredSeen});
  assert.deepEqual(reset.snapshot(),restoredSeen);
  input.onfocus();
  input.value = '1 1 2\n2 3 3\n3 5 2';
  input.oninput({inputType:'insertText'});
  assert.equal(target[2],'4'); assert.equal(pts[2],4);
  assert.equal(target[3],'5'); assert.equal(pts[3],2);
  input.oninput({inputType:'insertFromPaste'}); assert.equal(target[2],'3'); assert.equal(pts[2],3);
});
console.log('ANSWERKEY OK');

t('같은 만점인 두 열 또는 합계 불일치로 순서를 모르는 2028 한국사 표는 자동 채우지 않음',()=>{
  const answers=[2,1,1,3,4,1,1,1,5,2,2,2,2,3,2,5,2,3,5,3],points=answers.map((_,i)=>i%2+2),spec={q:20,max:50};
  assert.equal(answers.reduce((n,x)=>n+x,0),50);
  const body=(reverse=false,circle=false)=>answers.map((a,i)=>[i+1,...(reverse?[points[i],circle?C[a-1]:a]:[circle?C[a-1]:a,points[i]])].join('\t')).join('\n');
  for(const text of [body(),body(true),flat(body()),flat(body(true))]){
    const r=parseKey(text,spec);assert.deepEqual(r.key,{});assert.deepEqual(r.pts,{});assert.match(keyNote(r,20),/열 순서를 구분할 수 없어.*머리글/);
  }
  for(const [header,reverse] of [['번호 정답 배점',false],['번호 배점 정답',true]]){
    for(const text of [header+'\n'+body(reverse),flat(header+'\n'+body(reverse)),body(reverse,true)]){
      const r=parseKey(text,spec);assert.equal(vals(r),answers.join(','));assert.deepEqual(Object.values(r.pts),points);
    }
  }
  const same=answers.map((_,i)=>[i+1,points[i],points[i]].join(' ')).join('\n');
  assert.equal(vals(parseKey(same,spec)),points.join(','));
  const neither=answers.map((_,i)=>[i+1,2,3].join(' ')).join('\n');
  assert.match(parseKey(neither,spec).why,/열 순서/);
  // A rejected ambiguity warns and preserves unrelated manually entered cells.
  const input={value:''},target={1:'4'},pts={1:3},msg={},noop=()=>{};let warning;
  bindBulk({input,target,pts,spec,includePoints:true,msg,draw:noop,remember:noop,setWarning:x=>warning=x});
  input.onfocus();input.value=flat(body(true));input.oninput({inputType:'insertFromPaste'});
  assert.deepEqual(target,{1:'4'});assert.deepEqual(pts,{1:3});assert.match(warning,/열 순서/);
});

t('번호 있는 답안표의 빈 수학 단답형 셀은 다음 문항 번호가 아닌 미응답으로 남음',()=>{
  const a=[5,2,5,2,4,1,4,2,5,4,4,2,1,5,3,2,4,4,1,4,2,979,805,'','',137,211,805,479,825];
  const spec={q:30,max:100,short:[22,23,24,25,26,27,28,29,30]};
  const text='문항번호 정답\n'+a.map((v,i)=>[i+1,v].join('\t')).join('\n');
  const r=parseKey(text,spec);assert.equal(vals(r),a.join(','));assert.equal(r.key[24],'');assert.equal(r.key[25],'');assert.equal(r.key[26],'137');
  for(const header of ['번호 정답 배점','번호 배점 정답']){
    const first=header.indexOf('배점')<header.indexOf('정답'),p=a.map((_,i)=>i<10?3:3.5);
    const txt=header+'\n'+a.map((v,i)=>[i+1,...(first?[p[i],v]:[v,p[i]])].join('\t')).join('\n');
    const v=parseKey(txt,spec);assert.equal(vals(v),a.join(','));assert.deepEqual(Object.values(v.pts),p);
    const bad=header+'\n'+a.map((v,i)=>[i+1,...(first?[i===8?'':p[i],v]:[v,i===8?'':p[i]])].join('\t')).join('\n');
    assert.match(parseKey(bad,spec).why,/빈 칸이나 배점/);
  }
  const input={value:''},target={},pts={},msg={},noop=()=>{};let warning='';
  bindBulk({input,target,pts,spec,includePoints:false,msg,draw:noop,remember:noop,setWarning:x=>warning=x});
  input.onfocus();input.onpaste({clipboardData:{getData:()=>text},preventDefault(){}});
  assert.equal(target[24],'');assert.equal(target[25],'');assert.equal(target[26],'137');assert.match(msg.textContent,/28문항 입력 · 미응답 2칸/);assert.equal(warning,'');
  // A short list counts every unfilled question, not just parsed blank tokens.
  input.onfocus();input.value='12345';input.oninput({inputType:'insertFromPaste'});
  assert.match(msg.textContent,/5문항 입력 · 미응답 25칸/);
});
