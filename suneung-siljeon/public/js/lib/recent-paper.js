import { SYSTEMS, TAMGU, LANG2_28 } from '../domain/data.js';

// 표시명이 같아도 체제, 교시, 선택과목, 수학 단답형 배열 중 하나라도 다르면 권하지 않습니다.
function course(sys,key,choice,layout,subject) {
  const subjects=Object.hasOwn(SYSTEMS,sys) && SYSTEMS[sys].SUBJECTS;
  const spec=subjects && Object.hasOwn(subjects,key) && subjects[key];
  if (!spec || (subject!=null && subject!==(spec.tamgu?choice:spec.name))) return '';
  if (spec.choices && !spec.choices.includes(choice)) return '';
  if (spec.tamgu && !Object.values(TAMGU).some(xs=>xs.includes(choice))) return '';
  if (key==='lang2' && (sys!=='y28' || !LANG2_28.includes(choice))) return '';
  if (!spec.choices && !spec.tamgu && key!=='lang2' && choice) return '';
  if (key==='math' && sys==='y28' && !['sample28','practice'].includes(layout)) return '';
  return [sys,spec.period,key,choice||'',key==='math'&&sys==='y28'?layout:''].join('/');
}

export function selectedCourse(fields) {
  const sys=fields.sys.value, key=fields.subject.value;
  const spec=SYSTEMS[sys]?.SUBJECTS?.[key];
  const choice=spec?.choices?.[fields[key+'C']?.value] ||
    (spec?.tamgu ? fields[key==='tam1'?'tam0':'tam1']?.value : key==='lang2'?fields.lang2Choice?.value:null);
  return course(sys,key,choice,fields.mathLayout?.value);
}

export function timedCourse(sess) {
  const {sys,key,choice,spec,title}=sess;
  if (spec?.period!==SYSTEMS[sys]?.SUBJECTS?.[key]?.period) return '';
  return course(sys,key,choice,spec?.mathLayout||'practice',title);
}

// 저장 형식이 바뀌기 전의 사본은 같은 응시 기록이 정확히 하나 남아 있을 때만 확인합니다.
export function storedCourse(file,readLedger) {
  if (!file.attempt || !Number.isSafeInteger(file.at) || typeof file.subject!=='string') return '';
  if (Object.hasOwn(file,'course')) {
    if (typeof file.course!=='string' || !file.course) return '';
    const [sys,,key,choice,layout]=file.course.split('/');
    return file.course===course(sys,key,choice,layout,file.subject) ? file.course : '';
  }
  const p=file.review;
  if (!p || !p.recordId || !Number.isSafeInteger(p.examAt) || p.id!==file.mockId ||
      p.pages!==file.pages || p.subject!==file.subject) return '';
  const ledger=readLedger?.();
  const rows=ledger?.ok && ledger.rows.filter(r=>r?.id===p.recordId);
  if (!rows || rows.length!==1) return '';
  const [r]=rows, sys=SYSTEMS[r.sys];
  if (r.type!=='suneung' || r.examAt!==p.examAt || r.subject!==p.subject || !sys?.SUBJECTS) return '';
  const key=Object.keys(sys.SUBJECTS).find(k=>!sys.SUBJECTS[k].tamgu && sys.SUBJECTS[k].name===r.subject);
  if (!key || r.total!==sys.SUBJECTS[key].q) return '';
  return course(r.sys,key,r.choice,r.mathLayout||'practice',r.subject);
}

// 비교용 값은 설정 화면과 기기 보관함 사이에서만 사용합니다.
export const paperVersion=file=>JSON.stringify([
  file.attempt,file.at,file.mockId,file.pages,file.subject,file.course,file.review
]);
