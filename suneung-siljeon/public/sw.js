// 수능실전 서비스 워커: 한 번 열면 인터넷 없이도 시험·공부·오답노트가 돌아가요.
// 캐싱 규칙
// · 앱 파일(FILES): 현재 워커의 버전으로 고정. 새 배포는 새 워커의 설치가 완료된 뒤에만 전환합니다.
//   (시험 중 새 HTML·옛 스크립트가 섞이면 화면이 통째로 멈출 수 있어서).
// · 앱과 공개 연습 문서: 현재 버전 저장본 먼저. 약관·개인정보 처리방침·학원 소개는 서버 우선이고, 인터넷이 없으면 저장본.
// · 그 밖의 같은 사이트 파일(pdf 등): 저장본 먼저, 뒤에서 새로 받기. 최근 40개만 보관.
// · 소음 녹음(sounds/*.mp3): 처음 재생할 때 받아 SND에 저장, 그 뒤로는 저장본만 (오프라인에서도 재생).
// · 시험지 도구(vendor/pdfjs): pdf.js 버전별 따로 보관, 저장본 먼저. 앱 파일과 섞지 않아 앱 업데이트 때 다시 받지 않아요.
//   설치 때 본체·한국어 cmap만 미리 받아 두고(실패해도 설치는 계속), 나머지(글꼴·wasm)는 쓸 때 저장.
// · 글꼴(jsDelivr pretendard): 주소에 버전이 있어 한 번 받으면 계속 씀. 정상 응답(200)만 저장.
const V = 'suneung-siljeon-v488', CORE = V + '-core', RUN = V + '-run', FONT = 'suneung-siljeon-font-1', PDFJS = 'suneung-siljeon-pdfjs-6.5.438';
// 소음 녹음: 설치 때 한꺼번에 받지 않고, 처음 재생할 때 받은 것만 저장해 두고 계속 씀(저장본 먼저).
// 앱 버전이 올라가도 지우지 않아요. 녹음 파일을 바꾸면 이 이름의 숫자를 올려요.
const SND = 'suneung-siljeon-sounds-2', SND_PATH = new URL('sounds/', location).pathname;
const FILES = ['index.html', 'intro.html', 'practice.html', 'social.html', 'paper-trial.html', 'worksheet.html', 'packets.html', 'return.html', 'timer.html', '2028.html', 'classroom.html', 'academy.html', 'terms.html', 'privacy.html', 'styles.css', 'invite.html', 'omr.html', 'sound.html', 'handout.html', 'js/config.js', 'js/core/csv.js', 'js/core/entry.js', 'js/core/motion.js', 'js/core/origin-move.js', 'js/core/pool.js', 'js/core/router.js', 'js/core/state.js', 'js/core/store.js', 'js/core/theme.js', 'js/core/ui.js', 'js/core/util.js', 'js/domain/academy-book.js', 'js/domain/academy-check.js', 'js/domain/academy-demo.js', 'js/domain/academy-impact.js', 'js/domain/academy-key-table.js', 'js/domain/academy-key.js', 'js/domain/academy-lesson.js', 'js/domain/academy-move.js', 'js/domain/academy-paste.js', 'js/domain/academy-personal.js', 'js/domain/academy-sms.js', 'js/domain/academy.js', 'js/domain/answer-key.js', 'js/domain/cardquiz.js', 'js/domain/course.js', 'js/domain/data.js', 'js/domain/migrate.js', 'js/domain/model.js', 'js/domain/photo.js', 'js/domain/workbook.js', 'js/exam/candidate.js', 'js/exam/clock-grade.js', 'js/exam/coach.js', 'js/exam/draft.js', 'js/exam/grade-commit.js', 'js/exam/guard.js', 'js/exam/ink.js', 'js/exam/key-page.js', 'js/exam/local-key.js', 'js/exam/namegrid.js', 'js/exam/next-date.js', 'js/exam/omr-form.js', 'js/exam/omr-view.js', 'js/exam/omr.js', 'js/exam/paper-marks.js', 'js/exam/paperfiles.js', 'js/exam/reflect.js', 'js/exam/result-card.js', 'js/exam/resume.js', 'js/exam/scan-manual.js', 'js/exam/scan.js', 'js/exam/score-file.js', 'js/exam/score-input.js', 'js/exam/score.js', 'js/exam/session.js', 'js/exam/setup.js', 'js/exam/timed-paper.js', 'js/exam/timing.js', 'js/lib/academy-followup.js', 'js/lib/academy-original.js', 'js/lib/academy-roster-copy.js', 'js/lib/academy.js', 'js/lib/account-task.js', 'js/lib/account.js', 'js/lib/analysis-record-import.js', 'js/lib/backup-data.js', 'js/lib/broadcast.js', 'js/lib/calendar-day.js', 'js/lib/clean-record.js', 'js/lib/clinic-panel.js', 'js/lib/clinic-plan.js', 'js/lib/clinic-sheet.js', 'js/lib/clip-basket.js', 'js/lib/clip-batch.js', 'js/lib/clip-document.js', 'js/lib/clip-example.js', 'js/lib/clip-find.js', 'js/lib/clip-layout.js', 'js/lib/clip-locate.js', 'js/lib/clip-map.js', 'js/lib/clip-numbers.js', 'js/lib/clip-personal.js', 'js/lib/clip-print.js', 'js/lib/clip-proof.js', 'js/lib/clip-select.js', 'js/lib/clip-sheet.js', 'js/lib/clip-surface.js', 'js/lib/clip-transfer.js', 'js/lib/clip-ui.js', 'js/lib/consult-data.js', 'js/lib/custom-exam.js', 'js/lib/device-db.js', 'js/lib/exam-audio.js', 'js/lib/exam-record.js', 'js/lib/exam-recordings.js', 'js/lib/merge-kv.js', 'js/lib/merge-record.js', 'js/lib/noise-effects.js', 'js/lib/noise-synth.js', 'js/lib/noise.js', 'js/lib/note-memo-recovery.js', 'js/lib/note-record.js', 'js/lib/omrsheet.js', 'js/lib/packet-return.js', 'js/lib/packet-slip.js', 'js/lib/paper-clock.js', 'js/lib/paper-retry-sheet.js', 'js/lib/paper.js', 'js/lib/pomo-clock.js', 'js/lib/practice-items.js', 'js/lib/practice-voice.js', 'js/lib/qr.js', 'js/lib/recent-paper.js', 'js/lib/record-diagnostics.js', 'js/lib/recording-fingerprints.js', 'js/lib/room.js', 'js/lib/sharecard.js', 'js/lib/study-ledger.js', 'js/lib/sync-kv.js', 'js/lib/timed-paper.js', 'js/lib/workbook-key.js', 'js/lib/workbook-paper.js', 'js/lib/workbook-return.js', 'js/lib/workbook-sample.js', 'js/lib/workbook.js', 'js/main.js', 'js/services/ai-notice.js', 'js/services/ai.js', 'js/services/broadcast-panel.js', 'js/services/device.js', 'js/services/followup.js', 'js/services/noise-mixer.js', 'js/services/sound.js', 'js/views/academy-book.js', 'js/views/academy-clinic.js', 'js/views/academy-clip.js', 'js/views/academy-copy.js', 'js/views/academy-crowd.js', 'js/views/academy-demo-key.js', 'js/views/academy-demo-packet.js', 'js/views/academy-demo.js', 'js/views/academy-demoscan.js', 'js/views/academy-exam.js', 'js/views/academy-followup.js', 'js/views/academy-grade.js', 'js/views/academy-impact.js', 'js/views/academy-key-table.js', 'js/views/academy-lesson.js', 'js/views/academy-move.js', 'js/views/academy-original-clip.js', 'js/views/academy-original-print.js', 'js/views/academy-original.js', 'js/views/academy-parent.js', 'js/views/academy-paste.js', 'js/views/academy-retest-draft.js', 'js/views/academy-retest-numbers.js', 'js/views/academy-retest-print.js', 'js/views/academy-retests.js', 'js/views/academy-return.js', 'js/views/academy-review.js', 'js/views/academy-roster.js', 'js/views/academy-sheet.js', 'js/views/academy-slips.js', 'js/views/academy-template.js', 'js/views/academy-types.js', 'js/views/academy.js', 'js/views/account-settings.js', 'js/views/account.js', 'js/views/ai-hub.js', 'js/views/card-library.js', 'js/views/card-quiz.js', 'js/views/cards.js', 'js/views/challenge.js', 'js/views/consult-paper.js', 'js/views/consult-sheet.js', 'js/views/course.js', 'js/views/exam-compare.js', 'js/views/feat/ai.js', 'js/views/feat/ai2.js', 'js/views/feat/exam.js', 'js/views/feat/exam2.js', 'js/views/feat/learn.js', 'js/views/feat/life.js', 'js/views/feat/life2.js', 'js/views/feat/study.js', 'js/views/feat/study2.js', 'js/views/feat/study3.js', 'js/views/feat/weekly.js', 'js/views/goals.js', 'js/views/home.js', 'js/views/lap-compare.js', 'js/views/noise.js', 'js/views/note-paper.js', 'js/views/note-series.js', 'js/views/notes.js', 'js/views/photo.js', 'js/views/plus.js', 'js/views/print.js', 'js/views/records.js', 'js/views/report.js', 'js/views/room.js', 'js/views/study.js', 'js/views/tools.js', 'js/views/welcome.js', 'js/views/workbook-add.js', 'js/views/workbook-clip.js', 'js/views/workbook-entry.js', 'js/views/workbook-focus.js', 'js/views/workbook-key.js', 'js/views/workbook-mark.js', 'js/views/workbook-original.js', 'js/views/workbook-paper.js', 'js/views/workbook-retest.js', 'js/views/workbook-return.js', 'js/views/workbook-solve.js', 'js/views/workbook-verify.js', 'js/views/workbook.js', 'js/widgets/mascot3d.js', 'js/widgets/penguin.js', 'js/widgets/proctor.js', 'js/widgets/stats-parts.js', 'js/widgets/stats.js', 'js/widgets/watch.js', 'intro/grade-time.js', 'intro/handout.js', 'intro/omr-print.js', 'intro/omr-sheet.js', 'intro/print-help.js', 'intro/page.css', 'intro/sound-page.js', 'intro/timer.css', 'intro/timer.js', 'intro/timer-room.js', 'intro/timer-review.js', 'intro/clock-mark.js', 'intro/clock-compare.js', 'intro/clock-compare.css', 'intro/clock-key.js', 'intro/clock-key.css', 'intro/clock-key-pdf.js', 'intro/clock-pad.js', 'intro/clock-pad.css', 'css/paper-retry-sheet.css', 'intro/intro.css', 'intro/layout.css', 'intro/hero.css', 'intro/intro.js', 'intro/retry-demo.js', 'intro/retry-demo.css', 'intro/practice.js', 'intro/practice-items.js', 'intro/practice.css', 'intro/social.js', 'intro/social.css', 'intro/social-data.js', 'intro/social-paper.js', 'intro/social-question.js', 'intro/social-question.css', 'intro/retry-round.js', 'intro/paper-trial.css', 'intro/paper-trial.js', 'intro/worksheet.js', 'intro/worksheet.css', 'intro/packets.js', 'intro/packet-print.js', 'intro/packets.css', 'intro/packet-input.js', 'intro/packet-list.js', 'intro/packet-list.css', 'intro/return.js', 'intro/return-grade.js', 'intro/return-grade-view.js', 'intro/return-grade.css', 'intro/return.css', 'intro/return-report.js', 'intro/return-report.css', 'css/clip-sheet.css', 'css/clip-print.css', 'css/packet-slip.css', 'css/clinic-panel.css', 'css/clinic-sheet.css', 'intro/paper-trial-flow.js', 'intro/paper-trial-practice.js', 'intro/paper-art.js', 'intro/paper.css', 'intro/consult.css', 'intro/contact.js', 'intro/public-page.js', 'intro/plan.css', 'intro/plan.js', 'intro/qr.js', 'intro/stage.js', 'intro/today.js', 'intro/plan-image.js', 'intro/art-save.js', 'intro/trial-audio.js', 'css/exam.css', 'css/timed-paper.css', 'css/note-paper.css', 'css/key-page.css', 'css/paper-marks.css', 'css/auth.css', 'css/academy.css', 'css/academy-original.css', 'css/stats.css', 'css/feat-study.css', 'css/feat-exam.css', 'css/feat-life.css', 'css/feat-ai.css', 'css/feat-learn.css', 'css/feat-study2.css', 'css/plus.css', 'css/consult-sheet.css', 'css/feat-weekly.css', 'css/room.css', 'css/course.css', 'css/theme.css', 'css/exam-stage.css', 'css/sound-studio.css', 'css/broadcast.css', 'css/learn-home.css', 'css/access.css', 'css/motion.css', 'css/notes.css', 'manifest.webmanifest', 'icons/logo.svg', 'img/mascot/base-256.webp', 'img/mascot/cheer-256.webp', 'img/mascot/cheer-512.webp', 'img/mascot/mark.webp', 'img/exam-morning.webp', 'img/first-period.webp', 'img/exam-watch.webp', 'img/exam-hand.webp', 'img/exam-proctor.webp', 'img/exam-paper.webp', 'img/mascot/base-128.webp', 'img/mascot/think-128.webp', 'data/course-reco.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/wordmark.svg', 'css/brand.css', 'css/omr-form.css', 'css/omr-fit.css', 'css/tidy.css', 'css/ai-transfer.css', 'css/workbook.css', 'css/workbook-paper.css', 'css/workbook-return.css', 'css/legal.css', 'img/mascot/clock.webp', 'img/kok-classroom.webp', 'img/kok-classroom-720.webp', 'img/mascot/think-256.webp', 'img/mascot/think-512.webp', 'img/mascot/happy-256.webp', 'img/mascot/happy-512.webp', 'img/mascot/base-512.webp', 'img/mascot/cheer-128.webp', 'img/mascot/happy-128.webp', 'icons/lockup.svg'];
// 있으면 같이 저장할 아이콘(#7에서 추가). 아직 없는 파일이어도 설치가 실패하지 않게 하나씩 받고 실패는 무시해요.
// 안내방송 음성(#9): 시험 중 처음 나올 때 오프라인일 수 있어 설치 때 SND에 미리 받아 둬요(실패해도 설치는 계속).
const BCAST = [
  'sounds/practice/math-in.mp3', 'sounds/practice/eng-in.mp3', 'sounds/practice/hist-in.mp3', 'sounds/practice/lang2-in.mp3',
  'sounds/practice/after-end.mp3', 'sounds/practice/after-pre.mp3', 'sounds/practice/after-ready.mp3',
  'sounds/page1.mp3', 'sounds/page2.mp3', 'sounds/page3.mp3',
  'sounds/proctor-sign.mp3', 'sounds/step1.mp3', 'sounds/step2.mp3', 'sounds/step3.mp3', 'sounds/step4.mp3',
  'sounds/page4.mp3', 'sounds/practice/choice-end.mp3', 'sounds/practice/choice-pre.mp3',
  'sounds/practice/choice-ready.mp3', 'sounds/practice/choice-start.mp3', 'sounds/practice/common-w10.mp3',
  'sounds/practice/common-w5.mp3', 'sounds/practice/eng-end.mp3', 'sounds/practice/eng-lis.mp3',
  'sounds/practice/eng-pre.mp3', 'sounds/practice/eng-ready.mp3', 'sounds/practice/hist-end.mp3',
  'sounds/practice/hist-pre.mp3', 'sounds/practice/hist-ready.mp3', 'sounds/practice/hist-start.mp3',
  'sounds/practice/kor-end.mp3', 'sounds/practice/kor-in.mp3', 'sounds/practice/kor-pre.mp3',
  'sounds/practice/kor-ready.mp3', 'sounds/practice/kor-start.mp3', 'sounds/practice/lang2-end.mp3',
  'sounds/practice/lang2-pre.mp3', 'sounds/practice/lang2-ready.mp3', 'sounds/practice/lang2-start.mp3',
  'sounds/practice/math-end.mp3', 'sounds/practice/math-pre.mp3', 'sounds/practice/math-ready.mp3',
  'sounds/practice/math-start.mp3', 'sounds/practice/school-end.mp3', 'sounds/practice/school-ready.mp3',
  'sounds/practice/school-start.mp3', 'sounds/practice/science-end.mp3', 'sounds/practice/science-pre.mp3',
  'sounds/practice/science-ready.mp3', 'sounds/practice/science-start.mp3', 'sounds/practice/social-end.mp3',
  'sounds/practice/social-pre.mp3', 'sounds/practice/social-ready.mp3', 'sounds/practice/social-start.mp3',
];
const PDFJS_PRE = ['pdf.min.mjs', 'pdf.worker.min.mjs', 'cmaps/UniKS-UCS2-H.bcmap', 'cmaps/UniKS-UTF16-H.bcmap', 'cmaps/KSCms-UHC-H.bcmap', 'cmaps/Adobe-Korea1-UCS2.bcmap', 'cmaps/Adobe-Korea1-2.bcmap'].map(f => 'vendor/pdfjs/' + f);
const OPTIONAL = ['handouts/social-reading.pdf', 'handouts/social-sheet.pdf', 'handouts/social-key.pdf', 'handouts/social-solutions.pdf', 'handouts/english-review.pdf', 'handouts/math-practice.pdf', 'handouts/math-key.pdf', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.ico', 'img/mascot/mark-256.webp'];
const abs = f => new URL(f, location).href;
const CORE_URLS = new Set([...FILES, ...OPTIONAL].map(abs)), SHELL = abs('index.html'), ROOT = new URL('./', location).pathname;
// 항상 서버에 확인하되, 방금 화면이 받은 파일이나 지난 버전과 같은 파일은 304로 끝나 다시 내려받지 않습니다.
const fresh = f => new Request(abs(f), { cache: 'no-cache' });
// 200만 저장: 오류·불투명(opaque)·부분(206) 응답은 저장하면 굳어 버리거나 put이 실패해요.
const good = r => !!r && r.status === 200 && r.type !== 'opaque';
const save = (name, key, res) => {
  if (!good(res)) return Promise.resolve();
  const cp = res.clone();
  return caches.open(name).then(c => c.put(key, cp)).then(() => (name === RUN ? trim(name, 40) : 0)).catch(() => {});
};
const trim = (name, max) => caches.open(name).then(c => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - max)).map(k => c.delete(k)))));
// 응답이 200이어도 오류 문서나 끊긴 이미지를 오프라인용으로 저장하지 않습니다.
async function coreGood(file, res) {
  if (!good(res)) return false;
  const type = res.headers.get('content-type') || '';
  if (file.endsWith('.js')) return /(?:javascript|ecmascript)/i.test(type);
  if (file.endsWith('.css')) return /^text\/css/i.test(type);
  if (file.endsWith('.html')) return /^text\/html/i.test(type);
  if (file.endsWith('.pdf')) {
    if (!/^(?:application\/pdf|(?:application|binary)\/octet-stream)\b/i.test(type)) return false;
    const data = new Uint8Array(await res.clone().arrayBuffer());
    return data.length > 10 && String.fromCharCode(...data.subarray(0, 5)) === '%PDF-';
  }
  if (file.endsWith('.webp')) {
    if (!/^(?:image\/webp|(?:application|binary)\/octet-stream)$/i.test(type.split(';')[0].trim())) return false;
    // 실제 파일을 복제해 헤더와 크기만 대조합니다. 화소 전체를 풀어 휴대폰 메모리를 쓰지 않습니다.
    const data = await res.clone().arrayBuffer();
    if (data.byteLength < 20) return false;
    const text = String.fromCharCode(...new Uint8Array(data, 0, 16));
    return text.startsWith('RIFF') && /^WEBPVP8[ LX]$/.test(text.slice(8)) &&
      new DataView(data).getUint32(4, true) + 8 === data.byteLength;
  }
  return true;
}
// 리다이렉트를 거친 저장본은 페이지 이동 응답으로 쓰면 브라우저가 거부해서 새 응답으로 감싸요.
const plain = r => (r && r.redirected && typeof Response === 'function' ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers }) : r);

