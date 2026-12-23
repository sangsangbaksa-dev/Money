import { SUBJECTS28 } from '../js/domain/data.js';

// 3교시 영어는 본령 없이 듣기로 시작합니다. 본령이 있고 1~10번이 모두 객관식인 영역만 제공합니다.
export const subjects = ['kor', 'math', 'hist', 'tam1', 'tam2', 'lang2'].filter(key => {
  const spec = SUBJECTS28[key];
  return spec?.q >= 10 && !spec.short?.some(n => n <= 10);
});
const title = k => `${SUBJECTS28[k].period}교시 · ${SUBJECTS28[k].name}`;
const choices = [1, 2, 3, 4, 5];
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m-5 0 5-5',
  retry: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v3h4v3m-6 0v-1m6-5v-1',
  link: 'M8 9l-3 3a5 5 0 1 0 7 7l2-2m2-2 3-3a5 5 0 1 0-7-7l-2 2m-2 9 8-8',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  wave: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  stop: 'M6 6h12v12H6z',
  tick: 'M5 12l5 5L20 7',
  dash: 'M5 12h14',
  down: 'm6 9 6 6 6-6',
};
const icon = key => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="${key === 'stop' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;

export const soundLabel = muted => muted ? `${icon('mute')}무음` : `${icon('speaker')}소리 켜짐`;
export const previewLabel = playing => playing ? `${icon('stop')}듣기 중지` : `${icon('wave')}준비 방송 듣기`;

export function shell() {
  return `<div class="tr-top">
      <div class="tr-logo"><img src="icons/logo.svg" width="28" height="28" alt="">마킹데이</div>
      <button type="button" data-act="sound"></button>
      <button type="button" data-act="close" aria-label="체험 닫기">${icon('close')}</button>
    </div>
    <div class="tr-body"></div>`;
}

// 실제 도전의 답은 시작 전까지 보여 주지 않습니다.
function sample() {
  const rows = [2, 5, 3].map((n, i) => `<div class="tr-sample-row">
    <span>0${i + 1}</span><b>${n}</b>${choices.map(v => `<i class="tr-dot${v === n ? ' tr-ink' : ''}">${v}</i>`).join('')}
  </div>`).join('');
  return `<div class="tr-art" aria-hidden="true">
    <div class="tr-paper">
      <div class="tr-lid"><b>OMR 답안지</b><span>마킹 예시</span></div>
      ${rows}
      <div class="tr-edge"></div>
    </div>
  </div>`;
}

export function ready(subject, daily) {
  const options = subjects.map(k => `<option value="${k}" ${subject === k ? 'selected' : ''}>${title(k)}</option>`).join('');
  return `<div class="tr-ready">
    <div class="tr-lead">
      <p class="tr-kicker">2028학년도 수능 · ${daily ? '오늘의 세트' : '공유 세트'}</p>
      <h2 id="tr-title" tabindex="-1">30초 마킹 도전</h2>
      <p class="tr-instructions">시험지 답 10개를 OMR에 옮기세요.<br>30초가 지나면 자동으로 채점합니다.</p>
      <label class="tr-select"><span>과목</span><select aria-label="과목">${options}</select>${icon('down')}</label>
      <button type="button" class="tr-primary" data-act="start">도전 시작 ${icon('arrow')}</button>
      <div class="tr-audio-info">
        <button type="button" data-act="preview">${previewLabel(false)}</button>
        <span>연습 방송 · 합성 음성</span>
      </div>
      <p class="tr-msg" role="status"></p>
    </div>
    ${sample()}
  </div>`;
}

function row(i, answer) {
  const buttons = choices.map(n => `<button type="button" data-pick="${n}" aria-pressed="false" tabindex="-1"
    aria-label="${i + 1}번 문항에 ${n}번 마킹"><span class="tr-dot">${n}</span></button>`).join('');
  return `<div class="tr-row" data-row="${i}" role="group" aria-label="${i + 1}번 문항, 시험지 답 ${answer}번">
    <span aria-hidden="true">${i + 1}</span><b aria-hidden="true">${answer}</b>${buttons}
  </div>`;
}

export function exam(subject, answers) {
  const halves = [0, 5].map(from => `<div class="tr-half">
    <div class="tr-caps" aria-hidden="true"><span>문항</span><span>시험지 답</span><span>OMR 답안지</span></div>
    ${answers.slice(from, from + 5).map((a, i) => row(i + from, a)).join('')}
  </div>`).join('');
  return `<div class="tr-exam">
    <div class="tr-inset">
      <h2 id="tr-title" class="tr-kicker" tabindex="-1">${title(subject)}</h2>
      <div class="tr-clock" role="timer" aria-label="남은 시간">00:30</div>
      <div class="tr-track" aria-hidden="true"><i></i></div>
      <p class="tr-guide">시험지 답을 옮기세요.<br>같은 칸을 다시 누르면 지워집니다.</p>
      <p class="tr-msg" role="status"></p>
    </div>
    <div class="tr-board">${halves}</div>
    <div class="tr-foot">
      <p class="tr-keys"><kbd>1</kbd> ~ <kbd>5</kbd> 마킹 <kbd>↑</kbd> <kbd>↓</kbd> 이동</p>
      <div class="tr-count"><span>마킹</span> <b>0</b><span>/ 10</span></div>
      <button type="button" data-act="finish" class="tr-primary" disabled>마킹 완료 ${icon('tick')}</button>
    </div>
    <span class="tr-live" role="status"></span>
  </div>`;
}

