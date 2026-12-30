import { loadPaper, savePaper, paperInfoState, PAPER_MAX, TIMED_PAPER_SLOT, linkTimedPaperResult, updateTimedReview, updateTimedCopy, temporaryPaperInfo, pager } from './paper.js';
import { storedCourse, timedCourse, paperVersion } from './recent-paper.js';
import { accountGuard, accountOwnerTag } from './account-task.js';
import { userId } from './account.js';
import { workbookPdfId } from './workbook-paper.js';

const originals = new WeakMap();
const validId = id => typeof id === 'string' && /^wb-[a-f0-9]{48}$/.test(id);
const readable = rec => rec?.kind === 'pdf' && Number.isSafeInteger(rec.pages) && rec.pages > 0 &&
  rec.buf instanceof ArrayBuffer && rec.buf.byteLength > 0 && rec.buf.byteLength <= PAPER_MAX;

// 목록에서 선택한 기기 원본만 읽습니다. 문항과 정답은 실전에 가져오지 않습니다.
export function availablePdfs(store) {
  const sources = [], seen = new Set();
  const custom = store.get('customExams', []);
  if (Array.isArray(custom)) for (const x of custom) {
    if (!x || x.paper?.kind !== 'pdf' || !['string', 'number'].includes(typeof x.id)) continue;
    const id = String(x.id);
    if (!id || id === TIMED_PAPER_SLOT || seen.has(id)) continue;
    seen.add(id);
    sources.push({ id, from: 'scan', paper: x.paper, label: '내 OMR · ' + String(x.name || '시험지').slice(0, 48) });
  }
  const book = store.get('workbook', []);
  if (Array.isArray(book)) for (const q of book) {
    const id = q?.paper?.id;
    if (!validId(id) || seen.has(id)) continue;
    seen.add(id);
    const subject = String(q.subject || '문제지').slice(0, 24);
    const count=Number.isSafeInteger(q.paper.pages) ? ' · '+q.paper.pages+'쪽' : '';
    sources.push({ id, from:'book', pages:q.paper.pages, label:'내 문제집 · '+subject+count });
  }
  return sources;
}

export async function pickStoredPdf(source, active, readLedger) {
  const rec = await loadPaper(source.id);
  if (!active() || !readable(rec)) return null;
  if (source.version && (paperVersion(rec)!==source.version || storedCourse(rec,readLedger)!==source.course)) return null;
  if (source.from === 'scan' && paperInfoState(source.paper, rec) !== 'same') return null;
  const id = await workbookPdfId(rec.buf);
  if (!active() || (source.from === 'book' && (id !== source.id || rec.pages !== source.pages)) ||
      (source.from === 'recent' && (rec.mockId !== id || id !== source.expected))) return null;
  if (source.version && source.verifyPages) {
    const pg=await pager(rec);
    try { if (pg.n!==source.pages || !active()) return null; }
    finally { pg.destroy(); }
  }
  return { id, rec };
}

export async function recentPdf(readLedger) {
  const rec = await loadPaper(TIMED_PAPER_SLOT);
  if (!readable(rec) || !validId(rec.mockId)) return null;
  const date = new Date(rec.at);
  const when = Number.isFinite(+date) ? ' · ' + (date.getMonth() + 1) + '월 ' + date.getDate() + '일' : '';
  return { id: TIMED_PAPER_SLOT, from: 'recent', expected: rec.mockId,
    course:temporaryPaperInfo(TIMED_PAPER_SLOT)?'':storedCourse(rec,readLedger), version:paperVersion(rec),
    pages:rec.pages,
    label: '최근 실전 · ' + String(rec.subject || '문제지').slice(0,24) + ' · ' + rec.pages + '쪽' + when };
}

// 파일과 파일명은 답안·성적·동기화에 넣지 않습니다.
// 임시 답안에는 원본 대조용 값과 마킹 당시 보고 있던 쪽 번호만 남깁니다.
export function attachTimedPdf(sess, doc) {
  const previous=originals.get(sess);
  if (previous&&!previous.owner() || !doc || !validId(doc.id) || !readable(doc.rec)) return false;
  // 같은 원본을 다시 연결할 때는 임시 답안에 보관한 마킹 위치를 유지합니다.
  if (sess.timedPdf?.id!==doc.id || sess.timedPdf.pages!==doc.rec.pages) {
    sess.timedPdf = { id:doc.id, pages:doc.rec.pages };
  }
  originals.set(sess,{id:doc.id, rec:doc.rec, owner:accountGuard(),replace:doc.recent?.version});
  return true;
}

export async function timedOriginal(sess, active) {
  const ref = sess.timedPdf;
  if (!ref || !validId(ref.id) || !active()) return null;
  const cached=originals.get(sess);
  if (cached) return cached.owner() && cached.id===ref.id && cached.rec.pages===ref.pages ? cached.rec : null;
  if (sess.pdfInTab===true) return null;
  const owner=accountGuard(), current=()=>owner()&&active();
  const doc = await pickStoredPdf({id: TIMED_PAPER_SLOT, from: 'recent', expected: ref.id}, current);
  if (!doc || ref.pages !== doc.rec.pages || !current()) return null;
  originals.set(sess,{...doc,owner});
  return doc.rec;
}

