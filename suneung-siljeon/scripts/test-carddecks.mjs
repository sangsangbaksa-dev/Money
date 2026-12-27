// 덱 표시와 이름 변경은 저장하지 않은 원본으로 검사합니다.
import assert from 'node:assert/strict';
import { deckChange, namedDecks } from '../public/js/domain/carddecks.js';

const t = (name, run) => { run(); console.log('  ok  ', name); };
const a = { id: 'a', name: '영어', extra: '기존 자료' };
const b = { id: 'b', name: '현대 문학' };
const original = { decks: [a, b], cards: [{ id: 'c', deck: 'a', front: ' 질문 ', back: '답\r\n' }] };
const reject = (...args) => {
  const result = deckChange(...args);
  assert.ok(result.error); assert.ok(!result.data && !result.deck);
};

t('새 덱은 카드 배열만 들어 있던 백업도 유지', () => {
  assert.deepEqual(deckChange(null, ' 국어 ', 'n').data, { decks: [{ id: 'n', name: '국어' }], cards: [] });
  const legacy = [{ deck: 'a', front: '앞면', back: '뒷면' }];
  const { data } = deckChange(legacy, '수학', 'n');
  assert.deepEqual(data, { decks: [{ id: 'n', name: '수학' }], cards: legacy });
  reject(legacy, '수학', 'a');
});

t('동명·예약명·빈 이름은 화면에서만 구별', () => {
  const names = ['영어', ' 영어 ', '1 · 영어', '영어'.normalize('NFD'), '전체', '기본', '', ' ', '현대 문학'];
  const decks = names.map((name, id) => ({ name, id: String(id) }));
  const labels = namedDecks(decks);
  assert.deepEqual(decks.map(d => d.name), names);
  assert.deepEqual(labels.map(d => d.id), decks.map(d => d.id));
  assert.equal(new Set([...labels.map(d => d.name), '전체', '기본', '']).size, names.length + 3);
  assert.equal(labels.at(-1).name, names.at(-1));
  assert.deepEqual(namedDecks(decks), labels);
  const { data } = deckChange({ decks, cards: [] }, '독해', '1', decks[1]);
  assert.deepEqual(data.decks, decks.map((d, i) => i === 1 ? { ...d, name: '독해' } : d));
});

t('앞뒤 공백·한글 조합·빈 이름·겹치는 이름과 20자 제한', () => {
  for (const name of [' ', '\u200b\u2060', ' 전체 ', '기본', '영어', '영어'.normalize('NFD'), '현대  문학', '영\u200b어', '가'.repeat(21)]) {
    reject(original, name, 'n');
  }
  reject(original, '현대 문학', 'a', a);
  const twenty = '한'.normalize('NFD').repeat(19) + '📖';
  assert.equal(deckChange(original, twenty, 'a', a).deck.name, twenty.normalize('NFC'));
  reject(original, twenty + '가', 'a', a);
});

t('보이지 않는 문자만 넣거나 자모 사이에 끼워 넣은 동명 덱은 차단', () => {
  const decomposed = '영어'.normalize('NFD');
  for (const ch of ['\u00ad', '\u034f', '\u061c', '\u200b', '\u2061', '\u2066', '\ufe0f']) {
    reject(original, ch, 'n');
    reject(original, '영' + ch + '어', 'n');
    reject(original, decomposed[0] + ch + decomposed.slice(1), 'n');
    const labels = namedDecks([a, { id: 'n', name: '영' + ch + '어' }]);
    assert.ok(labels.every(d => d.name.includes(' · ')));
  }
  const { data } = deckChange(original, 'CO', 'm');
  assert.equal(deckChange(data, 'Co', 'n').deck.name, 'Co');
  const name = '어휘 \u{1f4d6}\ufe0f';
  assert.equal(deckChange(original, name, 'n').deck.name, name);
});

t('최신 2천 장과 모르는 필드는 그대로, 숫자 ID도 유지', () => {
  const before = { id: 12, name: '역사', ref: { chapter: 2 } };
  const current = { decks: [a, before, null, { old: true }], extra: { language: 'ko' }, cards: Array.from({ length: 2000 }, (_, i) => ({
    id: 'x' + i, deck: i % 2 ? 12 : 'a', front: '  앞면 ', back: '\n뒤\r\n', reps: i, due: i % 3 ? '2027-01-01' : '', score: [1, 0],
  })) };
  const untouched = structuredClone(current), expected = structuredClone(current);
  expected.decks[1].name = '한국사';
  const { data, deck } = deckChange(current, '한국사', '12', { ...before, id: '12' });
  assert.deepEqual(current, untouched);
  assert.deepEqual(data, expected);
  assert.deepEqual(deck, { ...expected.decks[1], id: '12' });
});

t('동시 수정·삭제·모호한 ID·형식 오류와 50개 제한', () => {
  for (const decks of [[b], [a, a], [{ ...a, name: '듣기' }], [{ ...a, extra: 1 }]]) {
    reject({ ...original, decks }, '어법', 'a', a);
  }
  reject(original, '새 이름', 'a');
  reject(original, '새 이름', '');
  reject({ decks: '이전 형식' }, '새 이름', 'n');
  reject('이전 형식', '새 이름', 'n');
  const full = { decks: Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: '단원 ' + i })), cards: [] };
  reject(full, '빈칸', 'n');
  assert.equal(deckChange(full, '빈칸', '0', full.decks[0]).data.decks.length, 50);
});
console.log('CARDDECKS OK');