function advice(answers, picks, wrong, blank) {
  if (!wrong.length && !blank.length) return '10문항을 모두 정확히 옮겼습니다. 실전에서도 다섯 문항마다 번호를 확인하세요.';
  for (const i of wrong) {
    const shifted = [-1, 1].find(offset => [i, i + 1, i + 2].every(j => wrong.includes(j) && picks[j] === answers[j + offset]));
    if (shifted) return `${i + 1}번부터 세 문항이 ${shifted < 0 ? '앞' : '뒤'} 문항의 답과 같습니다. 한 칸씩 밀렸는지 확인하세요.`;
  }
  if (blank.length && !wrong.length) return `${blank[0] + 1}번이 비었습니다. 다섯 문항씩 옮긴 뒤 빈칸부터 확인하세요.`;
  const i = wrong[0];
  return `${i + 1}번은 시험지의 ${answers[i]}번을 ${picks[i]}번으로 옮겼습니다. 문항 번호와 답을 짝지어 읽어 보세요.`;
}

function grid(answers, picks) {
  const cells = fn => answers.map((n, i) => fn(n, i)).join('');
  const sign = (n, i) => {
    const [key, label] = !picks[i] ? ['dash', '빈칸'] : n === picks[i] ? ['tick', '일치'] : ['close', '다름'];
    return `<td class="tr-${key}" aria-label="${label}">${icon(key)}</td>`;
  };
  return `<table class="tr-grid" aria-label="문항별 마킹 결과">
    <thead><tr><th scope="col">문항</th>${cells((n, i) => `<th scope="col">${i + 1}</th>`)}</tr></thead>
    <tbody>
      <tr><th scope="row">시험지</th>${cells(n => `<td>${n}</td>`)}</tr>
      <tr><th scope="row">OMR</th>${cells((n, i) => `<td class="${picks[i] && n !== picks[i] ? 'tr-close' : ''}">${picks[i] || '–'}</td>`)}</tr>
      <tr><th scope="row">확인</th>${cells(sign)}</tr>
    </tbody>
  </table>`;
}

// 초대 화면은 옆 사람과 열어도 직전 점수가 보이지 않게 분리합니다.
export function invite(subject) {
  return `<div class="tr-invite">
    <div>
      <p class="tr-kicker">${title(subject)} · 30초 마킹 도전</p>
      <h2 id="tr-title" tabindex="-1">같은 10문항에<br>도전해 보세요</h2>
      <p class="tr-instructions">휴대폰 카메라로 QR을 비춰 보세요.<br>점수와 답은 각자 확인합니다.</p>
    </div>
    <canvas width="360" height="360" role="img" aria-label="같은 세트 도전용 QR 코드"></canvas>
    <button type="button" class="tr-secondary" data-act="back">내 결과로 돌아가기</button>
  </div>`;
}

function compare(count, ms, last) {
  if (!last) return '';
  const diff = count - last.count;
  const saved = Math.round(last.elapsed / 100) - Math.round(ms / 100);
  const change = diff > 0 ? `${diff}개 더 일치` : !diff && count === 10 && saved > 0 ? `${(saved / 10).toFixed(1)}초 단축` : '';
  return `<p class="tr-last">직전 ${last.count}/10 · ${(last.elapsed / 1000).toFixed(1)}초${change ? `<strong>${change}</strong>` : ''}</p>`;
}

export function result(subject, answers, picks, elapsed, previous) {
  const wrong = [], blank = [];
  picks.forEach((n, i) => {
    if (!n) blank.push(i);
    else if (n !== answers[i]) wrong.push(i);
  });
  return `<div class="tr-result">
    <div class="tr-detail">
      <p class="tr-kicker">${SUBJECTS28[subject].name} · ${elapsed >= 30000 ? '시간 종료' : '마킹 완료'}</p>
      <h2 id="tr-title" tabindex="-1">마킹 결과</h2>
      <div class="tr-points"><b>${10 - wrong.length - blank.length}</b> / 10<span>문항 일치</span></div>
      ${compare(10 - wrong.length - blank.length, elapsed, previous)}
      <p class="tr-advice">${advice(answers, picks, wrong, blank)}</p>
    </div>
    <div class="tr-review">
      <dl>
        <div><dt>다른 답</dt><dd>${wrong.length}개</dd></div>
        <div><dt>빈칸</dt><dd>${blank.length}개</dd></div>
        <div><dt>소요 시간</dt><dd>${(elapsed / 1000).toFixed(1)}초</dd></div>
      </dl>
      ${grid(answers, picks)}
    </div>
    <div class="tr-actions">
      <button type="button" class="tr-secondary" data-act="retry">${icon('retry')}같은 세트 재도전</button>
      <a class="tr-primary" href="./?practice=${subject}&amp;omr=transfer#setup" data-app>${subject === 'lang2' ? '5교시' : SUBJECTS28[subject].name} 실전 연습 ${icon('arrow')}</a>
    </div>
    <p class="tr-next">실전 연습은 OMR 옮기기로 이어집니다. 로그인 후 방식을 바꿀 수 있습니다.</p>
    <div class="tr-share">
      <button type="button" data-act="change">과목 변경</button>
      <button type="button" data-act="copy">${icon('link')}도전 링크 복사</button>
      <button type="button" data-act="qr">${icon('qr')}초대 QR</button>
      <button type="button" data-act="save" aria-label="결과 저장 · 이미지 다운로드">${icon('save')}결과 저장</button>
    </div>
    <div class="tr-copy">
      <p class="tr-msg" role="status">링크와 QR에는 내 점수와 답이 포함되지 않습니다.</p>
      <input type="text" readonly hidden aria-label="도전 링크" inputmode="none">
    </div>
  </div>`;
}
