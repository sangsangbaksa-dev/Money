// 시험지 원본은 이 기기에서만 보관합니다. 문제집에는 확인한 문항과 원본의 쪽 번호만 연결합니다.
import { validDay } from './calendar-day.js';

export const MAX_QUESTIONS = 250;
export const SPACING = [1, 3, 7, 14];
// 두 칸짜리 글자(𝑥·이모지)가 끝에서 반만 남으면 계정 저장이 거절되므로 그 반쪽은 버립니다.
const line = (s, n) => typeof s === 'string' ? s.trim().slice(0, n).replace(/[\uD800-\uDBFF]$/, '') : '';
const natural = n => Number.isSafeInteger(n) && n >= 0;
const idOf = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s);
const clean = value => String(value ?? '').normalize('NFC').trim().replace(/[ \t]+/g,' ').replace(/−/g, '-');
// 전각 숫자·㎝·℃처럼 모양만 다른 글자는 일반 글자로 바꾸고, x²·㎠·½·2ˣ은 그대로 둡니다. 통째로 바꾸면 x²가 x2와 같아집니다.
export const plain = s => s.replace(/[^¹²³¼-¾ʰ-ʸˠ-ˤᴬ-ᵪᶛ-ᶿ⁰-₟⅐-⅟㎟-㎦㎨㎯]+/gu, part => part.normalize('NFKC')).replace(/∕/g, '/');
const number = v => clean(v).normalize('NFKC').replace(/^([1-5])\s*번$/, '$1');

// 보기 번호와 단답을 구별합니다. 단답의 단위·부호·대소문자·지수를 임의로 바꾸지 않습니다.
export function answerMatches(item, response) {
  if (typeof response !== 'string' || !response.trim()) return false;
  if (item.choices.length) return number(response) === item.answer;
  return clean(plain(item.answer)) === clean(plain(response));
}

export function questionFields(raw) {
  const prompt = line(raw?.prompt, 1500), concept = line(raw?.concept, 80);
  const values = raw?.choices ?? [];
  if (!prompt || raw.prompt.trim().length > 1500) return { error:'문제는 1자 이상 1,500자 이내로 적어 주세요.' };
  if (!Array.isArray(values) || values.length === 1 || values.length > 5 ||
    values.some(s => typeof s !== 'string' || !s.trim() || s.trim().length > 240)) {
    return { error:'보기는 한 줄에 하나씩 2~5개를 적어 주세요. 단답형은 비워 두세요.' };
  }
  const choices = values.map(s => s.trim());
  if (new Set(choices.map(clean)).size !== choices.length) return { error:'같은 보기가 두 번 들어갔습니다.' };
  const answer = typeof raw.answer === 'string' ? (choices.length ? number(raw.answer) : clean(raw.answer)) : '';
  if (choices.length && (!/^[1-5]$/.test(answer) || +answer > choices.length)) return { error:'정답에 보기 번호를 하나 적어 주세요.' };
  if (!answer || answer.length > 80) return { error:'정답은 1자 이상 80자 이내로 적어 주세요.' };
  return { prompt, choices, answer, concept };
}

// 서버 풀이는 2,000자를 넘을 수 있습니다. 넘친 채로 저장하면 문제집 전체가 거절되므로 잘라 보관합니다.
export const keptExplanation = s => { const text = line(s, 2001); return text.length > 2000 ? line(text, 1999) + '…' : text; };

export function newQuestion(raw, {id, subject, day, parentId = ''}) {
  const fields = questionFields(raw);
  if (fields.error) return fields;
  return { ...fields, id, subject:line(subject,24) || '기타', parentId, created:day,
    due:day, tries:0, misses:0, stage:0, history:[], version:1, explanation:keptExplanation(raw.explanation), memo:'' };
}

export function validPaperLink(p) {
  return p && typeof p==='object' && /^wb-[a-f0-9]{48}$/.test(p.id) && typeof p.id==='string' &&
    Object.keys(p).every(k=>['id','n','page','pages','title'].includes(k)) &&
    natural(p.page) && p.page>=1 && natural(p.pages) && p.page<=p.pages &&
    natural(p.n) && p.n>=1 && p.n<=100 &&
    typeof p.title==='string' && p.title.trim().length>0 && p.title.length<=60;
}

