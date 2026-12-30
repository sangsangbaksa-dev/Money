// 문항 번호와 잘라 놓은 그림은 열려 있는 편집기에만 표시합니다.
export function clipDialog(mode, fixed) {
  const dialog = document.createElement('dialog');
  dialog.id = 'clip-sheet';
  dialog.setAttribute('aria-labelledby', 'clip-heading');
  dialog.innerHTML = `
  <div class="clip-stack">
    <header class="clip-head">
      <h2 id="clip-heading">${mode === 'class' ? '원문으로 재시험지 만들기' : '오답 시험지 만들기'}</h2>
      <button type="button" class="clip-link" id="clip-close">닫기</button>
    </header>
    <div id="clip-note" role="status" hidden></div>
    <div id="clip-wait" hidden><span id="clip-progress" role="status"></span><button type="button" id="clip-stop">취소</button></div>
    <section id="clip-gate">
      <h3>원문이 있는 PDF를 열어 주세요.</h3>
      <p id="clip-target"></p>
      <input type="file" id="clip-file" hidden accept="application/pdf,.pdf" autocomplete="off">
      <button type="button" id="clip-open" class="clip-primary">문제지 PDF 선택</button>
      <p class="clip-detail">이 기기에서만 엽니다. 복사와 인쇄가 허용된 자료를 사용해 주세요. PDF 한 개, 최대 60MB</p>
    </section>
    <section id="clip-edit" hidden>
      <div class="clip-pdf">
        <div class="clip-paging">
          <button type="button" id="clip-prev" aria-label="이전 쪽">‹</button>
          <div>
            <input id="clip-page-no" aria-label="이동할 쪽" type="text" inputmode="numeric" maxlength="5" autocomplete="off">
            <span id="clip-total"></span>
            <button type="button" class="clip-link" id="clip-go">이동</button>
          </div>
          <button type="button" id="clip-next" aria-label="다음 쪽">›</button>
          <button type="button" id="clip-zoom" aria-pressed="false">확대</button>
        </div>
        <div id="clip-scroll">
          <div tabindex="0" role="group" id="clip-zone" aria-label="문제 범위 선택" aria-describedby="clip-hint clip-keys">
            <canvas id="clip-page"></canvas><i id="clip-outline" hidden></i><i id="clip-pin" hidden></i>
          </div>
        </div>
        <div class="clip-hints">
          <span id="clip-hint" role="status"></span>
          <button type="button" class="clip-link" id="clip-whole">한 쪽 전체</button>
          <button type="button" class="clip-link" id="clip-clear" disabled>해제</button>
        </div>
        <span id="clip-keys" class="clip-sr">화살표로 선택 영역을 움직이고 Shift와 화살표로 크기를 바꿀 수 있습니다. Delete를 누르면 선택이 해제됩니다.</span>
      </div>
      <aside class="clip-work" aria-label="시험지 구성">
        <div class="clip-choice">
          <label for="clip-question">원문 번호</label>
          ${fixed ? '<select id="clip-question"></select>' : '<input id="clip-question" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="1">'}
          <button type="button" id="clip-find">번호 찾기</button>
          <button type="button" id="clip-add" class="clip-primary" disabled>선택 영역 담기</button>
        </div>
        <p class="clip-detail" id="clip-search-hint"></p>
        ${fixed ? '<button type="button" id="clip-many" class="clip-link" hidden></button>' : `
          <details id="clip-batch">
            <summary>여러 번호로 찾기</summary>
            <label for="clip-numbers">찾을 원문 번호</label>
            <textarea id="clip-numbers" rows="2" placeholder="예) 2, 5, 8-10" autocomplete="off" spellcheck="false" aria-describedby="clip-many-status"></textarea>
            <button type="button" id="clip-many">문제 범위 찾기</button>
          </details>`}
        <p id="clip-many-status" role="status"></p>
        <p class="clip-detail">이름과 정답은 제외하세요. 지문과 문제가 떨어져 있으면 같은 번호로 각각 담으세요.</p>
        <div class="clip-index">
          <h3 id="clip-count" aria-live="polite"></h3>
          <button type="button" id="clip-restore" class="clip-link" hidden>삭제 취소</button>
        </div>
        <div id="clip-list"></div>
        <details id="clip-map">
          <summary>문제 위치 저장·불러오기</summary>
          <p>같은 PDF로 다시 만들 때 쓰는 위치표입니다. 문제 번호와 영역, 원본 확인용 값이 저장됩니다. PDF는 따로 보관하세요.</p>
          <div>
            <button type="button" id="clip-map-save" disabled>위치표 저장</button>
            <button type="button" id="clip-map-load">위치표 열기</button>
            <input type="file" id="clip-map-file" accept=".json,application/json" hidden autocomplete="off">
          </div>
          <p>${fixed ? '선택한 원문 번호 중 아직 담지 않은 문제만 추가합니다.' : '이미 담은 번호는 그대로 두고 새 번호만 추가합니다.'}</p>
          <p id="clip-map-status" role="status"></p>
        </details>
        <div id="clip-actions">
          <span id="clip-todo"></span>
          <button type="button" id="clip-review" disabled>인쇄 미리보기</button>
        </div>
      </aside>
    </section>
    <section id="clip-proof" hidden></section>
    <section id="clip-output" hidden>
      <button type="button" id="clip-back">문제 다시 고르기</button>
      <div id="clip-preview"></div>
    </section>
    <section id="clip-leave" hidden aria-labelledby="clip-leave-heading">
      <h3 id="clip-leave-heading">시험지 만들기를 끝낼까요?</h3>
      <p>담은 내용은 닫으면 사라집니다. 원본 PDF와 학습 기록은 그대로 남습니다.</p>
      <button type="button" id="clip-stay" class="clip-primary">계속 만들기</button>
      <button type="button" id="clip-end">닫기</button>
    </section>
  </div>`;
  return dialog;
}

export function cutRow(item, count, remove) {
  const row = document.createElement('div');
  row.className = 'clip-row';
  const image = document.createElement('img'), title = document.createElement('span'), button = document.createElement('button');
  image.src = item.url;
  image.alt = '';
  title.textContent = item.number + '번 · ' + item.page + '쪽' + (count > 1 ? ' (' + count + ')' : '');
  button.type = 'button';
  button.className = 'clip-link';
  button.textContent = '빼기';
  button.setAttribute('aria-label', title.textContent + ' 빼기');
  button.onclick = remove;
  row.append(image, title, button);
  return row;
}
