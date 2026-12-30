import { loadPaper, savePaper, paperInfoState, PAPER_MAX, TIMED_PAPER_SLOT, linkTimedPaperResult, pager } from './paper.js';
import { accountGuard } from './account-task.js';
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
    const excerpt = String(q.prompt || '').replace(/\s+/g, ' ').slice(0, 22);
    sources.push({ id, from: 'book', pages: q.paper.pages, label: '내 문제집 · ' + subject + (excerpt ? ' · ' + excerpt : '') });
  }
  return sources;
}

export async function pickStoredPdf(source, active) {
  const rec = await loadPaper(source.id);
  if (!active() || !readable(rec)) return null;
  if (source.from === 'scan' && paperInfoState(source.paper, rec) !== 'same') return null;
  const id = await workbookPdfId(rec.buf);
  if (!active() || (source.from === 'book' && (id !== source.id || rec.pages !== source.pages)) ||
      (source.from === 'recent' && (rec.mockId !== id || id !== source.expected))) return null;
  return { id, rec };
}

export async function recentPdf() {
  const rec = await loadPaper(TIMED_PAPER_SLOT);
  if (!readable(rec) || !validId(rec.mockId)) return null;
  const date = new Date(rec.at);
  const when = Number.isFinite(+date) ? ' · ' + (date.getMonth() + 1) + '월 ' + date.getDate() + '일' : '';
  return { id: TIMED_PAPER_SLOT, from: 'recent', expected: rec.mockId,
    label: '최근 실전 · ' + String(rec.subject || '문제지').slice(0,24) + ' · ' + rec.pages + '쪽' + when };
}

// 파일, 파일명과 문제 내용은 cfg·답안·동기화에 싣지 않습니다. 답안에는 원본 대조용 값만 있습니다.
export function attachTimedPdf(sess, doc) {
  const previous=originals.get(sess);
  if (previous&&!previous.owner() || !doc || !validId(doc.id) || !readable(doc.rec)) return false;
  sess.timedPdf = { id: doc.id, pages: doc.rec.pages };
  originals.set(sess,{id:doc.id, rec:doc.rec, owner:accountGuard()});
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
  cached.saving=savePaper(TIMED_PAPER_SLOT, {
    kind:'pdf', name:'문제지.pdf', pages:rec.pages, buf:rec.buf, at:Date.now(),
    subject:sess.title, mockId:sess.timedPdf.id, attempt:sess.timedPdf.attempt??sess.recordId
  }, current);
  return cached.saving;
}

// 성적 저장을 마친 뒤 기기 사본만 갱신합니다. 연결 실패는 채점이나 시험지 보관에 영향을 주지 않습니다.
let linking;
export function linkTimedResult(sess,record) {
  const ref=sess.timedPdf, cached=originals.get(sess), attempt=ref?.attempt??sess.recordId;
  if (sess.pdfInTab===true || !validId(ref?.id) || !attempt || record?.type!=='suneung' ||
      !record.id || !record.wrong?.length || !Number.isSafeInteger(record.examAt) || record.examAt!==sess.t0) return;
  const owner=accountGuard(), current=()=>owner()&&(!cached||cached.owner())&&sess.pdfInTab!==true;
  const proof={recordId:record.id,examAt:record.examAt,id:ref.id,pages:ref.pages,subject:record.subject};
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
