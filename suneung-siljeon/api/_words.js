// 영단어 학습장 (api/ai.js가 씀): 지문에서 뽑은 단어가 정말 그 지문에 있는지 봐요. 활용형(-s, -ed, -ing, -er, 불규칙)은 같은 단어로 쳐요
const IRREGULAR = `arise arose arisen|be am is are was were been|bear bore borne born|beat beaten|become became|begin began begun|bend bent|bind bound|bite bit bitten|blow blew blown|break broke broken|breed bred|bring brought|build built|burn burnt|buy bought|catch caught|choose chose chosen|cling clung|come came|creep crept|deal dealt|dig dug|do does did done|draw drew drawn|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feed fed|feel felt|fight fought|find found|flee fled|fling flung|fly flew flown|forbid forbade forbidden|foresee foresaw foreseen|forget forgot forgotten|forgive forgave forgiven|freeze froze frozen|get got gotten|give gave given|go goes went gone|grind ground|grow grew grown|hang hung|have has had|hear heard|hide hid hidden|hold held|keep kept|kneel knelt|know knew known|lay laid|lead led|lean leant|leap leapt|learn learnt|leave left|lend lent|lie lay lain|light lit|lose lost|make made|mean meant|meet met|mistake mistook mistaken|overcome overcame|pay paid|ride rode ridden|ring rang rung|rise rose risen|run ran|say said|see saw seen|seek sought|sell sold|send sent|shake shook shaken|shine shone|shoot shot|show shown|shrink shrank shrunk|sing sang sung|sink sank sunk|sit sat|sleep slept|slide slid|speak spoke spoken|spend spent|spin spun|spring sprang sprung|stand stood|steal stole stolen|stick stuck|sting stung|strike struck stricken|strive strove striven|swear swore sworn|sweep swept|swim swam swum|swing swung|take took taken|teach taught|tear tore torn|tell told|think thought|throw threw thrown|undergo underwent undergone|understand understood|undertake undertook undertaken|undo undid undone|uphold upheld|wake woke woken|wear wore worn|weave wove woven|weep wept|win won|wind wound|withdraw withdrew withdrawn|withhold withheld|withstand withstood|write wrote written|good better best|bad worse worst|little less least|many much more most|far farther further|child children|man men|woman women|foot feet|tooth teeth|person people|mouse mice|crisis crises|basis bases|analysis analyses|hypothesis hypotheses|criterion criteria|phenomenon phenomena|datum data|medium media|stimulus stimuli|bacterium bacteria|life lives|leaf leaves|half halves|self selves|shelf shelves|belief beliefs`;
const BASE = new Map(); for (const row of IRREGULAR.split('|')) { const [b, ...f] = row.split(' '); for (const x of f) BASE.set(x, [...(BASE.get(x) || []), b]); }
// 단어 하나가 될 수 있는 기본형들
function bases(w) {
  const out = new Set([w, ...(BASE.get(w) || [])]), add = s => s.length > 1 && out.add(s);
  const cut = (end, ...more) => { if (!w.endsWith(end)) return; const s = w.slice(0, -end.length); add(s); more.forEach(m => add(s + m)); if (/([b-df-hj-np-tv-z])\1$/.test(s)) add(s.slice(0, -1)); };
  cut("'s"); cut('s'); cut('es'); cut('d'); cut('ed', 'e'); cut('ing', 'e'); cut('er', 'e'); cut('est', 'e');
  for (const [e, to] of [['ies', 'y'], ['ied', 'y'], ['ier', 'y'], ['iest', 'y'], ['ying', 'ie'], ['ves', 'f'], ['ves', 'fe']]) if (w.endsWith(e)) add(w.slice(0, -e.length) + to);
  return out;
}
const tokens = s => String(s).toLowerCase().replace(/[’`]/g, "'").match(/[a-z]+(?:['-][a-z]+)*/g) || [];
const FREE = new Set(['a', 'an', 'the', 'to', 'be', 'one', "one's", 'oneself', 'sb', 'sth', 'someone', "someone's", 'somebody', 'something', 'do']);
// 주제 한 줄이 아니라 영어 지문을 붙여 넣은 것인지
export const isPassage = text => tokens(text).length >= 12;
// 숙어는 "take ~ for granted"처럼 사이에 다른 말이 들어갈 수 있어서, 낱말이 차례대로 가까이 있으면 돼요
export function inPassage(word, text) {
  const all = tokens(text), T = all.map(bases).concat(all.filter(t => t.includes('-')).flatMap(t => t.split('-').map(bases)));
  const want = tokens(word).filter((t, i, a) => a.length === 1 || !FREE.has(t)); if (!want.length) return false;
  const hit = (w, i) => { const b = bases(w); return T[i].has(w) || (T[i].size > 1 && [...b].some(x => x !== w && BASE.has(w) && T[i].has(x))); };
  if (want.length === 1) return T.some((_, i) => hit(want[0], i));
  return T.some((_, s) => { if (!hit(want[0], s)) return false; let at = s; for (const w of want.slice(1)) { let k = at + 1; while (k < T.length && k <= at + 6 && !hit(w, k)) k++; if (k >= T.length || k > at + 6) return false; at = k; } return true; });
}
