// 소개와 시간표는 공개 문서입니다. 연습 앱으로 넘어갈 때만 방문 표시를 남깁니다.
export function publicPage(busy = () => false) {
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-app]')) return;
    try { localStorage.setItem('md.seenWelcome', 'true'); } catch {}
  });
  if (!('serviceWorker' in navigator)) return () => {};
  // 다른 탭이 이미 설치된 버전을 바꿔도 되는지 물으면 체험과 소리를 먼저 보장합니다.
  const sw = navigator.serviceWorker;
  const offline = document.getElementById('offline');
  if (offline && 'caches' in window) setupOffline(offline, sw);
  sw.addEventListener('message', e => {
    if (e.data?.type === 'md-update-ready') e.ports?.[0]?.postMessage(!busy());
  });
  const check = () => {
    if (!busy()) sw.getRegistration().then(r => r?.waiting?.postMessage({ type: 'md-check-update' })).catch(() => {});
  };
  window.addEventListener('pageshow', check);
  return check;
}

// 앱을 설치하지 않은 첫 방문자는 직접 요청한 경우에만 음원과 앱 파일을 내려받습니다.
function setupOffline(node, sw) {
  node.innerHTML = `<summary>인터넷 없이 연습할 수 있나요?</summary>
    <p>2028 시간표는 로그인 없이 볼 수 있습니다. 인터넷 없이 시험을 보고 채점하려면 미리 이 브라우저에서 학생 계정으로 로그인해 두세요. 첫 저장에는 약 7MB가 필요합니다. 원하는 시간표는 링크를 복사해 두세요.</p>
    <button class="btn compact ink" type="button">오프라인 연습 준비</button>
    <span role="status"></span>`;
  node.hidden = false;
  const btn = node.querySelector('button'), msg = node.querySelector('[role=status]');
  btn.onclick = async () => {
    btn.disabled = true;
    msg.textContent = '연습 화면과 방송을 저장하고 있습니다. 이 창을 잠시 열어 두세요.';
    let timer;
    try {
      const job = async () => {
        if (navigator.onLine || !(await sw.getRegistration())?.active) await sw.register('sw.js');
        const reg = await sw.ready;
        reg.waiting?.postMessage({ type: 'md-check-update' });
        return reg;
      };
      const limit = new Promise((_, reject) => { timer = setTimeout(reject, 60000); });
      const reg = await Promise.race([job(), limit]);
      clearTimeout(timer);
      // 연결되어 있으면 워커가 빠진 방송 음원을 다 받은 뒤에 답하므로 오래 기다립니다.
      const result = await checkCache(reg, navigator.onLine ? 45000 : 5000);
      if (!result?.core) {
        msg.textContent = '저장 상태를 확인하지 못했습니다. 사용 중인 다른 수능실전 창을 닫은 뒤 다시 눌러 주세요.';
        return;
      }
      msg.textContent = result.audio ? '준비됐습니다. 연습 파일과 방송을 저장했습니다. 연결을 끊기 전에 학생 계정으로 실전 설정이 열리는지 확인하세요.'
        : '연습 파일과 시간표를 저장했습니다. 일부 소리는 인터넷 연결이 필요합니다. 시험을 보려면 미리 학생 계정으로 로그인해 두세요.';
      btn.textContent = result.audio ? '저장 상태 확인' : '빠진 소리 다시 받기';
    } catch {
      msg.textContent = '저장 상태를 확인하지 못했습니다. 인터넷 연결과 브라우저의 저장 공간을 확인하세요.';
    } finally {
      clearTimeout(timer);
      btn.disabled = false;
    }
  };
}

// 저장된 구버전이 있고 업데이트를 기다리는 경우도 있으므로 활성 워커에 직접 묻습니다.
function checkCache(reg, wait) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const done = result => { clearTimeout(timer); channel.port1.close(); resolve(result); };
    const timer = setTimeout(() => done(null), wait);
    channel.port1.onmessage = e => done(e.data);
    if (!reg.active) return done(null);
    try { reg.active.postMessage({ type: 'md-public-cache' }, [channel.port2]); } catch { done(null); }
  });
}
