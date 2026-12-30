import { SYSTEMS, validClock } from '../domain/data.js';

// 소개에서 고른 연습만 같은 탭에서 이어 줍니다. 임의의 URL이나 시험 시작 동작은 받지 않습니다.
const destinations = new Set(['setup', 'academy', 'ai', 'course', 'tools', 'plus', 'print', 'records', 'notes', 'workbook',
  'omrscan', 'cards', 'study', 'goals', 'exams', 'report']);
const groups = { day: '1~4교시', day5: '1~5교시', fourth: '4교시 연속' };
let next = '';

// 인쇄 페이지의 학년도는 한 과목에만 적용합니다. 단체 시간표와 일반 과목 링크는 기존 설정을 유지합니다.
function readPractice() {
  const p = new URLSearchParams(location.search), pick = p.get('practice'), many = Object.hasOwn(groups, pick);
  if (!many && !Object.hasOwn(SYSTEMS.y28.SUBJECTS, pick)) return null;
  const omr = p.get('omr'), start = p.get('start');
  const paper = !many && (omr === 'paper28' || omr === 'paper27');
  const sys = paper && omr === 'paper27' ? 'y27' : 'y28';
  const pdf = !many && omr === 'pdf';
  const clock = paper && sys === 'y28' && p.get('grade') === 'clock';
  return { pick, sys, many, paper, ...(pdf ? { pdf } : {}), ...(clock ? { clock } : {}), start: many && (start === 'now' || validClock(start)) ? start : null };
}

export function clockPractice() {
  const p = readPractice();
  return p?.clock ? p : null;
}

// 로그인 전에는 주소에서 검증한 한 과목의 공개 시간표만 표시합니다.
export function practiceSubject() {
  const p = readPractice();
  if (!p || p.many) return null;
  const { SUBJECTS, DAY } = SYSTEMS[p.sys], subject = SUBJECTS[p.pick];
  if (!subject) return null;
  const { start, end } = DAY.find(item => item.key === p.pick) || subject;
  return { ...p, subject, start, end };
}

export function practiceLabel() {
  const p = readPractice();
  if (!p) return '';
  const name = p.many ? groups[p.pick] : SYSTEMS[p.sys].SUBJECTS[p.pick].name;
  if (p.clock) return '2028 ' + name + ' 종이 시험 채점';
  return `${p.sys === 'y27' ? '2027' : '2028'} ${name}${p.paper ? ' 종이' : p.pdf ? ' PDF' : ''} 연습`;
}

// 로그인 전에 먼저 열린 설정이 주소를 소비했다면 원래 고른 값만 한 번 복원합니다.
const initial = typeof location !== 'undefined' && location.hash === '#setup' && readPractice();
export function restorePractice() {
  if (!initial || location.hash !== '#setup') return;
  const url = new URL(location.href);
  url.searchParams.set('practice', initial.pick);
  if (initial.start) url.searchParams.set('start', initial.start);
  if (initial.paper) url.searchParams.set('omr', initial.sys === 'y27' ? 'paper27' : 'paper28');
  if (initial.clock) url.searchParams.set('grade', 'clock');
  if (initial.pdf) url.searchParams.set('omr', 'pdf');
  history.replaceState(history.state, '', url);
}
export function takePractice() {
  const p = readPractice();
  if (!p) return null;
  const url = new URL(location.href);
  if (p.clock) url.searchParams.delete('grade');
  for (const key of ['start', 'omr', 'practice']) url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
  return p;
}

// 가입 중 안내 페이지를 다녀오거나 새로고침해도 이 방문의 목적과 계정 종류만 복원한다.
// 이름, 이메일, 답안이나 이동할 주소는 받지 않는다.
function accessHint() {
  try {
    const hint = location.hash === '#account' && history.state?.mdAccess;
    if (hint && (destinations.has(hint.view) || hint.view === 'home') &&
        (hint.kind === 'student' || hint.kind === 'academy')) return hint;
  } catch { /* 방문 기록을 쓸 수 없는 환경에서도 현재 화면의 선택은 유지한다. */ }
}

export function rememberAccessKind(kind) {
  try {
    if (location.hash !== '#account' || (kind !== 'student' && kind !== 'academy')) return;
    if (!destinations.has(next) && next !== 'home') return;
    const saved = accessHint();
    if (saved?.view === next && saved.kind === kind) return;
    const state = history.state;
    if (state !== null && Object.getPrototypeOf(state) !== Object.prototype) return;
    history.replaceState({ ...state, mdAccess: { view: next, kind } }, '');
  } catch { /* 기록이 차단되면 이 화면에서만 사용한다. */ }
}

export function rememberAccess(view) {
  if (view === 'account') {
    next = accessHint()?.view || next;
    if (next) return;
  }
  next = destinations.has(view) ? view : (practiceLabel() ? 'setup' : 'home');
}
export const accessView = () => next;
export const accessKind = () => accessHint()?.kind || (next === 'academy' ? 'academy' : 'student');

export function takeAccess(kind) {
  const target = next;
  next = '';
  if (accessHint()) {
    try {
      const { mdAccess, ...rest } = history.state;
      history.replaceState(Object.keys(rest).length ? rest : null, '');
    } catch { /* 인증 후 이동은 그대로 진행한다. */ }
  }
  if (kind === 'academy') return 'academy';
  if (kind === 'student' && target === 'academy') return 'home';
  return target || 'home';
}
