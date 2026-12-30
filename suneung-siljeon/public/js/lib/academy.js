// 학원용 데이터: 학원·강사·반·학생 명단·시험·결과 (Supabase ac_* 테이블, RLS로 학원끼리 막혀 있어요)
import { configured, currentUser, db } from './account.js';
import {accountGuard} from './account-task.js';
import {reviewRosterCopy,rosterCopyProof,stableCopy} from './academy-roster-copy.js';

export const ready = () => configured && !!currentUser();
// 연결이 끊긴 오류인지(이때는 남은 저장을 계속 보내 봐야 모두 실패해요)
export const offline = e => /failed to fetch|fetch failed|networkerror|network request|load failed|timed? ?out|abort/i.test(String(e?.message || e || ''));
// 서버가 영어로 답한 오류(Failed to fetch 등)는 선생님께 뜻이 없어서 쉬운 말로 바꿔요
// 저장·불러오기 오류를 선생님이 알 수 있는 말로: 연결 문제, 개수 제한, 서버 문제를 나눠요
export function why(e) {
  const m = String(e?.message || e || '');
  if (/[가-힣]/.test(m)) return m;
  if (offline(e)) return '인터넷 연결을 확인해 주세요.';
  // 다른 기기·화면에서 학생이나 시험을 지웠을 때. 다시 눌러도 안 되니 '잠시 뒤 다시'라고 하지 않아요
  if (/row-level security|foreign key|json object/i.test(m)) return '권한이 없거나 그사이 삭제된 학생·시험입니다. 새로 고침한 뒤 확인해 주세요.';
  if (/too many academies/i.test(m)) return '학원은 계정 하나에 3개까지 만들 수 있습니다.';
  if (/too many active invites/i.test(m)) return '아직 사용하지 않은 초대 코드가 너무 많습니다. 만들어 둔 코드를 먼저 사용해 주세요.';
  if (/too many tries/i.test(m)) return '코드를 여러 번 잘못 입력했습니다. 10분 뒤에 다시 시도해 주세요.';
  if (/invalid code/i.test(m)) return '코드가 올바르지 않거나 이미 사용된 코드입니다.';
  if (/storage limit/i.test(m)) return '저장할 수 있는 용량을 넘었습니다.';
  return '서버에 문제가 있습니다. 잠시 뒤 다시 시도해 주세요.';
}
const run = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
// 바꾸거나 지운 행이 하나도 없으면 권한이 없거나 이미 바뀐 거예요
const changed = async q => { const r = await run(q); if (!r?.length) throw new Error('권한이 없거나 이미 변경되었습니다. 새로 고침해 주세요'); return r; };
const T = async t => (await db()).from(t);
// 이름 등 짧은 글: 앞뒤 공백 정리, 최대 50자. 서버와 똑같이 글자 단위로 세고 그림 글자를 반으로 자르지 않아요
const clip = (v, n = 50) => [...String(v ?? '').trim()].slice(0, n).join('');
// 학생 명단 칸의 서버 제한(004_academy.sql ac_roster). 한 줄이라도 넘으면 같이 보낸 명단이 모두 거절돼서 맞춰 잘라요
const NAME_MAX = 30, TEL_MAX = 60;
const me = () => { const id = currentUser()?.id; if (!id) throw new Error('로그인이 필요합니다'); return id; };

export const myOrgs = async () => {
  const me = currentUser()?.id; if (!me) return [];
  const rows = await run((await T('ac_members')).select('role, name, org:ac_orgs(id, name, plan, created_at)').eq('user_id', me));
  return (rows || []).filter(r => r.org).map(r => ({ ...r.org, role: r.role, myName: r.name }));
};
export const createOrg = async (name, myName) => { const id = await run((await db()).rpc('ac_create_org', { p_name: clip(name), p_my_name: clip(myName, 40) })); if (!id) throw new Error('학원을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요'); return id; };
// 틀린 코드면 서버가 null을 줘요(시도 횟수를 세려고 예외 대신)
export const joinOrg = async (code, myName) => { const id = await run((await db()).rpc('ac_join', { p_code: clip(code, 20).toUpperCase(), p_my_name: clip(myName, 40) })); if (!id) throw new Error('invalid code'); return id; };
export const members = async org => run((await T('ac_members')).select('user_id, role, name').eq('org_id', org).order('created_at'));
export const removeMember = async (org, uid) => changed((await T('ac_members')).delete().eq('org_id', org).eq('user_id', uid).select('user_id'));
// 강사 초대 코드: 헷갈리는 글자(0,O,1,I) 없이 8자, 7일 동안 한 번
export async function makeInvite(org) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(8));
  const code = [...b].map(x => A[x % A.length]).join('');
  await run((await T('ac_invites')).insert({ code, org_id: org, created_by: me() }));
  return code;
}
export const invites = async org => run((await T('ac_invites')).select('code, expires_at, used_by').eq('org_id', org).order('created_at', { ascending: false }).limit(10));