// 정답표를 고쳐도 이전 연습의 채점 결과를 소급해서 바꾸지 않습니다.
// 예전 정답으로 생성한 풀이는 새 정답에 붙이지 않고, 오늘 다시 풀 문제로 보냅니다.
export function correctAnswer(item, answer, day) {
  if(!validQuestion(item)||!validDay(day))return {error:'문제를 다시 열어 주세요.'};
  const q=questionFields({...item,answer});
  if(q.error)return q;
  if(q.answer===item.answer)return {error:'기존 정답과 같습니다.'};
  const changed={from:item.answer,to:q.answer,day,tries:item.tries};
  return {...item,answer:q.answer,explanation:'',stage:0,due:day,
    corrections:[...(item.corrections||[]),changed].slice(-6)};
}

function validCorrections(item) {
  const list=item.corrections;
  if(list===undefined)return true;
  return Array.isArray(list)&&list.length>0&&list.length<=6&&list.every((c,i)=>
    c && validDay(c.day)&&natural(c.tries)&&c.tries<=item.tries&&
    typeof c.from==='string'&&typeof c.to==='string'&&c.from!==c.to&&
    !questionFields({...item,answer:c.from}).error && !questionFields({...item,answer:c.to}).error &&
    (i===0||c.tries>=list[i-1].tries && c.from===list[i-1].to))&&list.at(-1).to===item.answer;
}

export function validQuestion(item) {
  return !!item && idOf(item.id) && (item.paper===undefined || validPaperLink(item.paper)) && (!item.parentId || (idOf(item.parentId) && item.parentId !== item.id)) &&
    typeof item.subject === 'string' && item.subject.length <= 24 && Array.isArray(item.choices) &&
    typeof item.concept === 'string' && item.concept.length <= 80 &&
    !questionFields(item).error && questionFields(item).answer === item.answer && validDay(item.created) && (item.due === '' || validDay(item.due)) &&
    natural(item.version) && validCorrections(item) && natural(item.tries) && natural(item.misses) && item.misses <= item.tries &&
    natural(item.stage) && item.stage <= SPACING.length + 1 &&
    typeof item.explanation === 'string' && item.explanation.length <= 2000 && typeof item.memo === 'string' && item.memo.length <= 350 &&
    Array.isArray(item.history) && item.history.length <= Math.min(12,item.tries) && item.history.every(attempt =>
      validDay(attempt?.day) && typeof attempt.ok === 'boolean' && typeof attempt.mine === 'string' && attempt.mine.length <= 80) &&
    item.history.filter(attempt=>!attempt.ok).length <= item.misses &&
    item.history.filter(attempt=>attempt.ok).length <= item.tries-item.misses;
}
export const validBook = items => Array.isArray(items) && items.every(validQuestion) &&
  new Set(items.map(x=>x.id)).size === items.length;

function after(day, count) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}

export function recordTry(item, response, day) {
  const mine = line(response,80);
  if (!mine || response.trim().length > 80 || !validDay(day) ||
    (item.choices.length && (!/^[1-5]$/.test(number(mine)) || +number(mine)>item.choices.length))) return null;
  const ok = answerMatches(item,mine);
  // 같은 날 정답을 여러 번 눌러도 다음 복습을 앞당겨 끝내지 않습니다.
  const qualifies = item.due && item.due <= day;
  const stage = !ok ? 0 : qualifies ? item.stage + 1 : item.stage;
  const due = !ok ? day : !qualifies ? item.due : stage > SPACING.length ? '' : after(day,SPACING[stage-1]);
  return { ...item, version:item.version+1, tries:item.tries+1, misses:item.misses+(ok?0:1), stage, due,
    history: [...item.history, { day, mine, ok }].slice(-12) };
}

export const needsRetry = item => item.history.at(-1)?.ok === false;
export const dueToday = (item, day) => !!item.due && item.due <= day;
export function orderDue(items, day) {
  return items.filter(i => dueToday(i,day)).sort((a,b) => +needsRetry(b)-+needsRetry(a) ||
    a.due.localeCompare(b.due) || a.tries-b.tries);
}

// 다시 틀리면 이번 회차의 맨 뒤에서 풀게 합니다. 변형은 원문과 독립적으로 채점합니다.
export function rotateQueue(ids, item, repeat) {
  const queue = [...new Set(ids.filter(id => id !== item.id))];
  if (repeat && needsRetry(item)) queue.push(item.id);
  return queue;
}
