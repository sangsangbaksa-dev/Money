import { onNavigate } from '../core/router.js';
import { ask, toast } from '../core/ui.js';
import { prepSeconds, scriptFor } from '../lib/broadcast.js';
import { announce, announcementTime, dropAudioCache, setBroadcastLevel, silence, warmAnnouncement } from '../lib/exam-audio.js';
import {
  ARCHIVES, importRecordings, importVerifiedRecordingFiles, installed, archiveComplete, prepareRecordings, broadcastLevel, saveLevel,
  preferOriginals, broadcastSource, originalAvailability, onRecordingsChange, selectOriginals, forgetRecordings, recordingFor, hasIntegratedClips, hasRecording,
} from '../lib/exam-recordings.js';
import { setMaster, warmPages } from '../lib/noise.js';
import { stepGain } from '../domain/data.js';
import { examLevels } from './sound.js';

const labels = { start: '본령', pre: '예비령', ready: '준비령', in: '입실 안내', lis: '듣기 안내', w10: '종료 10분 전', w5: '종료 5분 전', end: '종료령', pages: '첫 장 넘김' };
const names = { kor: '국어', math: '수학', eng: '영어', hist: '한국사', tam1: '통합사회', tam2: '통합과학', lang2: '5교시', naesin: '내신' };
const source = 'https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1';
const download = id => 'https://jinhak.gne.go.kr/filedown.do?bbsid=notice&bbsidx=414&fileidx=' + id;
// 시험 체제나 화면을 바꾸어도 같은 기기에서 진행하던 ZIP 확인을 이어받습니다.
let release, pending;
onNavigate(() => release?.());

function packHTML() {
  return `<details class="bc-pack">
    <summary>방송 파일 불러오기</summary>
    <div class="bc-manage" hidden>
      <button type="button" class="bc-switch" role="switch" aria-checked="true">기기 녹음 사용</button>
      <button type="button" class="bc-clear">녹음 삭제</button>
    </div>
    <p><a href="${source}" target="_blank" rel="noopener noreferrer">경남교육청 2021학년도 수능 방송</a>의 원래 목소리와 타종을 유지하면서 현재 연습에 맞는 구간을 재생합니다. 실제 2021학년도 녹음이며 없는 안내는 화면으로 표시합니다.</p>
    <p>ZIP 파일, 압축을 푼 폴더 또는 개별 MP3를 선택하세요. 2028 탐구는 연습 방송에서 통합사회와 통합과학으로 안내합니다. 개인 연습용 편집본에는 합성 음성이 포함됩니다. 이용 조건은 게시한 기관에서 확인하고, 이용할 권한이 있는 파일만 개인 연습에 사용하세요. 파일은 이 기기에만 보관하고 서버에 보내거나 공유하지 않습니다. 합성 음성을 듣지 않으려면 실제 녹음만을 선택하세요.</p>
    <div class="bc-files">${ARCHIVES.map(a => `<a href="${download(a.id)}" rel="noreferrer" target="_blank">${a.label} ZIP ↓</a>`).join('')}
      <input type="file" data-broadcast-zip accept=".zip,application/zip" hidden multiple>
      <button type="button" class="btn">ZIP 파일 선택</button>
    </div>
    <div class="bc-folder"><input type="file" data-broadcast-folder webkitdirectory multiple hidden><button type="button" class="btn">압축 푼 폴더 선택</button><input type="file" data-broadcast-mp3 accept=".mp3,audio/mpeg" multiple hidden><button type="button" class="btn">MP3 파일 선택</button><span>일부 녹음만 불러와도 됩니다. 나머지는 나중에 추가하세요.</span></div>
    <div class="bc-coverage"><b>과목별 원본 보관 현황 (2021학년도)</b><ul></ul><p>분모는 이 자료에서 지원하는 안내 개수입니다. 2028학년도 실제 방송 원고가 아니며, 지원하지 않는 안내는 화면에 표시합니다.</p></div>
    <small role="status"></small>
  </details>`;
}

