import { toast } from '../core/ui.js';

// 전송 직전에 그 요청에 해당하는 항목만 안내합니다. 동의 여부는 기기나 계정에 저장하지 않습니다.
const material = (kind, p) => {
  if (kind==='paperread') return `문제지 ${p.first===p.last?p.first:p.first+'~'+p.last}쪽의 이미지와 과목을 ${p.count}회에 나누어 보냅니다. 파일 이름과 원본 PDF는 보내지 않습니다.`;
  if (kind==='papertutor'||kind==='papervariant')return `문제지 ${p.page}쪽${p.files?.length>1?'과 앞쪽 지문':''}의 이미지, 문항과 보기, 과목, 정답, 내가 쓴 답`;
  if (p.files?.length) return `선택한 파일 ${p.files.length}개와 함께 입력한 내용`;
  if (p.image) return '선택한 문제 사진과 함께 입력한 내용';
  if (kind === 'readset') return '붙여 넣은 문제와 과목';
  if (kind === 'tutor' || kind === 'variant') return '이 문항의 문제와 보기, 정답, 내가 쓴 답';
  if (['review','diagnose','coach','reflect','mistakes','pacecoach','plan','weakplan'].includes(kind))
    return '이번 분석에 필요한 답안, 점수, 풀이 시간과 공부 기록';
  if (['qtag','misread','retest','lesson'].includes(kind)) return '선택한 문항과 수업 자료, 응답 통계';
  return '입력한 질문과 학습 자료, 관련 답안';
};

function consent(kind, payload, signal) {
  if (signal?.aborted || document.querySelector('.ai-transfer')) return false;
  return new Promise(resolve => {
    const d = document.createElement('div'), prev = document.activeElement;
    d.className = 'dlg ai-transfer';
    d.innerHTML = `<div class="dlgbox" role="dialog" aria-modal="true" aria-labelledby="ai-title" aria-describedby="ai-payload ai-key">
      <h2 id="ai-title">이 내용만 보낼까요?</h2>
      <p id="ai-payload"></p><p>이름, 학교, 수험번호는 가려 주세요. AI가 잘못 읽거나 풀 수도 있습니다.</p>
      <p>직접 만들었거나 이용할 권한이 있는 자료만 보내 주세요.</p>
      <details open><summary>국외 전송과 보관 안내</summary>
        <p>요청을 처리할 때 수능실전 서버가 위 내용과 개인을 바로 식별할 수 없는 안전 식별값을 OpenAI OpCo, LLC에 암호화해 전송합니다. 처리 지역은 미국 등입니다. 문항 판독과 풀이, 검산에 쓰입니다.</p>
        <p>답변 저장을 끕니다. 안전 점검 기록은 원칙적으로 최대 30일 남을 수 있습니다. <a href="privacy.html#ai" target="_blank" rel="noopener">처리방침과 문의처</a></p>
      </details>
      <p class="ai-key" id="ai-key">받는 곳: OpenAI OpCo, LLC(미국 등) · 목적: 문항 판독과 풀이, 검산 · 보관: 원칙적으로 최대 30일</p>
      <p class="ai-option">보내지 않아도 직접 입력과 채점, 오답 복습은 계속할 수 있습니다.</p>
      <label><input type="checkbox"> <span>만 14세 이상이며 이번 요청의 국외 전송에 동의합니다.</span></label>
      <div class="dlgact"><button type="button" class="btn" data-cancel>취소</button><button type="button" class="btn pri" data-send disabled>OpenAI로 보내기</button></div>
    </div>`;
    d.querySelector('#ai-payload').textContent = material(kind,payload);
    const confirm = d.querySelector('[data-send]'), cancel = d.querySelector('[data-cancel]'), check = d.querySelector('input');
    const end = ok => {
      signal?.removeEventListener('abort',d.cancel);
      window.removeEventListener('hashchange',d.cancel);
      window.removeEventListener('pagehide',d.cancel);
      d.remove();
      if (prev?.isConnected) prev.focus({ preventScroll:true });
      resolve(ok);
    };
    d.cancel = () => end(false);
    cancel.onclick = d.cancel;
    check.onchange = () => { confirm.disabled = !check.checked; };
    confirm.onclick = () => { if (check.checked && !signal?.aborted) end(true); };
    signal?.addEventListener('abort',d.cancel,{once:true});
    window.addEventListener('hashchange',d.cancel,{once:true});
    window.addEventListener('pagehide',d.cancel,{once:true});
    document.body.append(d);
    cancel.focus({ preventScroll:true });
  });
}

// 준비 상태만 먼저 확인합니다. 원문·사용자 정보·로그인 토큰을 싣지 않습니다.
export const aiNotice = {
  async confirm(kind, payload, signal) {
    if (!navigator.onLine) { toast('인터넷에 연결한 뒤 다시 눌러 주세요. 입력한 내용은 보내지 않았습니다.'); return false; }
    const r = await fetch('api/ai', { method:'HEAD', credentials:'omit', cache:'no-store', signal });
    const available = r.headers.get('X-MD-AI');
    const teacher = ['qtag','misread','retest','lesson'].includes(kind);
    if (!r.ok || !(available === 'openai-v1' || (available === 'academy' && teacher))) {
      toast('지금은 실전쌤을 이용할 수 없습니다. 직접 입력과 채점, 오답노트는 계속 쓸 수 있습니다.');
      return false;
    }
    return consent(kind,payload,signal);
  },
};