export async function keepTimedPdf(sess, active) {
  const cached=originals.get(sess);
  const current=()=>cached?.owner()&&active()&&sess.pdfInTab!==true&&originals.get(sess)===cached;
  if (!current() || cached.id!==sess.timedPdf?.id || cached.rec.pages!==sess.timedPdf.pages) return false;
  const {rec}=cached;
  // 여기에는 최근 시험 한 부만 둡니다. 내 문제집과 직접 만든 OMR의 원본은 별도로 보존됩니다.
  const next={
    kind:'pdf', name:'문제지.pdf', pages:rec.pages, buf:rec.buf, at:Date.now(), course:timedCourse(sess),
    subject:sess.title, mockId:sess.timedPdf.id, attempt:sess.timedPdf.attempt??sess.recordId
  };
  // 이전 회차를 쓰는 동안 다른 탭이 교체한 사본이나 새로 저장한 위치를 덮지 않습니다.
  cached.saving=cached.replace
    ? updateTimedCopy(old=>paperVersion(old)===cached.replace ? next : null,current).catch(()=>false)
    : savePaper(TIMED_PAPER_SLOT,next,current);
  return cached.saving;
}

export function timedPaperMember() {
  const id=userId();
  return id && accountOwnerTag()===JSON.stringify(id) ? id : null;
}

export function reviewPage(proof,n,field) {
  const map=proof?.[field], page=map?.[n];
  return map && typeof map==='object' && !Array.isArray(map) && Number.isSafeInteger(page) &&
    page>0 && page<=proof.pages ? page : null;
}

// 다른 탭에서 보관한 다음 회차나 직접 고친 위치를 이전 화면이 덮지 않게 합니다.
export async function saveReviewPage(proof,n,page,active) {
  const member=timedPaperMember(), owner=accountGuard(), before=reviewPage(proof,n,'manual');
  if (!member || !Number.isSafeInteger(n) || n<1 || n>200 ||
      !Number.isSafeInteger(page) || page<1 || page>proof.pages) return false;
  const current=()=>owner() && member===timedPaperMember() && active();
  return updateTimedReview(rec=>{
    const p=rec.review;
    if (!readable(rec) || rec.mockId!==proof.id || rec.pages!==proof.pages || rec.subject!==proof.subject ||
        !p || p.recordId!==proof.recordId || p.examAt!==proof.examAt || p.subject!==proof.subject ||
        p.id!==proof.id || p.pages!==proof.pages || reviewPage(p,n,'manual')!==before) return null;
    return {...p, manual:{...p.manual,[n]:page}};
  },current);
}

// 성적 저장을 마친 뒤 기기 사본만 갱신합니다. 연결 실패는 채점이나 시험지 보관에 영향을 주지 않습니다.
let linking;
export function linkTimedResult(sess,record) {
  const ref=sess.timedPdf, cached=originals.get(sess), attempt=ref?.attempt??sess.recordId;
  if (sess.pdfInTab===true || !validId(ref?.id) || !attempt || record?.type!=='suneung' ||
      !record.id || !record.wrong?.length || !Number.isSafeInteger(record.examAt) || record.examAt!==sess.t0) return;
  const owner=accountGuard(), current=()=>owner()&&(!cached||cached.owner())&&sess.pdfInTab!==true;
  const proof={recordId:record.id,examAt:record.examAt,id:ref.id,pages:ref.pages,subject:record.subject};
  if (timedPaperMember() && ref.marked) {
    for (const w of record.wrong) {
      const n=w.q, page=reviewPage(ref,n,'marked'), marks=sess.marks?.[n];
      if (page && Number.isSafeInteger(n) && n>=1 && n<=record.total && !w.s && !sess.tapes?.[n] &&
          marks?.length===1 && String(marks[0])===String(w.a)) (proof.marked??={})[n]=page;
    }
  }
  const matches=rec=>readable(rec)&&rec.attempt===attempt&&rec.mockId===proof.id&&
    rec.pages===proof.pages&&rec.subject===proof.subject;
  linking=Promise.resolve(cached?.saving).then(kept=>{
    if (current()&&kept!==false) return linkTimedPaperResult(matches,proof,current);
  }).catch(()=>false);
}

// 성적에는 기기 파일의 이름이나 식별값을 남기지 않습니다. 같은 과목·날짜만으로는 연결하지 않습니다.
export async function reviewOriginal(matches,active,verifyPages=true) {
  const owner=accountGuard(), current=()=>owner()&&active();
  await linking;
  if (!current()) return null;
  const rec=await loadPaper(TIMED_PAPER_SLOT), proof=rec?.review;
  if (!current() || !readable(rec) || !validId(proof?.id) || rec.mockId!==proof.id ||
      rec.pages!==proof.pages || rec.subject!==proof.subject || !matches(proof)) return null;
  if (await workbookPdfId(rec.buf)!==proof.id || !current()) return null;
  if (verifyPages) {
    const pg=await pager(rec);
    try { if (pg.n!==proof.pages||!current()) return null; }
    finally { pg.destroy(); }
  }
  return rec;
}
