// 소개 화면용 자체 예시입니다. 실제 오답노트나 복습 일정은 읽거나 바꾸지 않습니다.
const original = {
  name: '원문', terms: '3, 7, 11, …', prompt: '등차수열의 다섯째 항은?',
  choices: [15, 19, 23], answer: 19,
  hints: { 15: '15는 넷째 항입니다.', 23: '23은 여섯째 항입니다.' },
  formula: '3 + 4 × 4 = 19', solution: '4를 네 번 더합니다.',
};
const variant = {
  name: '변형', terms: '23, 20, 17, …', prompt: '등차수열의 여섯째 항은?',
  choices: [8, 11, 14], answer: 8,
  hints: { 11: '11은 다섯째 항입니다.', 14: '14는 넷째 항입니다.' },
  formula: '23 − 3 × 5 = 8', solution: '3을 다섯 번 뺍니다.',
};

let nextId = 0;

export function mountRetryDemo(root) {
  if (!root || root.classList.contains('retry-demo')) return;
  const id = 'retry-demo-' + ++nextId;
  const misses = new Map();

  function make(tag, className, text = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }
  function button(text, action, style = 'retry-button') {
    const el = make('button', style, text);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  }

  const top = make('div', 'retry-top');
  const title = make('span', 'retry-title');
  const body = make('div', 'retry-body');
  const actions = make('div', 'retry-actions');
  title.id = id + '-title';
  body.id = id + '-body';
  root.classList.remove('review-days');
  root.classList.add('retry-demo');
  root.removeAttribute('aria-hidden');
  root.tabIndex = -1;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-labelledby', title.id);
  root.setAttribute('aria-describedby', body.id);
  root.replaceChildren(top, body, actions);

  function render(state, label, content, controls, extra, focus = true) {
    root.dataset.retry = state;
    title.textContent = label;
    top.replaceChildren(title);
    if (extra) top.append(extra);
    body.replaceChildren(...content);
    actions.replaceChildren(...controls);
    // 바뀐 문제나 피드백을 먼저 읽고 다음 탭에서 새 버튼으로 이동합니다.
    if (focus) root.focus();
  }

  function restart() {
    misses.clear();
    ask(original);
  }

  function ask(item, focus = true) {
    const count = misses.get(item) || 0;
    const label = count ? item.name + ' 오답 ' + count + '회'
      : item === original ? '원문 예시 · 저장 안 함' : '변형 예시';
    const choices = item.choices.map(n => button(String(n), () => answer(item, n)));
    const extra = item === variant ? button('원문으로', () => ask(original), 'retry-link')
      : count ? button('다시 시작', restart, 'retry-link') : null;
    render('question', label, [make('b', 'retry-terms', item.terms), item.prompt], choices, extra, focus);
  }

  function solution(item) {
    return [make('b', 'retry-terms', item.formula), item.solution];
  }

  function answer(item, n) {
    if (n !== item.answer) {
      const count = (misses.get(item) || 0) + 1;
      misses.set(item, count);
      const hint = make('span', 'retry-hint');
      const clue = () => [make('b', 'retry-terms', item.terms), item.hints[n]];
      hint.append(...clue());
      hint.setAttribute('role', 'status');
      const explain = button('풀이 보기', () => {
        const open = explain.getAttribute('aria-expanded') !== 'true';
        hint.replaceChildren(...(open ? solution(item) : clue()));
        explain.textContent = open ? '풀이 접기' : '풀이 보기';
        explain.setAttribute('aria-expanded', String(open));
      }, 'retry-link');
      explain.setAttribute('aria-controls', body.id);
      explain.setAttribute('aria-expanded', 'false');
      render('wrong', item.name + ' 오답 ' + count + '회', [hint], [
        button('다시 풀기', () => ask(item), 'retry-button retry-primary'),
        item === original ? button('변형 풀기', () => ask(variant)) : button('원문 풀기', () => ask(original)),
      ], explain);
      return;
    }
    if (item === variant) {
      render('return', '변형 정답', [make('b', 'retry-terms', item.formula), '원문이 남았습니다.'], [
        button('원문 다시 풀기', () => ask(original), 'retry-button retry-primary'),
      ]);
      return;
    }
    const app = make('a', 'retry-button retry-primary', '내 문제로 연습');
    app.href = './#workbook';
    app.setAttribute('data-app', '');
    // 정답을 두 번 눌러도 두 번째 클릭이 새 링크로 전달되어 앱이 열리지 않게 합니다.
    app.addEventListener('click', event => {
      if (event.detail <= 1) return;
      event.preventDefault();
      event.stopPropagation();
    });
    render('solved', '원문 해결', solution(item), [app], button('다시 시작', restart, 'retry-link'));
  }

  ask(original, false);
}
