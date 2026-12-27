// 3차 레인 19: 오프라인일 때 스터디방 오류 문구, 공유 카드가 캔버스·이미지 실패에서 null로 끝나는지. node suneung-siljeon/scripts/test-r3-19.mjs
import assert from 'node:assert/strict';
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location ??= { search: '', hash: '', href: 'http://localhost/' };
const setNav = v => Object.defineProperty(globalThis, 'navigator', { value: v, configurable: true, writable: true });
const R = await import('../public/js/lib/room.js');

// 오프라인: fetch 실패·모듈 못 받음은 연결 확인 안내로
setNav({ onLine: false });
for (const m of ['TypeError: Failed to fetch', 'Failed to fetch dynamically imported module: https://esm.sh/x', 'network']) {
  const got = R.why(new Error(m));
  assert.ok(got.includes('인터넷에 연결되어 있지 않습니다'), `${m} → ${got}`);
  assert.ok(got.endsWith('.'));
}
// 서버가 준 뜻이 분명한 오류는 오프라인 판정보다 먼저
assert.ok(R.why(new Error('invalid code')).includes('코드가 맞지 않습니다'));
// 온라인·판정 불가면 예전 문구 그대로
setNav({ onLine: true });
assert.ok(R.why(new Error('Failed to fetch')).includes('연결이 불안정'));
setNav({});
assert.ok(R.why(new Error('Failed to fetch')).includes('연결이 불안정'));

// 공유 카드: 캔버스 컨텍스트 없음 → null, toBlob이 null → null, toBlob 없음 → null
const { makeResultCard } = await import('../public/js/lib/sharecard.js');
const mk = cv => (globalThis.document = { createElement: () => cv, fonts: null, body: { append() {} } });
mk({ getContext: () => null, toBlob: f => f(null) });
assert.equal(await makeResultCard({ score: 90 }), null);
const ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
mk({ getContext: () => ctx, toBlob: f => f(null) });
assert.equal(await makeResultCard(null), null);
mk({ getContext: () => ctx });
assert.equal(await makeResultCard({ score: 'x', max: -1, total: 0, used: Infinity }), null);
// 소수 둘째 자리 점수도 결과 화면과 같은 숫자로 그려요
const drawn = [];
mk({ getContext: () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' ? s => drawn.push(s) : k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) }), toBlob: f => f(null) });
await makeResultCard({ score: 87.25, max: 100, right: 40, total: 45, used: 4500 });
assert.ok(drawn.includes('87.25') && drawn.includes('/ 100점') && drawn.includes('40 / 45문항'), JSON.stringify(drawn));
// Missing or impossible right counts never become zero or a clamped total.
for(const right of [undefined,true,3.5,46,-1]){
  drawn.length=0;await makeResultCard({score:95,max:100,right,total:45});assert.ok(drawn.includes('확인 필요')&&!drawn.some(x=>typeof x==='string'&&x.endsWith('/ 45문항')),JSON.stringify(drawn));
}
drawn.length=0;await makeResultCard({score:0,max:100,right:0,total:45});assert.ok(drawn.includes('0 / 45문항'));
console.log('test-r3-19 ok');
