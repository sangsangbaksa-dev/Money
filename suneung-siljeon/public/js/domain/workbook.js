import { store } from '../core/store.js';
import { today } from '../core/util.js';
import { accountGuard } from '../lib/account-task.js';
import { hash } from '../lib/merge-kv.js';
import { MAX_QUESTIONS, newQuestion, orderDue, needsRetry, validBook } from '../lib/workbook.js';

const KEY = 'workbook';
export const repeatMisses = () => store.get('bookRepeat',true) !== false;
export const setRepeat = on => store.set('bookRepeat',on,{durable:true});

export function workbookData() {
  const broken = { items:[], due:[], wrong:[], invalid:true };
  // 일반 설정에서는 깨진 값을 기본값으로 읽지만, 이 목록을 비었다고 보면 다음 저장 때 덮어씁니다.
  try {
    const saved = localStorage.getItem('md.' + KEY);
    if (saved !== null && !validBook(JSON.parse(saved))) return broken;
  } catch { return broken; }
  const data = store.get(KEY, []);
  if (!validBook(data)) return broken;
  return { items:data, due:orderDue(data,today()), wrong:data.filter(needsRetry) };
}
// 다른 기기의 변경을 받아 오면 서버가 칸 순서를 바꿔 돌려줍니다. 내용이 같으면 같은 문항으로 봅니다.
const same = (a, b) => hash(a) === hash(b);
const conflict = '다른 창에서 이 문제를 변경했습니다. 목록에서 다시 열어 주세요.';

// 두 창에서 함께 저장할 때 앞선 풀이를 덮지 않도록 최신 목록과 문항 버전을 확인합니다.
async function changeBook(change) {
  const active=accountGuard();
  const apply=() => {
    if (!active()) return {error:'계정이 바뀌었습니다. 문제집을 다시 열어 주세요.'};
    const {items,invalid}=workbookData();
    if (invalid) return {error:'문제집을 읽을 수 없습니다. 기존 기록을 보존했습니다.'};
    const changeSet=change(items);
    if (changeSet.error) return changeSet;
    if(!validBook(changeSet.items)) return {error:'문항과 정답을 확인해 주세요.'};
    if (!store.set(KEY,changeSet.items,{durable:true})) return {error:'저장 공간이 부족합니다. 이 창을 그대로 두고 공간을 확보한 뒤 다시 시도해 주세요.'};
    return changeSet;
  };
  try {
    return await (globalThis.navigator?.locks?.request ? navigator.locks.request('md-workbook',apply) : apply());
  } catch { return {error:'문제를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'}; }
}

export function saveQuestions(raw, subject, origin, paper) {
  return changeBook(items=>{
    if (!raw.length || raw.length>(paper?100:8)) return {error:paper?'문제지 한 부에 1~100문항을 담을 수 있습니다.':'한 번에 1~8문항을 저장할 수 있습니다.'};
    if (items.length+raw.length>MAX_QUESTIONS) return {error:`문제집에 최대 ${MAX_QUESTIONS}문항까지 보관할 수 있습니다. 먼저 문제를 정리해 주세요.`};
    if (origin && !items.some(q=>q.id===origin.id && same(q,origin))) return {error:conflict};
    const saved=[];
    for (const q of raw) {
      const id=globalThis.crypto?.randomUUID?.() || 'p'+Date.now().toString(36)+Math.random().toString(36).slice(2);
      const made=newQuestion(q,{id,subject,day:today(),parentId:origin?.id || ''});
      if (made.error) return made;
      if(paper) {
        if ([...items,...saved].some(x=>x.paper?.id===paper.id && x.paper.n===q.n)) {
          return {error:`이 문제지의 ${q.n}번은 이미 있습니다. 중복된 번호를 확인하거나 선택에서 빼 주세요.`};
        }
        made.paper={id:paper.id,pages:paper.pages,title:paper.title,page:q.page,n:q.n};
      }
      const duplicate=!paper && [...items,...saved].find(x=>x.subject===made.subject && x.prompt===made.prompt && JSON.stringify(x.choices)===JSON.stringify(made.choices));
      if (duplicate) return {error:origin?'이 문제는 이미 있습니다. 다른 변형 문제를 요청해 주세요.':'같은 문제가 두 번 들어갔거나 이미 문제집에 있습니다. 중복된 문항을 빼 주세요.'};
      saved.push(made);
    }
    return {items:[...saved,...items],saved};
  });
}

export function updateQuestion(original, next) {
  return changeBook(items=>{
    const at=items.findIndex(q=>q.id===original.id);
    if (at===-1 || !same(items[at],original)) return {error:conflict};
    if (!next) {
      const filtered=items.filter(q=>q.id!==original.id).map(q=>q.parentId===original.id ? {...q,parentId:'',version:q.version+1}:q);
      return {items:filtered};
    }
    const updated={...next,id:original.id,version:original.version+1};
    return {items:items.map(q=>q.id===updated.id?updated:q),updated};
  });
}
