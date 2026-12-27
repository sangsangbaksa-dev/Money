const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);

// 이름이 같은 예전 덱도 ID나 원문을 바꾸지 않고 선택할 수 있게 합니다.
const reserved = new Set(['전체', '기본']);
const key = value => String(value ?? '').replace(/\p{Default_Ignorable_Code_Point}/gu, '').normalize('NFC').replace(/\s+/g, ' ').trim();

export function namedDecks(decks) {
  const count = new Map(), used = new Set(reserved);
  for (const { name } of decks) {
    const k = key(name);
    used.add(k); count.set(k, (count.get(k) || 0) + 1);
  }
  return decks.map((deck, index) => {
    const k = key(deck.name);
    if (k && !reserved.has(k) && count.get(k) === 1) return deck;
    const text = k ? deck.name.trim() : '이름 없음';
    let n = index + 1, name;
    do { name = n++ + ' · ' + text; } while (used.has(key(name)));
    used.add(key(name));
    return { ...deck, name };
  });
}

const conflict = { error: '덱이 변경되었습니다. 목록을 다시 확인해 주세요.' };
const normalize = d => ({ ...d, id: String(d.id), name: String(d.name ?? '') });

// 최신 저장본에서 이름 한 곳만 교체합니다. 구형 카드의 필드나 복습 기록은 보정하지 않습니다.
export function deckChange(raw, input, id, before = null) {
  const name = input.trim().normalize('NFC'), k = key(name);
  if (!k) return { error: '덱 이름을 적어 주세요.' };
  if ([...name].length > 20) return { error: '덱 이름은 20자까지 쓸 수 있습니다.' };
  if (reserved.has(k)) return { error: '‘전체’와 ‘기본’은 덱 이름으로 쓸 수 없습니다.' };
  const data = raw == null || Array.isArray(raw) ? { decks: [], cards: raw || [] } : raw;
  if (!isObj(data) || (data.decks != null && !Array.isArray(data.decks)) || !id) return conflict;
  const decks = data.decks || [], valid = decks.filter(d => isObj(d) && d.id != null);
  const matched = valid.filter(d => String(d.id) === id);
  if (before) {
    if (matched.length !== 1 || JSON.stringify(normalize(matched[0])) !== JSON.stringify(before)) return conflict;
  } else {
    if (matched.length || (Array.isArray(data.cards) && data.cards.some(c => isObj(c) && String(c.deck ?? '') === id))) return conflict;
    if (valid.length >= 50) return { error: '덱은 50개까지 만들 수 있습니다.' };
  }
  if (valid.some(d => d !== matched[0] && key(d.name) === k)) return { error: '같은 이름의 덱이 이미 있습니다.' };
  const changed = before ? { ...matched[0], name } : { id, name };
  const next = before ? decks.map(d => d === matched[0] ? changed : d) : [...decks, changed];
  return { data: { ...data, decks: next }, deck: normalize(changed) };
}
