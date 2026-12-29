// 모델이나 학생 자료와 연결하지 않는 운영자용 연습 화면
const find = id => document.getElementById(id);
const buttons = find('actions');
let current, working=false, queued;

function button(label,action) {
  const item=document.createElement('button');
  item.type='button';
  item.textContent=label;
  item.addEventListener('click',()=>run(action));
  buttons.appendChild(item);
}

function show(data,note='') {
  current=data;
  const { state,store,pending }=data;
  find('mode').textContent=store ? '토스페이먼츠 테스트 상점' : '이 컴퓨터에서만 연습';
  find('amount').textContent=data.amount.toLocaleString('ko-KR')+'원';
  const next=['다시 연습하기','reset'];
  const lookup=['처리 결과 조회','lookup'];
  const stop=['여기서 그만두기','stop'];
  const views={
    start:['결제 연습','주문 내용을 확인하세요',
      store ? '테스트 상점에서 결제창을 엽니다. 인증을 마치면 이 화면으로 돌아와 직접 승인을 요청합니다.' :
        '카드 정보 없이 주문부터 전액 취소까지 연습할 수 있습니다. 외부로 보내는 정보는 없습니다.',
      [store?'테스트 결제창 열기':'모의 인증하기','create']],
    window:['결제 인증','결제창에서 인증을 마쳐 주세요','결제창을 닫았다면 여기서 그만두고 다시 시작할 수 있습니다.',stop],
    review:['승인 전','인증이 끝났습니다','주문 번호와 금액이 일치합니다. 아직 승인하지 않았습니다.',
      [store?'테스트 승인 요청':'모의 승인하기','confirm'],stop],
    done:['승인 완료','승인을 확인했습니다','이제 주문을 전액 취소하고, 취소가 처리된 뒤 남은 금액을 확인해 보세요.',
      ['전액 취소하기','askCancel']],
    askCancel:['취소 전','전액 취소할까요?','처음 승인된 연습 금액을 모두 취소합니다.',
      ['전액 취소 요청','cancel'],['돌아가기','back']],
    checkConfirm:['승인 결과 확인','승인을 확인하지 못했습니다','승인 요청을 반복하지 마세요. 먼저 이 주문의 처리 결과를 조회하세요.',lookup],
    checkCancel:['취소 결과 확인','취소를 확인하지 못했습니다','취소가 이미 처리됐을 수 있습니다. 같은 주문의 결과부터 확인하세요.',lookup],
    retryCancel:['취소 결과 확인','승인이 유지되고 있습니다','취소가 반영되지 않았습니다. 같은 주문에 한해 전액 취소를 다시 요청할 수 있습니다.',
      ['전액 취소하기','askCancel']],
    canceled:['취소 완료','전액 취소했습니다','남은 승인 금액은 0원입니다. 이용권은 발급되지 않았습니다.',next],
    stopped:['승인 전 종료','주문을 닫았습니다','승인을 요청하지 않았습니다. 새 주문으로 다시 연습할 수 있습니다.',next],
    invalid:['주문 확인','주문 정보를 확인하지 못했습니다','인증 결과와 주문을 대조할 수 없어 승인을 요청하지 않았습니다.',next]
  };
  const [step,title,desc,...actions]=pending ? ['처리 중','응답을 기다리고 있습니다','잠시 후 상태를 다시 확인합니다.'] : views[state];
  find('step').textContent=step;
  find('title').textContent=title;
  find('message').textContent=desc;
  buttons.replaceChildren();
  for(const [label,action] of actions)button(label,action);
  if (!store && state==='review' && !pending) button('승인 직후 연결 끊김 연습','interrupt');
  find('note').textContent=note;
  find('title').focus({preventScroll:true});
  clearTimeout(queued);
  if (pending) queued=setTimeout(()=>run('refresh'),1800);
}

async function checkout({clientKey,customerKey,details}) {
  if(!/^test_ck_/.test(clientKey))throw new Error();
  if(!window.TossPayments)await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://js.tosspayments.com/v2/standard';
    script.onload=resolve;
    script.onerror=reject;
    document.head.appendChild(script);
  });
  const payment=window.TossPayments(clientKey).payment({customerKey});
  await payment.requestPayment(details);
}

async function run(action) {
  if(working)return;
  if(action==='askCancel')return show({...current,state:'askCancel',previous:current.state});
  if(action==='back')return show({...current,state:current.previous});
  working=true;
  clearTimeout(queued);
  for(const button of buttons.children)button.disabled=true;
  find('note').textContent=action==='refresh' ? '' : '처리 결과를 확인하고 있습니다.';
  try {
    const r=action==='refresh' ? await fetch('/order',{cache:'no-store'}) :
      await fetch('/act',{method:'POST',headers:{'Content-Type':'application/json','X-MD-Lab':'1'},
        body:JSON.stringify({action,version:current.version})});
    if(!r.ok && r.status!==409)throw new Error();
    const {checkout:request,...data}=await r.json();
    if(request && data.store && data.state==='window') {
      try { await checkout(request); }
      catch { show(data,'결제창을 열지 못했거나 인증을 중단했습니다. 승인 요청은 보내지 않았습니다.');return; }
    }
    show(data,r.status===409 ? '다른 작업이 먼저 처리되어 최신 상태를 불러왔습니다.' : '');
  } catch {
    buttons.replaceChildren();
    button('주문 상태 확인','refresh');
    find('note').textContent='연결이 끊겼습니다. 연습 서버가 열려 있는지 확인한 뒤 주문 상태를 확인하세요.';
  } finally { working=false; }
}
window.addEventListener('pageshow',e=>{if(e.persisted){working=false;run('refresh');}});
run('refresh');
