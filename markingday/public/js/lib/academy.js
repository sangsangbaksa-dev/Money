// 학원용 데이터: 학원·강사·반·학생 명단·시험·결과 (Supabase ac_* 테이블, RLS로 학원끼리 막혀 있어요)
import { configured, currentUser, db } from './account.js';

export const ready = () => configured && !!currentUser();
const run = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const T = async t => (await db()).from(t);

export const myOrgs = async () => {
  const me = currentUser()?.id; if (!me) return [];
  const rows = await run((await T('ac_members')).select('role, name, org:ac_orgs(id, name, plan, created_at)').eq('user_id', me));
  return rows.filter(r => r.org).map(r => ({ ...r.org, role: r.role, myName: r.name }));
};
export const createOrg = async (name, myName) => run((await db()).rpc('ac_create_org', { p_name: name, p_my_name: myName }));
export const joinOrg = async (code, myName) => run((await db()).rpc('ac_join', { p_code: code, p_my_name: myName }));
export const members = async org => run((await T('ac_members')).select('user_id, role, name').eq('org_id', org).order('created_at'));
export const removeMember = async (org, uid) => run((await T('ac_members')).delete().eq('org_id', org).eq('user_id', uid));
// 강사 초대 코드: 헷갈리는 글자(0,O,1,I) 없이 8자, 7일 동안 한 번
export async function makeInvite(org) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(8));
  const code = [...b].map(x => A[x % A.length]).join('');
  await run((await T('ac_invites')).insert({ code, org_id: org, created_by: currentUser().id }));
  return code;
}
export const invites = async org => run((await T('ac_invites')).select('code, expires_at, used_by').eq('org_id', org).order('created_at', { ascending: false }).limit(10));

export const classes = async org => run((await T('ac_classes')).select('id, name, grade, teacher_id').eq('org_id', org).order('created_at'));
export const addClass = async (org, name, grade) => run((await T('ac_classes')).insert({ org_id: org, name, grade, teacher_id: currentUser().id }).select().single());
export const setTeacher = async (id, uid) => run((await T('ac_classes')).update({ teacher_id: uid }).eq('id', id));
export const delClass = async id => run((await T('ac_classes')).delete().eq('id', id));

export const roster = async cls => run((await T('ac_roster')).select('id, name, grade, parent_contact, user_id').eq('class_id', cls).order('name'));
export const addStudents = async (org, cls, list) => run((await T('ac_roster')).insert(list.map(s => ({ org_id: org, class_id: cls, name: s.name, grade: s.grade || '', parent_contact: s.contact || '' }))).select());
export const editStudent = async (id, o) => run((await T('ac_roster')).update(o).eq('id', id));
export const delStudent = async id => run((await T('ac_roster')).delete().eq('id', id));

export const exams = async cls => run((await T('ac_exams')).select('*').eq('class_id', cls).order('exam_date', { ascending: false }));
export const exam = async id => run((await T('ac_exams')).select('*').eq('id', id).single());
export const saveExam = async x => x.id
  ? run((await T('ac_exams')).update(x).eq('id', x.id).select().single())
  : run((await T('ac_exams')).insert({ ...x, created_by: currentUser().id }).select().single());
export const delExam = async id => run((await T('ac_exams')).delete().eq('id', id));

export const results = async examId => run((await T('ac_results')).select('id, roster_id, answers, score, max, wrong, updated_at').eq('exam_id', examId));
export const saveResult = async r => run((await T('ac_results')).upsert({ ...r, graded_by: currentUser().id, updated_at: new Date().toISOString() }, { onConflict: 'exam_id,roster_id' }).select().single());
export const delResult = async id => run((await T('ac_results')).delete().eq('id', id));

// 채점: 답(1~5, 빈칸 0) 배열과 정답·배점으로 점수와 틀린 문항
export function grade(x, ans) {
  let score = 0, max = 0; const wrong = [];
  for (let i = 0; i < x.n; i++) {
    const p = +x.points?.[i] || 0; max += p;
    if (+ans[i] && +ans[i] === +x.answers[i]) score += p; else wrong.push(i + 1);
  }
  return { score: Math.round(score * 10) / 10, max: Math.round(max * 10) / 10, wrong };
}
