import { cardSearchKey } from './cardquiz.js';

// 한쪽만 고칠 때 반대쪽에 있던 긴 글, 공백과 줄바꿈은 원문 그대로 둡니다.
const fields = [['front', '앞면', 200], ['back', '뒷면', 400]];
export function cardTextError(values, initial = null) {
  for (const [field, label, limit] of fields) {
    if (initial && values[field] === initial[field]) continue;
    const text = values[field].trim();
    if (text.length > limit) return { field, error: label + '은 ' + limit + '자까지 저장할 수 있습니다.' };
    if (!cardSearchKey(text)) return { field, error: label + '을 적어 주세요.' };
  }
  return null;
}

const conflict = { error: '카드가 변경되었습니다. 작성한 내용을 복사한 뒤 다시 확인해 주세요.' };
const isRow = value => !!value && typeof value === 'object' && !Array.isArray(value);

// ID가 없는 옛 카드는 순서로만 구분합니다. 목록이 바뀌면 같은 자리에 온 다른 카드를 고치지 않습니다.
export function cardEditSource(raw, id) {
  if (!/^i\d+$/.test(id)) return;
  const rows = Array.isArray(raw) ? raw : raw?.cards;
  const row = Array.isArray(rows) && rows.filter(isRow)[Number(id.slice(1))];
  if (row && (row.id == null || row.id === '')) return JSON.stringify(rows);
}

// cards는 같은 raw에서 화면용으로 읽은 목록입니다. 구형 백업의 배열과 숫자 ID도 유지합니다.
export function applyCardEdit(raw, cards, edit, values) {
  const rows = Array.isArray(raw) ? raw : raw?.cards;
  if (!Array.isArray(rows) || !edit?.initial || edit.cards?.length !== 1) return conflict;
  const at = cards.findIndex(c => c.id === edit.id), current = cards[at];
  if (!current || cards.some((c, i) => i !== at && c.id === edit.id)) return conflict;
  const original = edit.cards[0], positions = [];
  rows.forEach((row, index) => { if (isRow(row)) positions.push(index); });
  const index = positions[at], row = rows[index];
  if (!row || positions.length !== cards.length) return conflict;
  const id = row.id == null || row.id === '' ? 'i' + at : String(row.id);
  if (id !== edit.id || original.id !== id || edit.source !== cardEditSource(raw, id)) return conflict;
  for (const k of ['front', 'back', 'deck']) {
    if (current[k] !== original[k] || current[k] !== String(row[k] ?? '')) return conflict;
  }
  const error = cardTextError(values, edit.initial);
  if (error) return error;
  const changes = {};
  for (const k of ['front', 'back', 'deck']) {
    if (values[k] === edit.initial[k]) continue;
    const next = k === 'deck' ? values[k] : values[k].trim();
    if (current[k] !== next) changes[k] = next;
  }
  if (!Object.keys(changes).length) return { unchanged: true };
  const updated = rows.slice();
  updated[index] = { ...row, ...changes };
  return { data: Array.isArray(raw) ? updated : { ...raw, cards: updated } };
}
