// 수능실전 서비스 워커: 한 번 열면 인터넷 없이도 시험·공부·오답노트가 돌아가요.
// 캐싱 규칙
// · 앱 파일(FILES): 저장본으로 바로 띄우고 뒤에서 확인. 하나라도 바뀌었으면 전부 한꺼번에 새로 받아 바꿔요
//   (main.js만 새것이고 data.js는 옛것인 식으로 섞이면 화면이 통째로 멈출 수 있어서).
// · 페이지 이동: 새 버전 먼저, 안 되면 저장본. 앱 화면(./, index.html)일 때만 저장본을 바꿔요.
// · 그 밖의 같은 사이트 파일(pdf 등): 저장본 먼저, 뒤에서 새로 받기. 최근 40개만 보관.
// · 소음 녹음(sounds/*.mp3): 처음 재생할 때 받아 SND에 저장, 그 뒤로는 저장본만 (오프라인에서도 재생).
// · 시험지 도구(vendor/pdfjs): pdf.js 버전별 따로 보관, 저장본 먼저. 앱 파일과 섞지 않아 앱 업데이트 때 다시 받지 않아요.
//   설치 때 본체·한국어 cmap만 미리 받아 두고(실패해도 설치는 계속), 나머지(글꼴·wasm)는 쓸 때 저장.
// · 글꼴(jsDelivr pretendard): 주소에 버전이 있어 한 번 받으면 계속 씀. 정상 응답(200)만 저장.
const V = 'markingday-v175', CORE = V + '-core', RUN = V + '-run', FONT = 'markingday-font-1', PDFJS = 'markingday-pdfjs-6.5.438';
// 소음 녹음: 설치 때 한꺼번에 받지 않고, 처음 재생할 때 받은 것만 저장해 두고 계속 씀(저장본 먼저).
// 앱 버전이 올라가도 지우지 않아요. 녹음 파일을 바꾸면 이 이름의 숫자를 올려요.
const SND = 'markingday-sounds-2', SND_PATH = new URL('sounds/', location).pathname;
const FILES = ['index.html', 'invite.html', 'intro.html', '2028.html', 'classroom.html', 'styles.css', 'js/config.js', 'js/core/csv.js', 'js/core/entry.js', 'js/core/pool.js', 'js/core/router.js', 'js/core/state.js', 'js/core/store.js', 'js/core/theme.js', 'js/core/ui.js', 'js/core/util.js', 'js/domain/academy-book.js', 'js/domain/academy-check.js', 'js/domain/academy-demo.js', 'js/domain/academy-key.js', 'js/domain/academy-move.js', 'js/domain/academy-paste.js', 'js/domain/academy-sms.js', 'js/domain/academy.js', 'js/domain/answer-key.js', 'js/domain/cardquiz.js', 'js/domain/course.js', 'js/domain/data.js', 'js/domain/migrate.js', 'js/domain/model.js', 'js/domain/photo.js', 'js/exam/coach.js', 'js/exam/draft.js', 'js/exam/guard.js', 'js/exam/namegrid.js', 'js/exam/omr.js', 'js/exam/paperfiles.js', 'js/exam/reflect.js', 'js/exam/resume.js', 'js/exam/scan.js', 'js/exam/score.js', 'js/exam/session.js', 'js/exam/setup.js', 'js/exam/timing.js', 'js/lib/academy.js', 'js/lib/account.js', 'js/lib/broadcast.js', 'js/lib/clean-record.js', 'js/lib/exam-audio.js', 'js/lib/exam-recordings.js', 'js/lib/merge-kv.js', 'js/lib/merge-record.js', 'js/lib/noise-effects.js', 'js/lib/noise-synth.js', 'js/lib/noise.js', 'js/lib/omrsheet.js', 'js/lib/paper.js', 'js/lib/practice-voice.js', 'js/lib/room.js', 'js/lib/sharecard.js', 'js/lib/sync-kv.js', 'js/main.js', 'js/services/ai.js', 'js/services/broadcast-panel.js', 'js/services/device.js', 'js/services/noise-mixer.js', 'js/services/sound.js', 'js/views/academy-book.js', 'js/views/academy-copy.js', 'js/views/academy-crowd.js', 'js/views/academy-demo.js', 'js/views/academy-exam.js', 'js/views/academy-move.js', 'js/views/academy-parent.js', 'js/views/academy-paste.js', 'js/views/academy-roster.js', 'js/views/academy-sheet.js', 'js/views/academy-types.js', 'js/views/academy.js', 'js/views/account.js', 'js/views/ai-hub.js', 'js/views/card-quiz.js', 'js/views/cards.js', 'js/views/challenge.js', 'js/views/course.js', 'js/views/drill.js', 'js/views/feat/ai.js', 'js/views/feat/ai2.js', 'js/views/feat/exam.js', 'js/views/feat/exam2.js', 'js/views/feat/learn.js', 'js/views/feat/life.js', 'js/views/feat/life2.js', 'js/views/feat/study.js', 'js/views/feat/study2.js', 'js/views/feat/study3.js', 'js/views/feat/weekly.js', 'js/views/goals.js', 'js/views/home.js', 'js/views/noise.js', 'js/views/notes.js', 'js/views/photo.js', 'js/views/plus.js', 'js/views/print.js', 'js/views/records.js', 'js/views/replay.js', 'js/views/report.js', 'js/views/room.js', 'js/views/study.js', 'js/views/tools.js', 'js/views/welcome.js', 'js/widgets/stats-parts.js', 'js/widgets/stats.js', 'intro/studio.js', 'intro/studio.css', 'manifest.webmanifest', 'icons/lockup.svg', 'intro/intro.css', 'intro/layout.css', 'intro/friends.css', 'intro/classroom.js', 'css/classroom.css', 'intro/30s-omr.pdf', 'intro/intro.js', 'intro/public-page.js', 'intro/plan.css', 'intro/plan.js', 'intro/qr.js', 'intro/plan-image.js', 'intro/trial.css', 'intro/invite.css', 'intro/trial.js', 'intro/trial-audio.js', 'intro/trial-view.js', 'intro/trial-image.js', 'css/exam.css', 'css/auth.css', 'css/academy.css', 'css/stats.css', 'css/feat-study.css', 'css/feat-exam.css', 'css/feat-life.css', 'css/feat-ai.css', 'css/feat-learn.css', 'css/feat-study2.css', 'css/plus.css', 'css/feat-weekly.css', 'css/room.css', 'css/course.css', 'css/theme.css', 'css/exam-stage.css', 'css/sound-studio.css', 'css/broadcast.css', 'css/learn-home.css', 'css/access.css', 'icons/logo.svg', 'icons/wordmark.svg', 'css/brand.css', 'img/mascot/clock.webp', 'img/kok-classroom.webp', 'img/kok-classroom-720.webp', 'img/mascot/think-256.webp', 'img/mascot/think-512.webp', 'img/mascot/happy-256.webp', 'img/mascot/happy-512.webp', 'img/mascot/base-128.webp', 'img/mascot/base-256.webp', 'img/mascot/base-512.webp', 'img/mascot/cheer-128.webp', 'img/mascot/cheer-256.webp', 'img/mascot/cheer-512.webp', 'img/mascot/mark.webp', 'img/exam-morning.webp', 'img/mascot/think-128.webp', 'img/mascot/happy-128.webp', 'data/course-reco.json', 'icons/icon-192.png', 'icons/icon-512.png'];
// 있으면 같이 저장할 아이콘(#7에서 추가). 아직 없는 파일이어도 설치가 실패하지 않게 하나씩 받고 실패는 무시해요.
// 안내방송 음성(#9): 시험 중 처음 나올 때 오프라인일 수 있어 설치 때 SND에 미리 받아 둬요(실패해도 설치는 계속).
const BCAST = [
  'sounds/practice/math-in.mp3', 'sounds/practice/eng-in.mp3', 'sounds/practice/hist-in.mp3', 'sounds/practice/lang2-in.mp3',
  'sounds/practice/after-end.mp3', 'sounds/practice/after-pre.mp3', 'sounds/practice/after-ready.mp3',
  'sounds/page1.mp3', 'sounds/page2.mp3', 'sounds/page3.mp3',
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
const OPTIONAL = ['icons/icon-maskable-192.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.ico'];
const abs = f => new URL(f, location).href;
const CORE_URLS = new Set(FILES.map(abs)), SHELL = abs('index.html'), ROOT = new URL('./', location).pathname;
const fresh = f => new Request(abs(f), { cache: 'reload' });
// 200만 저장: 오류·불투명(opaque)·부분(206) 응답은 저장하면 굳어 버리거나 put이 실패해요.
const good = r => !!r && r.status === 200 && r.type !== 'opaque';
const save = (name, key, res) => {
  if (!good(res)) return Promise.resolve();
  const cp = res.clone();
  return caches.open(name).then(c => c.put(key, cp)).then(() => (name === RUN ? trim(name, 40) : 0)).catch(() => {});
};
const trim = (name, max) => caches.open(name).then(c => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - max)).map(k => c.delete(k)))));
const isHTML = r => /text\/html/.test(r.headers?.get?.('content-type') || '');
// 바뀌었는지: ETag/Last-Modified가 있으면 그것으로, 없으면 내용으로 비교
async function same(a, b) {
  for (const h of ['etag', 'last-modified']) { const x = a.headers?.get?.(h), y = b.headers?.get?.(h); if (x && y) return x === y; }
  try { return (await a.text()) === (await b.text()); } catch { return true; }
}
// 앱 파일 전체를 새로 받아, 모두 정상일 때만 한꺼번에 바꿔 넣어요.
// 저장 공간이 모자라 일부만 바뀌면 새 파일과 옛 파일이 섞여 화면이 안 떠요. 옛것으로 되돌리고, 그것도 안 되면 비워서 서버에서 받게 해요.
async function swap(rs) {
  const c = await caches.open(CORE), keys = FILES.map(abs);
  const olds = await Promise.all(keys.map(k => c.match(k).then(async r => (r ? new Response(await r.arrayBuffer(), { status: r.status, headers: r.headers }) : null))));
  const put = list => Promise.allSettled(list.map((r, i) => (r ? c.put(keys[i], r) : c.delete(keys[i])))).then(x => x.every(y => y.status === 'fulfilled'));
  if (await put(rs)) return true;
  if (!(await put(olds))) await Promise.all(keys.map(k => c.delete(k)));
  return false;
}
let updating = null;
function refreshAll() {
  if (!updating) updating = Promise.all(FILES.map(f => fetch(fresh(f))))
    .then(rs => (rs.every(good) ? swap(rs).then(ok => ok && notify()) : 0))
    .catch(() => {}).finally(() => { updating = null; });
  return updating;
}
// 새 버전을 다 받으면 열린 화면에 알려서 바로 새로고침하게 해요(시험 중이면 시험이 끝난 뒤).
const notify = () => self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'md-updated' }))).catch(() => {});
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
const prePdf = () => caches.open(PDFJS).then(c => Promise.all(PDFJS_PRE.map(f => c.match(abs(f)).then(hit => hit || fetch(abs(f)).then(r => good(r) && c.put(abs(f), r)))))).catch(() => {});
async function install() {
  const core = await caches.open(CORE);
  await core.addAll(FILES.map(fresh));
  await Promise.all(OPTIONAL.map(f => fetch(fresh(f)).then(r => (good(r) ? core.put(abs(f), r) : 0)).catch(() => {})));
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
    try { client.postMessage({ type: 'md-update-ready' }, [channel.port2]); }
    catch { finish(false); }
  });
}
async function activateWhenReady() {
  if (self.registration.active) {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!(await Promise.all(windows.map(readyToUpdate))).every(Boolean)) return;
  }
  await self.skipWaiting();
}
self.addEventListener('install', e => e.waitUntil(Promise.all([prePdf(), install()]).then(activateWhenReady)));
// 공개 연습 페이지에서만 쓰는 저장 확인입니다. 계정이나 시험 기록은 읽지 않습니다.
async function publicCache() {
  const core = await caches.open(CORE), audio = await caches.open(SND);
  const paths = new Set((await core.keys()).map(req => req.url));
  const soundFiles = async () => new Set((await audio.keys()).map(req => req.url));
  let clips = await soundFiles();
  if (navigator.onLine && BCAST.some(f => !clips.has(abs(f)))) {
    await preBroadcast();
    clips = await soundFiles();
  }
  return {
    core: FILES.every(f => paths.has(abs(f))),
    audio: BCAST.every(f => clips.has(abs(f))),
  };
}
self.addEventListener('message', e => {
  if (e.data?.type === 'md-public-cache' && e.ports?.[0]) {
    e.waitUntil(publicCache().catch(() => null).then(report => e.ports[0].postMessage(report)));
  }
  if (e.data?.type === 'md-check-update') e.waitUntil(activateWhenReady());
});
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => ![CORE, RUN, FONT, SND, PDFJS].includes(x)).map(x => caches.delete(x)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  // 글꼴: CORS로 받아야 상태 코드를 볼 수 있어요(불투명 응답은 오류여도 구별이 안 돼서 저장하면 굳어 버림).
  if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('/pretendard@')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' }))
      .then(res => { if (good(res)) e.waitUntil(save(FONT, req.url, res)); return res; })
      .catch(() => fetch(req))));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.includes('/vendor/pdfjs/')) {
    e.respondWith(caches.match(req, { cacheName: PDFJS }).then(hit => hit || fetch(req).then(res => { if (good(res)) e.waitUntil(save(PDFJS, req, res)); return res; })));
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
  // 페이지 이동: 새 버전 먼저. pdf 같은 다른 문서로 이동해도 index.html 저장본을 덮어쓰지 않아요.
  if (req.mode === 'navigate') {
    const shell = u.pathname === ROOT || u.href.split(/[?#]/)[0] === SHELL;
    // 공유한 문제 세트와 과목은 주소에서 읽고, 저장된 동일한 소개 문서를 엽니다.
    const doc = ['intro.html', '2028.html', 'classroom.html', 'invite.html'].find(name => u.pathname === ROOT + name);
    const fallback = shell ? SHELL : doc ? abs(doc) : req;
    e.respondWith(fetch(req).then(res => { if (shell && isHTML(res)) e.waitUntil(save(CORE, SHELL, res)); return res; })
      .catch(() => caches.match(fallback).then(r => plain(r) || caches.match(SHELL).then(plain))));
    return;
  }
  const path = u.href.split(/[?#]/)[0], core = CORE_URLS.has(path);
  // 이전 워커가 새 문서를 열 때만 URL을 구분합니다. 설치한 버전은 오프라인 원본과 같은 키로 찾습니다.
  const key = (u.search === '?v=154' || u.search === '?v=155') && (core || OPTIONAL.some(f => path === abs(f))) ? path : req;
  e.respondWith(caches.match(key).then(hit => {
    const old = hit && core ? hit.clone() : null;
    const net = fetch(req).then(async res => {
      if (!good(res)) return hit || res;
      if (old) { if (!(await same(old, res.clone()))) await refreshAll(); }
      else await save(core ? CORE : RUN, key, res);
      return res;
    }).catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});
