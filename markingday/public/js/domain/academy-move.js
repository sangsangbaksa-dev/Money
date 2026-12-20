// 명단 복사에서 넣을 학생 고르기 (화면 없이 계산만 해서 테스트할 수 있어요). 화면은 academy-move.js
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();

// picked: 고른 학생(name·grade·parent_contact), target: 옮길 반의 지금 명단
// 띄어쓰기만 다른 이름도 같은 이름으로 봐요. 그 반에 이미 있거나 고른 것끼리 겹치면 빼고 센 수를 돌려줘요
// list는 lib/academy.js addStudents가 받는 모양({ name, grade, contact })이에요
export function moveList(picked, target) {
  const have = new Set((target || []).map(s => norm(s.name))), list = [];
  let skipped = 0;
  for (const s of picked || []) {
    const k = norm(s?.name);
    if (!k) continue;
    if (have.has(k)) { skipped++; continue; }
    have.add(k);
    list.push({ name: String(s.name).trim(), grade: s.grade || '', contact: s.parent_contact || '' });
  }
  return { list, skipped };
}
