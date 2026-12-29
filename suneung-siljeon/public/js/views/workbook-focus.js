// PDF가 늦게 그려지면서 밀린 키보드 초점만 조정한다.
// 사용자가 직접 넘기거나 포커스를 옮기면 이전 부분을 다시 끌어오지 않는다.
export function keepWorkbookFocus(host) {
  let stop=()=>{};
  host.addEventListener('focusout',()=>stop());
  host.addEventListener('pointerdown',()=>stop(),{passive:true});
  host.addEventListener('wheel',()=>stop(),{passive:true});
  host.addEventListener('focusin',event=>{
    stop();
    const target=event.target;
    if(!target.matches(':focus-visible'))return;
    let observer,frame,done=false;
    const scroll=()=>{
      if(done||!target.isConnected||document.activeElement!==target)return cleanup();
      const tabs=document.getElementById('tabs')?.getBoundingClientRect();
      const viewport=globalThis.visualViewport;
      const top=(viewport?.offsetTop||0)+8;
      const edge=(viewport?.offsetTop||0)+(viewport?.height||innerHeight);
      const footer=tabs && tabs.width>=innerWidth*.7 && tabs.height>0 && tabs.bottom>=edge-2;
      const end=Math.min(footer?tabs.top:edge,edge)-10;
      const area=target.getBoundingClientRect();
      if(!area.height||end<=top)return;
      if(area.top<top || area.bottom>end){
        target.scrollIntoView({behavior:'instant',block:area.height>end-top?'start':'center',inline:'nearest'});
      }
    };
    const schedule=()=>{
      if(done)return;
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(scroll);});
    };
    const finish=setTimeout(()=>cleanup(),3000);
    function cleanup(){
      done=true;
      observer?.disconnect();
      clearTimeout(finish);
      cancelAnimationFrame(frame);
      globalThis.visualViewport?.removeEventListener('resize',schedule);
    }
    stop=cleanup;
    if(globalThis.ResizeObserver){
      observer=new ResizeObserver(schedule);
      observer.observe(host);
    }
    globalThis.visualViewport?.addEventListener('resize',schedule);
    schedule();
  });
}
