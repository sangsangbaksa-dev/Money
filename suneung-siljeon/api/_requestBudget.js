// 예약 요청에 담는 정보는 서버의 한국 날짜와 첫 호출/추가 호출 구분뿐이다.
// DB가 수신 여부를 알려 주지 못하면 다시 예약하거나 모델을 호출하지 않는다.
export async function requestBudget({url,anon,authorization,day,extra,timeout}) {
  if(!url||!anon||!authorization||timeout<250)return 'lost';
  try {
    const result=await fetch(url+'/rest/v1/rpc/md_ai_reserve',{
      method:'POST',
      headers:{apikey:anon,authorization,'content-type':'application/json'},
      body:JSON.stringify({request_day:day,is_extra:extra}),
      redirect:'error',signal:AbortSignal.timeout(Math.min(2800,Math.floor(timeout)))
    });
    if(!result.ok)return 'lost';
    const status=await result.json();
    if(status==='ok')return '';
    if(status==='all'||status==='fail')return status;
    return 'lost';
  }catch{return 'lost';}
}