export function mountBroadcast(root, { levels, form, mode = 'suneung', onState }) {
  release?.();
  const school = mode === 'naesin';
  root.className = 'bc-panel';
  root.innerHTML = `
    <div class="bc-player">
      <button type="button" class="bc-play" aria-label="미리듣기" aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.8a1 1 0 0 1 1.5-.87L20 11.14a1 1 0 0 1 0 1.72L8.5 19.07A1 1 0 0 1 7 18.2Z"/><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
      </button>
      <select class="bc-subject" aria-label="미리 들을 과목"></select>
      <b class="bc-name"></b>
      <select class="bc-cue" aria-label="미리 들을 소리"></select>
    </div>
    <div class="bc-track">
      <span class="bc-time" aria-hidden="true">미리듣기</span><small role="status"></small>
      <button type="button" class="bc-level-btn" aria-expanded="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>
        <span></span>
      </button>
    </div>
    <label class="bc-level" hidden>방송 음량
      <input type="range" aria-label="방송 음량" min="0" max="100" step="5">
    </label>
    ${school ? '' : packHTML()}
  `;
  const q = s => root.querySelector(s);
  const play = q('.bc-play'), menu = q('.bc-cue'), status = q('.bc-track small');
  const subject = q('.bc-subject'), title = q('.bc-name');
  const volume = q('.bc-level input'), level = q('.bc-level-btn');
  const field = k => form?.elements.namedItem(k)?.value;
  const name = id => field('sys') === 'y27' && id.startsWith('tam') ? '탐구 ' + id.slice(-1) : names[id];
  const single = () => school || field('scope') === 'one';
  const full = () => key === 'lang2' ? '제2외국어/한문' : name(key);
  let playing, key, script, failure, ticker, touched = false, loading = false;
  const elapsed = q('.bc-time');
  const position = () => {
    const t = announcementTime();
    if (!t || !playing) return;
    const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    // 타종 뒤 음성을 아직 읽는 중이면 끝 시각이 늦게 늘어납니다. 그동안 경과가 전체를 넘지 않게 합니다.
    const total = Math.ceil(t.total);
    elapsed.textContent = clock(Math.min(t.elapsed, total)) + ' / ' + clock(total);
    play.style.setProperty('--cue-progress', Math.min(100, 100 * t.elapsed / t.total) + '%');
  };
  const end = () => {
    playing = null; clearInterval(ticker);
    elapsed.textContent = '미리듣기';
    play.style.removeProperty('--cue-progress');
    play.setAttribute('aria-pressed', 'false');
    root.classList.remove('is-playing');
    paint();
  };
  const stop = () => { if (playing) { silence(); end(); } };

  function config() {
    const id = menu.value, entry = script.find(x => x.id === (id === 'pages' ? 'start' : id));
    const paper = (levels?.() || examLevels({ noise: field('noise') }))?.paper || 0;
    const voice = id === 'pages' ? 'off' : field('voice') || 'on';
    const source = broadcastSource(key, entry, voice);
    const pages = key !== 'eng' && (id === 'pages' || id === 'start') && !!paper;
    return { entry, paper, voice, source, pages };
  }
  function paint() {
    const { entry, voice, source, pages } = config();
    const quiet = source === 'none' || !broadcastLevel();
    let text = '연습 방송 · 합성 음성';
    if (source === 'recording') text = entry.integrated && voice === 'on' ? '개인 연습 방송 · 녹음과 합성 음성' : voice === 'bell' ? '실제 타종 · 2021학년도' : '실제 녹음 · 2021학년도';
    if (source === 'bell') text = '연습 타종';
    if (quiet) text = pages ? '시험지 넘김' : '화면 안내만';
    if (source === 'none' && voice !== 'off' && !pages) text = voice === 'bell' && !entry?.bell ? '타종 없음 · 화면 안내' : '녹음 없음 · 화면 안내';
    if (voice === 'original' && source === 'none') {
      const reason = originalAvailability(key, entry);
      if (reason === 'checking') text = '교시 원본 확인 중 · 잠시 기다리세요';
      else if (reason === 'storage') text = '녹음 저장소를 읽을 수 없음 · 브라우저 확인';
      else if (reason === 'disabled') text = '녹음 보관 중 · 기기 녹음 사용을 켜세요';
      else if (reason === 'incomplete') text = '교시 녹음 일부 없음 · ZIP 또는 폴더/MP3 다시 불러오기';
      else if (reason === 'archive') text = '교시 원본 없음 · ZIP 또는 폴더/MP3 불러오기';
      else text = '이 안내의 원본 없음 · 화면 안내';
      if (pages) text += ' · 시험지 넘김';
    }
    if (voice !== 'off' && voice !== 'original' && (voice !== 'bell' || entry?.bell)) {
      const reason = originalAvailability(key, entry);
      if (reason === 'incomplete' && !(entry.integrated && voice === 'on')) text = (source === 'bell' ? '원본 일부 없음 · 연습 타종' : '원본 일부 없음 · 화면 안내') + ' · ZIP/폴더/MP3 다시 불러오기';
      else if (voice === 'on' && source === 'none' && reason === 'cue') text = '이 안내의 원본 없음 · 화면 안내';
    }
    if (menu.value === 'pages' && !pages) text = '시험지 넘김 소리를 켜세요.';
    else if (source !== 'none' && !broadcastLevel()) text = pages ? '시험지 넘김 · 방송 음소거' : '방송 음소거';
    // 음량을 끄는 동안 같은 문구를 다시 쓰면 화면낭독기가 상태를 거듭 읽습니다. 바뀔 때만 씁니다.
    if (status.textContent !== (failure || text)) status.textContent = failure || text;
    status.dataset.real = !quiet && source === 'recording' && !failure ? '1' : '0';
    play.disabled = loading || (!playing && quiet && !pages);
    play.setAttribute('aria-label', playing ? '미리듣기 정지' : full() + ' ' + labels[menu.value] + ' 미리듣기');
    volume.value = broadcastLevel();
    level.querySelector('span').textContent = volume.value + '%';
    level.setAttribute('aria-label', '방송 음량 ' + volume.value + '% 조절');
    if (!school) {
      const have = ARCHIVES.filter(a => installed(a.id)).map(a => a.label + (archiveComplete(a.id) ? '' : ' (일부)'));
      if (hasIntegratedClips()) have.push('2028 탐구 연습');
      q('summary').textContent = loading ? '방송 확인 중' : have.length ? (preferOriginals() ? '녹음 사용 중' : '녹음 보관 중') + ' · ' + have.join(' · ') : '방송 파일 불러오기';
      q('.bc-manage').hidden = !have.length;
      q('.bc-switch').setAttribute('aria-checked', String(preferOriginals()));
      const coverage = Object.keys(names).filter(k => k !== 'naesin').map(k => {
        const tracks = scriptFor(k, field('sys')).map(entry => recordingFor(k, entry.id)).filter(Boolean);
        const count = tracks.filter(hasRecording).length;
        return '<li data-key="' + k + '"><span>' + name(k) + '</span><strong>' + count + '/' + tracks.length + '</strong></li>';
      }).join('');
      q('.bc-coverage ul').innerHTML = coverage;
    }
    onState?.();
  }
  function sync() {
    stop(); failure = '';
    // 하루 전체의 미리듣기 선택은 실제로 응시할 시험 범위를 바꾸지 않습니다.
    const scope = field('scope');
    const choices = scope === 'fourth' ? ['hist', 'tam1', 'tam2']
      : Object.keys(names).filter(k => k !== 'naesin' && (scope !== 'day' || k !== 'lang2'));
    const prevSubject = choices.includes(subject.value) ? subject.value : choices[0];
    key = school ? 'naesin' : single() ? field('subject') : prevSubject;
    subject.hidden = single(); title.hidden = !single();
    subject.innerHTML = choices.map(k => `<option value="${k}">${name(k)}</option>`).join('');
    subject.value = key;
    title.textContent = name(key);
    script = scriptFor(key, field('sys'));
    const ids = Object.keys(labels).filter(id => id === 'pages' ? key !== 'eng' : !(key === 'eng' && id === 'start') && script.some(x => x.id === id));
    const prev = menu.value;
    menu.innerHTML = ids.map(id => `<option value="${id}">${labels[id]}</option>`).join('');
    menu.value = ids.includes(prev) ? prev : key === 'eng' ? 'lis' : 'start';
    // 영어는 본령이 없습니다. 듣기 안내 음원이 없는 설정에서는 준비령을 먼저 제시합니다.
    if (key === 'eng' && menu.value === 'lis' && field('voice') !== 'off' && config().source === 'none') menu.value = 'ready';
    paint();
  }
  const paperInput = document.getElementById('ss-paper');
  const changed = () => { stop(); failure = ''; paint(); };
  paperInput?.addEventListener('input', changed);
  subject.onchange = sync;
  menu.onchange = changed;
  const change = e => {
    if (['sys', 'scope', 'subject', 'noise', 'voice'].includes(e.target.name)) sync();
    if (touched && e.target.name) prime();
  };
  form?.addEventListener('change', change);
  level.onclick = () => {
    const row = q('.bc-level');
    row.hidden = !row.hidden;
    level.setAttribute('aria-expanded', String(!row.hidden));
    if (!row.hidden) volume.focus({ preventScroll: true });
  };
  volume.oninput = () => { setBroadcastLevel(+volume.value); paint(); };
  volume.onchange = () => saveLevel().catch(() => toast('방송 음량을 저장하지 못했습니다. 이번에만 적용합니다.'));
  play.onclick = async () => {
    if (playing) return stop();
    const { entry, paper, voice } = config();
    if (!entry) return;
    failure = '';
    setMaster(stepGain());
    const now = playing = announce(key, entry, { voice, paper, onFallback: note => {
      if (playing === now) { failure = note; paint(); }
    } });
    play.setAttribute('aria-pressed', 'true');
    root.classList.add('is-playing'); paint();
    elapsed.textContent = '재생 중';
    ticker = setInterval(position, 150);
    await now;
    if (playing === now) end();
  };
  sync();
  if (!school) {
    const file = q('[data-broadcast-zip]'), folder = q('[data-broadcast-folder]'), mp3 = q('[data-broadcast-mp3]'), choose = q('.bc-files button'), [folderChoose, mp3Choose] = q('.bc-folder').querySelectorAll('button'), info = q('.bc-pack > small');
    const toggle = q('.bc-switch'), clear = q('.bc-clear');
    const submit = form?.querySelector('[type=submit]');
    const startLabel = submit?.innerHTML;
    let held;
    function busy(value) {
      loading = value;
      // 누른 버튼이 잠시 꺼지면 포커스가 페이지 처음으로 빠집니다. 끝나면 그 버튼으로 돌려놓습니다.
      if (value) held = root.contains(document.activeElement) ? document.activeElement : null;
      choose.disabled = folderChoose.disabled = mp3Choose.disabled = toggle.disabled = clear.disabled = value;
      if (submit) {
        submit.disabled = value;
        if (value) submit.textContent = '방송 확인 중';
        else submit.innerHTML = startLabel;
      }
      root.setAttribute('aria-busy', String(value));
      paint();
      const lost = !document.activeElement || document.activeElement === document.body;
      if (!value && lost && held?.isConnected && !held.disabled) held.focus({ preventScroll: true });
    }
    async function follow(request) {
      info.textContent = '방송 녹음을 확인하고 있습니다.';
      busy(true);
      try {
        const message = await request;
        if (root.isConnected) { info.textContent = message; sync(); if (touched) prime(); }
      } catch (e) {
        if (!root.isConnected) return;
        q('.bc-pack').open = true;
        info.textContent = e?.name === 'Error' && e.message ? e.message : '녹음 설정을 저장하지 못했습니다. 브라우저와 저장 공간을 확인해 주세요.';
      } finally { if (root.isConnected) busy(false); }
    }
    function manage(work, message) {
      if (pending) return;
      stop();
      pending = Promise.resolve().then(work).then(result => {
        dropAudioCache();
        return typeof message === 'function' ? message(result) : message;
      }).finally(() => { pending = null; });
      return follow(pending);
    }
    if (pending) follow(pending);
    choose.onclick = () => file.click();
    file.onchange = async () => {
      if (!file.files.length) return;
      const selected = [...file.files]; file.value = '';
      await manage(() => importRecordings(selected), '교시별 녹음을 저장했습니다. 미리듣기로 확인하세요.');
    };
    folderChoose.onclick = () => folder.click();
    mp3Choose.onclick = () => mp3.click();
    const importMp3 = async input => {
      if (!input.files.length) return;
      const selected = [...input.files]; input.value = '';
      await manage(() => importVerifiedRecordingFiles(selected, ({ count, unmatched }) =>
        root.isConnected && ask(`확인된 MP3 ${count}개만 저장하시겠습니까? 원본을 확인하지 못한 ${unmatched}개는 저장하거나 사용하지 않습니다. 기존 녹음은 유지됩니다.`,
          '검증된 원본만 저장', '취소')),
        result => result.cancelled ? '원본 저장을 취소했습니다. 기존 녹음은 유지됩니다.'
          : 'MP3 ' + result.count + '개를 저장했습니다.' + (result.unmatched ? ' 확인하지 못한 ' + result.unmatched + '개는 제외했습니다.' : '') +
            (result.unsupported ? ' 지원 범위 밖 ' + result.unsupported + '개는 제외했습니다.' : '') + ' 미리듣기로 확인하거나 나머지를 추가하세요.');
    };
    folder.onchange = () => importMp3(folder);
    mp3.onchange = () => importMp3(mp3);
    toggle.onclick = () => {
      const on = !preferOriginals();
      manage(() => selectOriginals(on), on ? '불러온 교시에 방송 파일을 사용합니다.' : '연습 방송을 사용합니다. 녹음은 기기에 보관됩니다.');
    };
    clear.onclick = async () => {
      stop();
      if (!await ask('이 기기에 저장한 방송 파일을 모두 삭제하시겠습니까? 직접 선택한 원본 파일은 그대로 유지됩니다.', '녹음 삭제')) return;
      if (!root.isConnected) return;
      await manage(forgetRecordings, '방송 파일을 삭제했습니다. 연습 방송을 사용합니다.');
      choose.focus();
    };
  }
  function prime() {
    touched = true;
    const { paper } = config();
    if (paper) warmPages();
    if (!form) return;
    const first = single() ? key : field('scope') === 'fourth' ? 'hist' : 'kor';
    const sys = field('sys'), prep = prepSeconds(first, { sys, prep: field('prep') });
    const cue = scriptFor(first, sys).find(x => typeof x.off === 'number' && x.off >= -prep);
    warmAnnouncement(first, cue, field('voice'));
  }
  const unsubscribe = onRecordingsChange(kind => {
    if (!root.isConnected) return;
    if (kind === 'rechecked') {
      // 파일 목록이 같을 때도 다른 탭에서 재저장했을 수 있습니다.
      // 실제 목록 변경으로 간주하거나 미리듣기를 끊지 않고 이전 시험재생 결과만 초기화합니다.
      if (!playing) failure = '';
      paint(); return;
    }
    if (kind !== 'status') failure = '';
    if (kind === 'recordings') sync(); else paint();
  });
  (form || root).addEventListener('pointerdown', prime, { once: true });
  form?.addEventListener('keydown', prime, { once: true });
  prepareRecordings().then(() => {
    if (!root.isConnected) return;
    if (!playing && key === 'eng' && menu.value === 'lis' && config().source === 'none') sync(); else paint();
  });
  const hide = () => { if (document.hidden) stop(); };
  document.addEventListener('visibilitychange', hide);
  // 화면을 떠날 때 noise.js도 같은 정리를 한 번 더 부릅니다. 두 번째 호출은 건너뛰고, 새 패널의 정리 함수는 지우지 않습니다.
  let released = false;
  const own = () => {
    if (released) return;
    released = true;
    if (release === own) release = null;
    (form || root).removeEventListener('pointerdown', prime);
    unsubscribe(); form?.removeEventListener('keydown', prime);
    stop(); paperInput?.removeEventListener('input', changed); form?.removeEventListener('change', change);
    document.removeEventListener('visibilitychange', hide);
  };
  return release = own;
}
