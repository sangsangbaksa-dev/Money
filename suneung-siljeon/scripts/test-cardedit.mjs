// 카드 편집에서 바꾼 칸 이외의 값이 달라지지 않는지 확인합니다.
import assert from 'node:assert/strict';
import { applyCardEdit, cardEditSource, cardTextError } from '../public/js/domain/cardedit.js';

const t = (name, run) => { run(); console.log('  ok  ', name); };
const initial = { front: '질문', back: '설명', deck: '1' };
const view = { ...initial, id: '7' };
const edit = { id: '7', cards: [view], initial };
const stored = { ...view, deck: 1, id: 7, extra: '원본' };
const deck = { id: 1, name: '단원', color: '기존' };

t('앞면과 뒷면 한도, 줄 앞뒤 공백, 입력값이 잘리지 않는지 확인', () => {
  for (const [field, limit] of [['front', 200], ['back', 400]]) {
    for (const length of [limit - 1, limit, limit + 1]) {
      const value = '글'.repeat(length - 2) + '📘';
      const values = { ...initial, [field]: value };
      const validation = cardTextError(values);
      const result = applyCardEdit([stored], [view], edit, values);
      if (length <= limit) {
        assert.equal(validation, null);
        assert.equal(result.data[0][field], value);
      } else {
        assert.equal(validation.field, field);
        assert.ok(validation.error.includes(String(limit)));
        assert.deepEqual(result, validation);
        assert.equal(result.data, undefined);
      }
      assert.equal(values[field], value);
    }
    for (const blank of ['\n  \t', '\u200b', '\u00ad', '\ufe0f', '\u200b \u2066']) {
      const values = { ...initial, [field]: blank };
      assert.equal(cardTextError(values).field, field);
      assert.equal(applyCardEdit([stored], [view], edit, values).field, field);
    }
    for (const visible of ['**질문**', 'x**2 + y**2', '📘', '수학\u200b']) {
      const values = { ...initial, [field]: visible };
      assert.equal(cardTextError(values), null);
      assert.equal(applyCardEdit([stored], [view], edit, values).data[0][field], visible);
    }
  }
  const padded = { ...initial, front: '  질문\n  ' };
  assert.deepEqual(applyCardEdit([stored], [view], edit, padded), { unchanged: true });
});

t('덱만 옮기거나 한쪽만 수정하면 긴 글·첫 빈 줄·CRLF·단독 CR·기호 원문 보존', () => {
  const old = { ...stored, front: '\n' + '앞'.repeat(202) + '📘 ', back: '\r\n' + '뒷'.repeat(400) + '\r끝  ' };
  const displayed = { ...old, id: '7', deck: '1' };
  const values = { deck: '1', front: old.front, back: old.back.replace(/\r\n?/g, '\n') };
  const editing = { ...edit, cards: [displayed], initial: values };
  const raw = { cards: [null, old, 0], decks: [deck], saved: { n: 1 } };
  const untouched = structuredClone(raw);
  for (const change of [{ deck: '' }, { front: ' 질문 수정 ' }, { back: '식 x**2 + y**2' }]) {
    const result = applyCardEdit(raw, [displayed], editing, { ...values, ...change });
    const expected = structuredClone(raw);
    for (const [k, v] of Object.entries(change)) expected.cards[1][k] = v.trim();
    assert.deepEqual(result.data, expected);
    assert.deepEqual(raw, untouched);
  }
  assert.equal(cardTextError(values, values), null);
  assert.deepEqual(applyCardEdit(raw, [displayed], editing, values), { unchanged: true });
});

t('최신 순서·다른 탭의 복습 간격과 모르는 필드를 보존', () => {
  const others = Array.from({ length: 1999 }, (_, i) => ({ id: 'k' + i, back: '뒷면', memo: { i } }));
  const latest = { ...stored, due: '2027-01-19', ivl: 23, reps: 8 };
  const raw = { cards: [null, ...others, latest], decks: [deck], extra: { meta: 1 } };
  const expected = structuredClone(raw);
  expected.cards.at(-1).back = '수정한 답';
  const { data } = applyCardEdit(raw, [...others, { ...view, ivl: 23, reps: 8 }], edit, { ...initial, back: ' 수정한 답\n' });
  assert.deepEqual(data, expected);
  assert.equal(raw.cards.at(-1).back, stored.back);
  assert.equal(data.cards.at(-1).id, 7);
});

t('구형 배열은 배열로, 빠진 ID와 숫자 0은 원래 형식으로 유지', () => {
  for (const id of [0, '', null, undefined]) {
    const ui = { ...view, id: id === 0 ? '0' : 'i1' };
    const raw = [null, { id: 'x' }, false, [1], { ...stored, id }];
    const state = { ...edit, cards: [ui], id: ui.id, source: cardEditSource(raw, ui.id) };
    const { data } = applyCardEdit(raw, [{ id: 'x' }, ui], state, { ...initial, front: '고친 질문' });
    assert.deepEqual(data, [...raw.slice(0, -1), { ...stored, id, front: '고친 질문' }]);
  }
});

t('구형 임시 번호가 같아도 다른 카드에 덮어쓰지 않음', () => {
  const ui = { ...view, id: 'i0' }, values = { ...initial, back: '새 답' };
  for (const id of [null, '', undefined]) {
    const a = { ...stored, id, reps: 1 }, b = { ...a, reps: 5 };
    const raw = [null, a, b];
    const state = { ...edit, id: ui.id, cards: [ui], source: cardEditSource(raw, ui.id) };
    assert.equal(applyCardEdit(structuredClone(raw), [ui, { id: 'i1' }], state, values).data[1].back, '새 답');
    for (const rows of [[b], [a], [null, b, a], [{ ...a, id: 'i0' }]]) {
      const current = rows.filter(Boolean).map((item, i) => ({ ...ui, id: 'i' + i }));
      assert.ok(applyCardEdit({ cards: rows }, current, state, values).error);
    }
    const named = { ...a, id: 'i0' };
    const real = { ...state, source: cardEditSource([named], ui.id) };
    assert.ok(applyCardEdit([b], [ui], real, values).error);
    const changed = applyCardEdit([{ ...named, reps: 8 }], [ui], real, values);
    assert.deepEqual(changed.data, [{ ...named, reps: 8, back: '새 답' }]);
  }
});

t('다른 곳에서 변경·삭제된 카드와 중복 번호는 저장하지 않음', () => {
  const refuse = (raw, cards, state = edit) => {
    const result = applyCardEdit(raw, cards, state, { ...initial, back: '수정' });
    assert.ok(result.error && !result.data);
  };
  refuse(null, []);
  refuse([], []);
  refuse([stored, stored], [view, view]);
  refuse([stored], [view], { ...edit, cards: [view, view] });
  refuse([{ ...stored, id: 8 }], [view]);
  refuse([{}, stored], [view]);
  for (const k of ['front', 'back', 'deck']) {
    refuse([{ ...stored, [k]: '변경' }], [{ ...view, [k]: '변경' }]);
    refuse([{ ...stored, [k]: '변경' }], [view]);
  }
});
console.log('CARDEDIT OK');