export const classes = async org => run((await T('ac_classes')).select('id, org_id, name, grade, teacher_id, created_at').eq('org_id', org).order('created_at'));
export const addClass = async (org, name, grade) => run((await T('ac_classes')).insert({ org_id: org, name: clip(name), grade: clip(grade, 20), teacher_id: me() }).select().single());
export const setTeacher = async (id, uid) => changed((await T('ac_classes')).update({ teacher_id: uid }).eq('id', id).select('id'));
export const delClass = async id => run((await T('ac_classes')).delete().eq('id', id));

const studentFields = 'id, org_id, class_id, name, grade, parent_contact, user_id, created_at';
export const roster = async cls => run((await T('ac_roster')).select(studentFields).eq('class_id', cls).order('name'));
export const addStudents = async (org, cls, list) => {
  const all = (Array.isArray(list) ? list : [])
    .map(s => ({ org_id: org, class_id: cls, name: clip(s?.name, NAME_MAX), grade: clip(s?.grade, 20), parent_contact: clip(s?.contact, TEL_MAX) }));
  const named = all.filter(s => s.name), rows = named.slice(0, 300); // 한 번에 300명까지
  const res = { added: 0, empty: all.length - named.length, cut: named.length - rows.length, rows: [] };
  if (!rows.length) return res;
  res.rows = (await run((await T('ac_roster')).insert(rows).select())) || [];
  res.added = rows.length;
  return res;
};
// Pin the account that rendered the roster, even if the same account logs
// out and back in while a copy is waiting.
export function rosterCopyActorGuard(){const id=currentUser()?.id,owner=accountGuard();return ()=>!!id&&owner()&&currentUser()?.id===id;}
export async function copyRosterRows({org,from,to,students,review},{current=()=>true}={}){
  const actor=rosterCopyActorGuard(),check=()=>{if(!actor()||!current())throw new Error('화면, 계정 또는 선택이 바뀌었습니다. 다시 확인해 주세요.');};
  const oldFrom=rosterCopyProof('class',from),oldTo=rosterCopyProof('class',to),selected=Array.isArray(students)?students.map(s=>rosterCopyProof('student',s)):null;
  const stale=()=>new Error('반 또는 학생 정보가 바뀌었습니다. 다시 열어 확인해 주세요.');
  check();if(!oldFrom||!oldTo||oldFrom.id===oldTo.id||oldFrom.org_id!==org||oldTo.org_id!==org||!selected?.length||selected.length>300||selected.some(s=>!s||s.org_id!==org||s.class_id!==oldFrom.id)||new Set(selected.map(s=>s.id)).size!==selected.length)throw stale();
  const c=await db();check();const cls=id=>run(c.from('ac_classes').select('*').eq('org_id',org).eq('id',id).maybeSingle());
  // Destination contacts and account links are deliberately not read.
  // Read selected source students last so slow destination loading cannot
  // silently copy a previous phone or grade from an outdated rendered row.
  const [freshFrom,freshTo,target]=await Promise.all([cls(oldFrom.id),cls(oldTo.id),run(c.from('ac_roster').select('id,name,grade').eq('org_id',org).eq('class_id',oldTo.id))]);check();
  if(stableCopy(rosterCopyProof('class',freshFrom))!==stableCopy(oldFrom)||stableCopy(rosterCopyProof('class',freshTo))!==stableCopy(oldTo)||!Array.isArray(target)||target.length>300||target.some(s=>typeof s?.id!=='string'||typeof s?.name!=='string'||typeof s?.grade!=='string'))throw stale();
  const source=await run(c.from('ac_roster').select('id, org_id, class_id, name, grade, parent_contact, user_id, created_at').eq('org_id',org).eq('class_id',oldFrom.id).in('id',selected.map(s=>s.id)));check();
  if(!Array.isArray(source)||source.length!==selected.length)throw stale();
  const fresh=selected.map(s=>{const match=source.filter(r=>r.id===s.id);return match.length===1&&stableCopy(rosterCopyProof('student',match[0]))===stableCopy(s)?match[0]:null;});if(fresh.some(s=>!s))throw stale();
  const initial=reviewRosterCopy(fresh,target),token=stableCopy([org,oldFrom.id,oldTo.id,selected.map(s=>s.id),target.map(s=>stableCopy([s.id,s.name,s.grade])).sort()]);
  const valid=review?.token===token&&Array.isArray(review.approved)&&new Set(review.approved).size===review.approved.length&&review.approved.every(id=>initial.conflicts.some(v=>v.id===id));
  if((initial.conflicts.length||review)&&!valid)return {needsReview:true,review:{token,conflicts:initial.conflicts,unambiguous:initial.entries.length,changed:!!review}};
  const {entries,skipped}=reviewRosterCopy(fresh,target,valid?review.approved:[]),list=entries.map(({name})=>({name})),insertedIds=entries.map(e=>e.id);
  if(!entries.length)return {added:0,skipped,list,insertedIds:[],capacity:null};
  if(target.length+entries.length>300)return {added:0,skipped,list,insertedIds:[],capacity:Math.max(0,300-target.length)};
  const payload=entries.map(s=>({org_id:org,class_id:oldTo.id,name:clip(s.name,NAME_MAX),grade:clip(s.grade,20),parent_contact:clip(s.contact,TEL_MAX)}));if(payload.some(r=>!r.name))throw stale();
  // RLS remains the server authorization boundary. This client check cannot
  // atomically lock both source and destination through the INSERT.
  check();const written=await run(c.from('ac_roster').insert(payload).select());
  const uncertain=()=>{const e=new Error('등록 요청을 보냈습니다. 대상 반의 명단을 다시 열어 결과를 확인해 주세요.');e.copyMayHaveWritten=true;return e;};
  try{check();}catch{throw uncertain();}
  if(!Array.isArray(written)||written.length!==payload.length||stableCopy(written.map(r=>Object.fromEntries(Object.keys(payload[0]).map(k=>[k,r[k]]))).map(stableCopy).sort())!==stableCopy(payload.map(stableCopy).sort()))throw uncertain();
  return {added:written.length,skipped,list,insertedIds,capacity:null};
}
export const editStudent = async (id, o, { before, current = () => true, blankOnly = false } = {}) => {
  const u = { ...o };
  if ('name' in u) u.name = clip(u.name, NAME_MAX);
  if ('grade' in u) u.grade = clip(u.grade, 20);
  if ('parent_contact' in u) u.parent_contact = clip(u.parent_contact, TEL_MAX);
  const check = () => { if (!current()) throw new Error('반이나 계정이 바뀌었습니다. 명단을 다시 확인해 주세요.'); };
  check();
  const c = await db();
  check();
  if (before) {
    // 이름과 연락처를 요청 주소에 넣지 않고, 저장 직전에 읽어 온 행과 화면의 원본을 대조합니다.
    const row = await run(c.from('ac_roster').select(studentFields).eq('id', id).maybeSingle());
    check();
    if (!row || studentFields.split(', ').some(key => row[key] !== before[key])) {
      throw new Error('학생 정보가 바뀌었습니다. 명단을 다시 열어 확인해 주세요.');
    }
  }
  let query = c.from('ac_roster').update(u).eq('id', id);
  if (blankOnly) query = query.eq('parent_contact', '');
  return changed(query.select('id'));
};
export const delStudent = async id => changed((await T('ac_roster')).delete().eq('id', id).select('id'));