const validAudio = res => good(res) && res.headers.get('Content-Type')?.toLowerCase().startsWith('audio/');
async function preBroadcast() {
  const cache = await caches.open(SND);
  let i = 0;
  // 설치 중 작은 음원 40여 개를 한꺼번에 요청하지 않습니다. 한 파일의 실패가 나머지를 막지 않습니다.
  async function next() {
    while (i < BCAST.length) {
      const url = abs(BCAST[i++]);
      try {
        if (!validAudio(await cache.match(url))) {
          const res = await fetch(url);
          if (validAudio(res)) await cache.put(url, res);
        }
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: 4 }, next));
}
// An HTTP 200 HTML error page must not become a permanent PDF.js asset.
// Validate the cached hit too, so profiles affected by an older worker heal.
function pdfGood(file, res) {
  if (!good(res)) return false;
  const pathname = new URL(typeof file === 'string' ? file : file.url, location).pathname;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const binary = type === 'application/octet-stream' || type === 'binary/octet-stream';
  if (/\.m?js$/.test(pathname)) return /^(?:application|text)\/(?:javascript|ecmascript)$/.test(type);
  if (pathname.endsWith('.wasm')) return type === 'application/wasm' || binary;
  if (pathname.endsWith('.bcmap')) return binary;
  if (pathname.endsWith('.icc')) return binary || ['application/vnd.iccprofile','application/x-iccprofile'].includes(type);
  if (pathname.endsWith('.pfb')) return binary || ['application/x-font-type1','application/font-type1'].includes(type);
  if (pathname.endsWith('.ttf')) return binary || ['font/ttf','application/x-font-ttf','application/font-sfnt','application/x-font-truetype'].includes(type);
  return /\/(?:LICENSE[^/]*|VERSION)$/.test(pathname) && type === 'text/plain';
}
async function pdfCached(cache, key) {
  const hit = await cache.match(key);
  if (pdfGood(key, hit)) return hit;
  if (hit) await cache.delete(key).catch(() => {});
  return null;
}
const prePdf = async () => {
  try {
    const cache = await caches.open(PDFJS);
    await Promise.all(PDFJS_PRE.map(async f => {
      try {
        const key = abs(f);
        if (await pdfCached(cache, key)) return;
        const res = await fetch(fresh(f));
        if (pdfGood(key, res)) await cache.put(key, res);
      } catch {}
    }));
  } catch {}
};
async function install() {
  // 같은 버전을 다시 설치할 때는 현재 워커도 이 저장소에서 페이지를 꺼내고 있습니다.
  const existing = await caches.has(CORE);
  const core = await caches.open(CORE);
  async function cacheFile(f) {
    const key = abs(f);
    if (existing && await coreGood(f, await core.match(key))) return;
    const res = await fetch(fresh(f));
    if (!await coreGood(f, res)) throw new Error('incomplete core version: ' + f);
    await core.put(key, res);
  }
  let i = 0, stopped = false;
  async function next() {
    try {
      while (!stopped && i < FILES.length) await cacheFile(FILES[i++]);
    } catch (error) {
      stopped = true;
      throw error;
    }
  }
  const outcomes = await Promise.allSettled(Array.from({ length: 4 }, next));
  const failed = outcomes.find(r => r.status === 'rejected');
  if (failed) {
    if (!existing) await caches.delete(CORE);
    throw failed.reason;
  }
  await Promise.allSettled(OPTIONAL.map(cacheFile));
  await preBroadcast();
}
// SPA에서 창 주소만 보면 시험을 시작한 뒤에도 설정 화면으로 보일 수 있습니다.
// 열려 있는 모든 탭에 확인합니다. 응답할 수 없는 이전 버전은 창을 닫을 때까지 기다립니다.
function readyToUpdate(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = value => { clearTimeout(timer); channel.port1.close(); resolve(value); };
    const timer = setTimeout(() => finish(false), 1500);
    channel.port1.onmessage = e => finish(e.data === true);
    try { client.postMessage({ type: 'md-update-ready', keepEntry: true }, [channel.port2]); }
    catch { finish(false); }
  });
}
// 이전 버전은 진입 직후에도 교체를 요청하고 controllerchange에서 문서를 다시 엽니다.
// 앱이 보이는 동안에는 설치만 마칩니다. 작업을 마치거나 창을 가리면 다시 확인합니다.
function visibleApp(client) {
  if (client.visibilityState !== 'visible') return false;
  const path = new URL(client.url).pathname;
  return path === ROOT || path === ROOT + 'index.html';
}
async function activateWhenReady(afterTask = false) {
  if (self.registration.active) {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!afterTask && windows.some(visibleApp)) return;
    if (!(await Promise.all(windows.map(readyToUpdate))).every(Boolean)) return;
  }
  await self.skipWaiting();
}
self.addEventListener('install', e => e.waitUntil(Promise.all([prePdf(), install()]).then(() => activateWhenReady())));
// 공개 연습 페이지에서만 쓰는 저장 확인입니다. 계정이나 시험 기록은 읽지 않습니다.
async function publicCache() {
  const core = await caches.open(CORE), audio = await caches.open(SND);
  const paths = new Set((await core.keys()).map(req => req.url));
  // 파일 이름만 남아 있거나 오디오 대신 오류 HTML이 저장된 경우도 빠진 소리로 처리합니다.
  const soundFiles = async () => (await Promise.all(BCAST.map(async f => validAudio(await audio.match(abs(f)))))).every(Boolean);
  let complete = await soundFiles();
  if (navigator.onLine && !complete) {
    await preBroadcast();
    complete = await soundFiles();
  }
  return {
    core: FILES.every(f => paths.has(abs(f))),
    audio: complete,
  };
}
self.addEventListener('message', e => {
  if (e.data?.type === 'md-public-cache' && e.ports?.[0]) {
    e.waitUntil(publicCache().catch(() => null).then(report => e.ports[0].postMessage(report)));
  }
  if (e.data?.type === 'md-check-update') e.waitUntil(activateWhenReady(e.data.afterTask === true));
});
// 기존 설치에서 내려받은 소음·글꼴·PDF 도구는 오프라인에서도 이어 씁니다.
async function activateCaches() {
  const keep = new Set([CORE, RUN, FONT, SND, PDFJS]);
  for (const key of await caches.keys()) {
    if (keep.has(key)) continue;
    const target = key.replace(/^markingday-/, 'suneung-siljeon-');
    if ([FONT, SND, PDFJS].includes(target)) {
      try {
        const from = await caches.open(key), to = await caches.open(target);
        for (const req of await from.keys()) {
          const copy = await from.match(req);
          if (!await to.match(req) && (target !== PDFJS || pdfGood(req, copy))) await to.put(req, copy);
        }
      } catch { continue; } // 공간이 부족하면 원본을 보존하고 다음 업데이트 때 재시도
    } else if (!/^(markingday|suneung-siljeon)-/.test(key)) continue; // 다른 서비스의 캐시는 건드리지 않음
    await caches.delete(key);
  }
  await self.clients.claim();
}
self.addEventListener('activate', e => e.waitUntil(activateCaches()));

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  // 글꼴: CORS로 받아야 상태 코드를 볼 수 있어요(불투명 응답은 오류여도 구별이 안 돼서 저장하면 굳어 버림).
  if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('/pretendard@')) {
    e.respondWith(caches.match(req, { cacheName: FONT }).then(hit => hit || fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' }))
      .then(res => { if (good(res)) e.waitUntil(save(FONT, req.url, res)); return res; })
      .catch(() => fetch(req))));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // 영상의 구간 이동에는 서버의 부분 응답(206)이 필요합니다. 일반 캐시의 전체 파일로 대체하지 않습니다.
  if (req.destination === 'video' || /\.mp4$/i.test(u.pathname)) return;
  if (u.pathname.includes('/vendor/pdfjs/')) {
    e.respondWith(caches.open(PDFJS).then(async cache => {
      const hit = await pdfCached(cache, req);
      if (hit) return hit;
      const res = await fetch(new Request(req, { cache: 'no-cache' }));
      if (pdfGood(req, res)) e.waitUntil(save(PDFJS, req, res));
      return res;
    }));
    return;
  }
  // 소음 녹음: 저장본 먼저, 없으면 받아서 저장 (정상 200만)
  if (u.pathname.startsWith(SND_PATH) && u.pathname.endsWith('.mp3')) {
    e.respondWith(caches.open(SND).then(c => c.match(req, { ignoreSearch: true }).then(hit => validAudio(hit) ? hit : fetch(req).then(res => {
      if (validAudio(res)) { const cp = res.clone(); e.waitUntil(c.put(u.origin + u.pathname, cp).catch(() => {})); }
      return res;
    }))));
    return;
  }
  // 활성 워커가 다른 버전의 HTML이나 스크립트를 가져와 섞지 않도록 캐시 이름을 항상 지정합니다.
  if (req.mode === 'navigate') {
    const shell = u.pathname === ROOT || u.href.split(/[?#]/)[0] === SHELL;
    const doc = ['intro.html', 'practice.html', 'social.html', 'paper-trial.html', 'worksheet.html', 'packets.html', 'return.html', 'timer.html', '2028.html', 'classroom.html', 'invite.html', 'omr.html', 'sound.html', 'handout.html'].find(name => u.pathname === ROOT + name);
    const key = shell ? SHELL : doc ? abs(doc) : null;
    if (key) e.respondWith(caches.match(key, { cacheName: CORE }).then(hit => plain(hit) || fetch(req)));
    else e.respondWith(fetch(req).catch(async () => plain(await caches.match(u.origin + u.pathname, { cacheName: CORE }) || await caches.match(req, { cacheName: RUN }) || await caches.match(SHELL, { cacheName: CORE }))));
    return;
  }
  const path = u.href.split(/[?#]/)[0];
  // 버전 쿼리가 붙은 정적 파일도 그 워커와 함께 설치된 본체 파일을 사용합니다.
  if (CORE_URLS.has(path)) {
    e.respondWith(caches.match(path, { cacheName: CORE }).then(hit => hit || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, { cacheName: RUN }).then(hit => {
    const net = fetch(req).then(async res => { if (!good(res)) return hit || res; await save(RUN, req, res); return res; }).catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});