export const exams = async cls => run((await T('ac_exams')).select('*').eq('class_id', cls).order('exam_date', { ascending: false }));
export const exam = async id => run((await T('ac_exams')).select('*').eq('id', id).single());
export const saveExam = async x => x.id
  ? run((await T('ac_exams')).update(x).eq('id', x.id).select().single())
  : run((await T('ac_exams')).insert({ ...x, created_by: me() }).select().single());
export const delExam = async id => run((await T('ac_exams')).delete().eq('id', id));

export const results = async examId => (await run((await T('ac_results')).select('id, roster_id, answers, score, max, wrong, updated_at').eq('exam_id', examId))) || [];
export const saveResult = async r => run((await T('ac_results')).upsert({ ...r, graded_by: me(), updated_at: new Date().toISOString() }, { onConflict: 'exam_id,roster_id' }).select().single());
export const delResult = async id => run((await T('ac_results')).delete().eq('id', id));

// 채점: 답(1~5, 빈칸 0) 배열과 정답·배점으로 점수와 틀린 문항
export function grade(x, ans) {
  let score = 0, max = 0; const wrong = [];
  const n = Math.max(0, Math.min(500, Math.floor(+x?.n) || 0));
  const key = Array.isArray(x?.answers) ? x.answers : [], pts = Array.isArray(x?.points) ? x.points : [];
  const a = Array.isArray(ans) ? ans : [];
  for (let i = 0; i < n; i++) {
    const p = Number.isFinite(+pts[i]) ? +pts[i] : 0; max += p; // 배점 없거나 숫자 아니면 0
    const v = +a[i]; // 답이 짧으면 빈칸(오답)
    if (v && v === +key[i]) score += p; else wrong.push(i + 1);
  }
  return { score: Math.round(score * 10) / 10, max: Math.round(max * 10) / 10, wrong };
}
